import { Transaction } from 'bitcoinjs-lib';
import { IEsploraApi } from './esplora-api.interface';
import { OperatedIndex } from './operated-index';

const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const isAmount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const unknown = (what: string): Error => new Error(`The index cannot prove this ${what}`);

/**
 * Facts that stay true however far the index is behind: the bytes of a
 * transaction, and its place in a block of the chain we hold.
 *
 * It only ever answers yes. A transaction the index does not have, or has as
 * unconfirmed, is unknown here and always throws. "Missing", "unconfirmed" and
 * "unspent" are claims about now, and an application may send a payment again on
 * the strength of one.
 */
export class ConfirmedReads {
  constructor(private readonly index: OperatedIndex) { }

  /** Needs no chain: only one transaction hashes to its id. @asyncUnsafe */
  async hex(txid: string): Promise<string> { return (await this.raw(txid.toLowerCase(), this.deadline())).hex; }

  /** Never waits for the bytes: the index knows the block even when it cannot deliver the transaction. @asyncUnsafe */
  status(txid: string): Promise<IEsploraApi.Status> { return this.confirmed(txid.toLowerCase(), this.deadline()); }

  /** @asyncUnsafe */
  async transaction(asked: string): Promise<IEsploraApi.Transaction> {
    const txid = asked.toLowerCase(), signal = this.deadline();
    // One after the other, so that an unproven transaction costs no whole read and a hanging index only one.
    const status = await this.confirmed(txid, signal);
    const { transaction } = await this.raw(txid, signal);
    const body = JSON.parse(await this.index.body('/tx/' + txid, signal));
    if (!describes(body, transaction, txid)) { throw unknown('transaction'); }
    return { ...body, status,
      // The live read names no previous output for a coinbase.
      vin: body.vin.map((input: IEsploraApi.Vin) => input.is_coinbase ? { ...input, txid: '', vout: 0, prevout: null } : input) };
  }

  /** @asyncUnsafe */
  async blockHash(height: number): Promise<string> {
    // Our own blocks may have been replaced since the node fell silent, so they too need an index on the same chain.
    const signal = this.deadline(), anchor = await this.index.anchor();
    const own = this.index.blocks().find(block => block.height === height);
    if (!own && height > anchor.height) { throw unknown('block'); }
    const hash = own?.id ?? await this.index.text('/block-height/' + height, signal);
    if (!isHash(hash) || (own && height > anchor.height && !await this.agrees(height, hash, signal))
      || !await this.index.stillHolds(anchor, signal)) { throw unknown('block'); }
    return hash;
  }

  /**
   * The shared comparison is a few seconds old. Above it the index may be behind, and
   * then has no block, but it must not hold a different one by now.
   * @asyncUnsafe
   */
  private async agrees(height: number, hash: string, signal: AbortSignal): Promise<boolean> {
    try { return await this.index.text('/block-height/' + height, signal) === hash; }
    catch (error) {
      if ((error as { response?: { status?: number } } | null)?.response?.status === 404) { return true; }
      throw error;
    }
  }

  private deadline(): AbortSignal { return AbortSignal.timeout(this.index.budgetMs); }

  /** @asyncUnsafe */
  private async raw(txid: string, signal: AbortSignal): Promise<{ hex: string; transaction: Transaction }> {
    const hex = await this.index.body(`/tx/${txid}/hex`, signal);
    const transaction = Transaction.fromHex(hex);
    if (transaction.getId() !== txid) { throw unknown('transaction'); }
    return { hex, transaction };
  }

  /** @asyncUnsafe */
  private async confirmed(txid: string, signal: AbortSignal): Promise<IEsploraApi.Status> {
    const anchor = await this.index.anchor();
    const status = await this.index.json(`/tx/${txid}/status`, signal);
    if (status?.confirmed !== true || !isAmount(status.block_height) || !isHash(status.block_hash) || !isAmount(status.block_time)
      // Above the anchor is a block we never saw ourselves.
      || status.block_height > anchor.height
      || await this.index.text('/block-height/' + status.block_height, signal) !== status.block_hash
      || !await this.index.stillHolds(anchor, signal)) { throw unknown('confirmation'); }
    return { confirmed: true, block_height: status.block_height, block_hash: status.block_hash, block_time: status.block_time };
  }
}

/** Whether the index's description matches the bytes that hash to the id, and its fee matches its amounts. */
function describes(body: any, raw: Transaction, txid: string): boolean {
  // The version is signed in one description and unsigned in the other.
  if (body?.txid !== txid || !Number.isInteger(body.version) || (body.version | 0) !== (raw.version | 0) || body.locktime !== raw.locktime
    || body.size !== raw.byteLength() || body.weight !== raw.weight()
    || !Array.isArray(body.vin) || body.vin.length !== raw.ins.length || !Array.isArray(body.vout) || body.vout.length !== raw.outs.length) { return false; }
  const coinbase = raw.isCoinbase();
  let fee = 0n;
  for (const [position, input] of raw.ins.entries()) {
    const described = body.vin[position];
    if (described?.txid !== Buffer.from(input.hash).reverse().toString('hex') || described.vout !== input.index
      || described.sequence !== input.sequence || described.is_coinbase !== coinbase) { return false; }
    if (!coinbase) {
      if (!isAmount(described.prevout?.value)) { return false; }
      fee += BigInt(described.prevout.value);
    }
  }
  for (const [position, output] of raw.outs.entries()) {
    const described = body.vout[position];
    if (described?.value !== output.value || described.scriptpubkey !== output.script.toString('hex')) { return false; }
    if (!coinbase) { fee -= BigInt(output.value); }
  }
  return isAmount(body.fee) && BigInt(body.fee) === fee;
}

/** How long a live read may stay silent before the index is asked as well. */
export const LIVE_HEAD_START_MS = 2000;

/**
 * The live answer, or the proven one when the live read fails or stays silent.
 * A live "not found" is an answer, and stands. When neither can answer, the
 * caller gets the live error.
 *
 * While the live read stays silent, a failed proof is tried once more: it may
 * have shared a comparison that was already running out, and without a second
 * try one short stall would leave the caller waiting for a node that hangs.
 * @asyncUnsafe
 */
export async function liveOrProven<T>(live: () => Promise<T>, proven: (() => Promise<T>) | null, isMissing: (error: unknown) => boolean,
  headStartMs = LIVE_HEAD_START_MS): Promise<{ value: T; proven: boolean }> {
  type Outcome = { value: T; proven: boolean } | { error: unknown };
  let answered = false;
  const first: Promise<Outcome> = Promise.resolve().then(live).then(value => ({ value, proven: false }), error => ({ error }))
    .then(outcome => { answered = true; return outcome; });
  const settle = (outcome: Outcome): { value: T; proven: boolean } => { if ('error' in outcome) { throw outcome.error; } return outcome; };
  if (!proven) { return settle(await first); }
  let timer: NodeJS.Timeout | undefined;
  const silent = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), headStartMs); });
  const early = await Promise.race([first, silent]);
  clearTimeout(timer);
  if (early && (!('error' in early) || isMissing(early.error))) { return settle(early); }
  const prove = (): Promise<Outcome | null> => proven().then(value => ({ value, proven: true }), () => null);
  const second = prove().then(found => found ?? (answered ? null : prove()));
  const next = await Promise.race([first.then(outcome => 'error' in outcome ? second.then(found => found ?? outcome) : outcome), second.then(found => found ?? first)]);
  return settle(next);
}
