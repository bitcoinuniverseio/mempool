import { Transaction as BtcTransaction } from '@scure/btc-signer';
import { hex } from '@scure/base';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Outspend, Transaction } from '@interfaces/electrs.interface';

/**
 * Takes a real transaction into the script tools without copying hex.
 *
 * Only something that is public already starts a request: a transaction id, an
 * output, or a link to one. Hex, a PSBT or a wallet description is somebody's
 * draft, so it is never looked up and never becomes part of an address. A link
 * made here names the transaction and the input, and nothing that was typed.
 */

export interface ChainReference {
  readonly txid: string;
  /** The input to run, or null when none was named. */
  readonly input: number | null;
  /** An output whose spend is meant, or null. */
  readonly output: number | null;
}

export type ScriptPart = 'output script' | 'redeem script' | 'witness script' | 'tapscript';

export interface LoadedInput {
  readonly index: number;
  /** The output it spends. Null for new coins of a block. */
  readonly outpoint: string | null;
  readonly valueSats: number | null;
  readonly outputType: string | null;
  /** The scripts it is locked with and reveals, outermost first. */
  readonly scripts: readonly { readonly part: ScriptPart; readonly hex: string }[];
}

export type ChainLoad =
  | {
    readonly state: 'loaded'; readonly txid: string; readonly transactionHex: string; readonly inputIndex: number;
    readonly inputs: readonly LoadedInput[]; readonly confirmedHeight: number | null;
    /** Why the chosen input cannot be run here. Its scripts can still be read. */
    readonly blocked: 'new-coins' | 'too-many-inputs' | 'too-large' | null;
  }
  /** The output is there and no transaction spends it, so there is nothing to run yet. */
  | { readonly state: 'unspent'; readonly txid: string; readonly output: number; readonly valueSats: number; readonly outputType: string; readonly scriptHex: string; readonly confirmedHeight: number | null }
  | { readonly state: 'no-such-input' | 'no-such-output'; readonly txid: string; readonly count: number }
  | { readonly state: 'not-found' }
  /** No usable answer. It says nothing about the transaction. */
  | { readonly state: 'unavailable' };

export interface ChainReads {
  getTransaction$(txid: string): Observable<Transaction>;
  getTransactionHex$(txid: string): Observable<string>;
  getOutspend$(txid: string, vout: number): Observable<Outspend>;
}

/** What the input check on the server takes. */
const MAX_INPUTS = 32;
const MAX_HEX = 400_000;
const TXID = '([0-9a-f]{64})';
const PLAIN = new RegExp(`^${TXID}(?::(\\d{1,10}))?$`, 'i');
const LINK = new RegExp(`^(?:https?://[^\\s/]+)?/(?:[a-z0-9-]+/)*(tx|outpoint|tools/workbench)(?:/${TXID}(?:/(\\d{1,10}))?)?/?(?:\\?([^#\\s]*))?(?:#(\\S*))?$`, 'i');

const position = (value: string | null | undefined): number | null =>
  value && /^\d{1,10}$/.test(value) && Number(value) <= 0xffffffff ? Number(value) : null;

/** Reads a transaction id, txid:vout, or a link to one of our pages. Null for everything else. */
export function readChainReference(text: string): ChainReference | null {
  const value = (text ?? '').trim();
  const plain = PLAIN.exec(value);
  if (plain) {
    const output = position(plain[2]);
    return plain[2] && output === null ? null : { txid: plain[1].toLowerCase(), input: null, output };
  }
  const link = value.length <= 400 ? LINK.exec(value) : null;
  if (!link) { return null; }
  const [, page, inPath, vout, query, fragment] = link;
  const params = new URLSearchParams(query ?? '');
  const txid = page.toLowerCase() === 'tools/workbench' ? params.get('tx') ?? '' : inPath ?? '';
  if (!new RegExp(`^${TXID}$`, 'i').test(txid)) { return null; }
  if (page.toLowerCase() === 'outpoint') { return position(vout) === null ? null : { txid: txid.toLowerCase(), input: null, output: position(vout) }; }
  const marks = page.toLowerCase() === 'tx' ? new URLSearchParams(fragment ?? '') : params;
  const input = position(marks.get('vin') ?? marks.get('input'));
  return { txid: txid.toLowerCase(), input, output: input === null ? position(marks.get('vout')) : null };
}

/** The query of a link to this check. It holds public ids only. */
export function chainReferenceQuery(txid: string, input: number): { tx: string; input: number } | null {
  return new RegExp(`^${TXID}$`).test(txid) && Number.isSafeInteger(input) && input >= 0 ? { tx: txid, input } : null;
}

const pushed = (scriptsig: string | undefined): string | null => {
  // The last push of an old style input is its redeem script.
  const bytes = scriptsig ?? '';
  let last: string | null = null;
  for (let at = 0; at < bytes.length;) {
    const op = parseInt(bytes.slice(at, at + 2), 16);
    at += 2;
    if (op > 0x4e || op === 0) { last = null; continue; }
    const width = op === 0x4c ? 2 : op === 0x4d ? 4 : op === 0x4e ? 8 : 0;
    const size = width ? parseInt(bytes.slice(at, at + width).match(/../g)?.reverse().join('') ?? '', 16) : op;
    at += width;
    if (!Number.isSafeInteger(size) || at + size * 2 > bytes.length) { return null; }
    last = bytes.slice(at, at + size * 2);
    at += size * 2;
  }
  return last;
};

function readInput(vin: Transaction['vin'][number], index: number): LoadedInput {
  if (vin.is_coinbase) { return { index, outpoint: null, valueSats: null, outputType: null, scripts: [] }; }
  const scripts: { part: ScriptPart; hex: string }[] = [];
  const type = vin.prevout?.scriptpubkey_type ?? null;
  const witness = vin.witness ?? [];
  if (vin.prevout?.scriptpubkey) { scripts.push({ part: 'output script', hex: vin.prevout.scriptpubkey }); }
  const redeem = type === 'p2sh' ? pushed(vin.scriptsig) : null;
  if (redeem) { scripts.push({ part: 'redeem script', hex: redeem }); }
  if ((type === 'v0_p2wsh' || /^0020[0-9a-f]{64}$/i.test(redeem ?? '')) && witness.length) {
    scripts.push({ part: 'witness script', hex: witness[witness.length - 1] });
  }
  if (type === 'v1_p2tr') {
    const items = witness.length > 1 && /^50/.test(witness[witness.length - 1]) ? witness.slice(0, -1) : witness;
    if (items.length > 1) { scripts.push({ part: 'tapscript', hex: items[items.length - 2] }); }
  }
  return { index, outpoint: `${vin.txid}:${vin.vout}`, valueSats: vin.prevout?.value ?? null, outputType: type, scripts };
}

/** The bytes must be the ones the id names, or they prove nothing about it. */
function matches(raw: string, txid: string): boolean {
  try {
    return BtcTransaction.fromRaw(hex.decode(raw), { allowUnknownInputs: true, allowUnknownOutputs: true, disableScriptCheck: true }).id === txid;
  } catch {
    return false;
  }
}

const failed = (error: { status?: number } | null): Observable<ChainLoad> => of({ state: error?.status === 404 ? 'not-found' : 'unavailable' });
const heightOf = (tx: Transaction): number | null => tx.status?.confirmed ? tx.status.block_height ?? null : null;

function loadTransaction$(api: ChainReads, txid: string, input: number): Observable<ChainLoad> {
  return forkJoin([api.getTransaction$(txid), api.getTransactionHex$(txid)]).pipe(
    map(([tx, answer]): ChainLoad => {
      const raw = String(answer ?? '').trim().toLowerCase();
      if (tx?.txid !== txid || !Array.isArray(tx.vin) || !matches(raw, txid)) { return { state: 'unavailable' }; }
      if (input >= tx.vin.length) { return { state: 'no-such-input', txid, count: tx.vin.length }; }
      return {
        state: 'loaded', txid, transactionHex: raw, inputIndex: input, inputs: tx.vin.map(readInput), confirmedHeight: heightOf(tx),
        blocked: tx.vin[input].is_coinbase ? 'new-coins' : tx.vin.length > MAX_INPUTS ? 'too-many-inputs' : raw.length > MAX_HEX ? 'too-large' : null,
      };
    }),
    catchError(failed),
  );
}

/** Loads what a reference names: a transaction, or the one that spends an output. */
export function loadFromChain$(api: ChainReads, reference: ChainReference): Observable<ChainLoad> {
  const { txid, output } = reference;
  if (output === null) { return loadTransaction$(api, txid, reference.input ?? 0); }
  return forkJoin([api.getTransaction$(txid), api.getOutspend$(txid, output)]).pipe(
    switchMap(([tx, spend]): Observable<ChainLoad> => {
      if (tx?.txid !== txid || !Array.isArray(tx.vout)) { return of({ state: 'unavailable' }); }
      const found = tx.vout[output];
      if (!found) { return of({ state: 'no-such-output', txid, count: tx.vout.length }); }
      if (spend?.spent === true && /^[0-9a-f]{64}$/.test(spend.txid ?? '') && position(String(spend.vin)) !== null) { return loadTransaction$(api, spend.txid, spend.vin); }
      // Only a plain no is a no. Anything else leaves the question open.
      if (spend?.spent !== false) { return of({ state: 'unavailable' }); }
      return of({ state: 'unspent', txid, output, valueSats: found.value, outputType: found.scriptpubkey_type, scriptHex: found.scriptpubkey, confirmedHeight: heightOf(tx) });
    }),
    catchError(failed),
  );
}
