import { Transaction as BtcTransaction } from '@scure/btc-signer';
import { base64, hex } from '@scure/base';
import { Transaction } from '@interfaces/electrs.interface';
import { BumpPlan } from './mempool-intelligence.types';
import { BumpSafety, spendsThroughScript } from './bump-safety';

/**
 * The unsigned transaction a wallet needs to speed a payment up.
 *
 * It is built in the browser from public data and holds no key and no
 * signature. Two things are never decided here. Which output gives up the
 * extra fee is the reader's choice, because the largest one is often the
 * person being paid. And a transaction that holds an asset, or could not be
 * fully checked, needs a yes to that first.
 */

export type BumpPsbtProblem =
  | 'route-closed'
  | 'plan-outdated'
  | 'needs-acknowledgement'
  | 'choose-output'
  | 'output-cannot-pay'
  | 'output-too-small'
  | 'needs-previous-transactions'
  | 'script-input'
  | 'not-readable';

export class BumpPsbtError extends Error {
  constructor(readonly problem: BumpPsbtProblem, readonly txids: readonly string[] = []) { super(problem); }
}

export interface BumpPsbtRequest {
  readonly tx: Transaction;
  readonly plan: BumpPlan;
  readonly safety: BumpSafety;
  /** The reader has seen what was found or left open and goes on. */
  readonly acknowledged: boolean;
  /** Raw transactions by id. Inputs from before SegWit cannot be signed without them. */
  readonly previous?: ReadonlyMap<string, string>;
}

export interface BumpPsbt {
  readonly route: 'replace' | 'child';
  readonly base64: string;
  readonly fileName: string;
  readonly feeSats: number;
  /** What the chosen output, or the child's only output, holds afterwards. */
  readonly remainingSats: number;
}

const REPLACEABLE = 0xfffffffd;
const DUST: Readonly<Record<string, number>> = { p2pkh: 546, p2sh: 540, v0_p2wpkh: 294, v0_p2wsh: 330, v1_p2tr: 330 };
const OPTIONS = { allowUnknownInputs: true, allowUnknownOutputs: true, disableScriptCheck: true } as const;

type Vin = Transaction['vin'][number];
type Vout = Transaction['vout'][number];

const whole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function guard(request: BumpPsbtRequest, open: boolean): void {
  const { tx, plan, safety, acknowledged } = request;
  if (!open) { throw new BumpPsbtError('route-closed'); }
  if (plan.txid !== tx.txid || plan.currentFeeSats !== tx.fee || tx.status?.confirmed) { throw new BumpPsbtError('plan-outdated'); }
  if (safety.tier !== 'plain' && !acknowledged) { throw new BumpPsbtError('needs-acknowledgement'); }
}

/** The raw transaction an output came from, once its id is proven to match. */
function previousOf(txid: string, previous?: ReadonlyMap<string, string>): Uint8Array | null {
  const raw = previous?.get(txid);
  if (!raw) { return null; }
  try {
    const bytes = hex.decode(raw);
    if (BtcTransaction.fromRaw(bytes, OPTIONS).id === txid) { return bytes; }
  } catch { /* unreadable, and said below */ }
  throw new BumpPsbtError('not-readable', [txid]);
}

/** What a signer has to be told about the coin an input spends. */
function coin(txid: string, output: Vout, vin: Vin | null, previous?: ReadonlyMap<string, string>): Record<string, unknown> | null {
  const script = hex.decode(output.scriptpubkey);
  const type = output.scriptpubkey_type;
  const witnessUtxo = { script, amount: BigInt(output.value) };
  if (type === 'v1_p2tr') { return { witnessUtxo }; }
  const raw = previousOf(txid, previous);
  if (type === 'v0_p2wpkh' || type === 'v0_p2wsh') { return { witnessUtxo, ...(raw ? { nonWitnessUtxo: raw } : {}) }; }
  // SegWit inside P2SH shows its program as the only push of the old script.
  const program = /^16(0014[0-9a-f]{40})$/i.exec(vin?.scriptsig ?? '');
  if (type === 'p2sh' && program) { return { witnessUtxo, redeemScript: hex.decode(program[1]), ...(raw ? { nonWitnessUtxo: raw } : {}) }; }
  return raw ? { nonWitnessUtxo: raw } : null;
}

function seal(built: BtcTransaction, expected: { inputs: readonly string[]; outputs: readonly bigint[] }): string {
  const bytes = built.toPSBT(0);
  // Read back what was written: the file is what gets signed, not the plan.
  const back = BtcTransaction.fromPSBT(bytes, OPTIONS);
  const inputs = Array.from({ length: back.inputsLength }, (_, i) => { const input = back.getInput(i); return `${hex.encode(input.txid as Uint8Array)}:${input.index}`; });
  const outputs = Array.from({ length: back.outputsLength }, (_, i) => back.getOutput(i).amount);
  if (inputs.join() !== expected.inputs.join() || outputs.length !== expected.outputs.length || outputs.some((amount, i) => amount !== expected.outputs[i])) {
    throw new BumpPsbtError('not-readable');
  }
  return base64.encode(bytes);
}

/** The outputs a reader can take the extra fee from. */
export function outputsThatCanPay(tx: Transaction, plan: BumpPlan): number[] {
  return tx.vout.flatMap((vout, index) =>
    vout.scriptpubkey_type in DUST && vout.value - plan.rbf.additionalFeeSats >= DUST[vout.scriptpubkey_type] ? [index] : []);
}

/** The same payment with a higher fee, taken from the output the reader names. */
export function buildReplacement(request: BumpPsbtRequest & { readonly payFrom: number | null }): BumpPsbt {
  const { tx, plan, payFrom, previous } = request;
  guard(request, plan.rbf.available);
  if (payFrom === null) { throw new BumpPsbtError('choose-output'); }
  const chosen = tx.vout[payFrom];
  const extra = plan.rbf.additionalFeeSats;
  const spent = tx.vin.reduce((sum, vin) => sum + (vin.prevout?.value ?? NaN), 0);
  const paid = tx.vout.reduce((sum, vout) => sum + vout.value, 0);
  if (!whole(spent) || !whole(paid) || !whole(extra) || extra === 0 || spent - paid !== tx.fee || tx.fee + extra !== plan.rbf.requiredFeeSats) { throw new BumpPsbtError('plan-outdated'); }
  if (!chosen || !(chosen.scriptpubkey_type in DUST)) { throw new BumpPsbtError('output-cannot-pay'); }
  const remaining = chosen.value - extra;
  if (remaining < DUST[chosen.scriptpubkey_type]) { throw new BumpPsbtError('output-too-small'); }
  if (tx.vin.some(spendsThroughScript)) { throw new BumpPsbtError('script-input'); }
  const coins = tx.vin.map(vin => coin(vin.txid, vin.prevout, vin, previous));
  const missing = [...new Set(tx.vin.filter((_, i) => coins[i] === null).map(vin => vin.txid))];
  if (missing.length) { throw new BumpPsbtError('needs-previous-transactions', missing); }
  const built = new BtcTransaction({ ...OPTIONS, version: tx.version, lockTime: tx.locktime });
  tx.vin.forEach((vin, i) => built.addInput({ txid: vin.txid, index: vin.vout, sequence: Math.min(Number(vin.sequence), REPLACEABLE), ...coins[i] }));
  // Order and scripts stay as they are: runes are handed out by output number.
  const amounts = tx.vout.map((vout, i) => BigInt(i === payFrom ? remaining : vout.value));
  tx.vout.forEach((vout, i) => built.addOutput({ script: hex.decode(vout.scriptpubkey), amount: amounts[i] }));
  return {
    route: 'replace',
    base64: seal(built, { inputs: tx.vin.map(vin => `${vin.txid}:${vin.vout}`), outputs: amounts }),
    fileName: `replace-${tx.txid.slice(0, 8)}.psbt`,
    feeSats: plan.rbf.requiredFeeSats,
    remainingSats: remaining,
  };
}

/** A second transaction that spends one output back to the same address and pays for both. */
export function buildChild(request: BumpPsbtRequest): BumpPsbt {
  const { tx, plan, previous } = request;
  guard(request, plan.cpfp.available);
  const { spendOutputIndex: index, spendValueSats, requiredChildFeeSats: fee, changeSats } = plan.cpfp;
  const output = index === null ? undefined : tx.vout[index];
  if (!output || output.value !== spendValueSats || !whole(fee) || fee === 0 || changeSats !== output.value - fee) { throw new BumpPsbtError('plan-outdated'); }
  if (!(output.scriptpubkey_type in DUST)) { throw new BumpPsbtError('output-cannot-pay'); }
  if (changeSats < DUST[output.scriptpubkey_type]) { throw new BumpPsbtError('output-too-small'); }
  const spent = coin(tx.txid, output, null, previous);
  if (!spent) { throw new BumpPsbtError('needs-previous-transactions', [tx.txid]); }
  // A version 3 parent only takes a version 3 child.
  const built = new BtcTransaction({ ...OPTIONS, version: tx.version === 3 ? 3 : 2 });
  built.addInput({ txid: tx.txid, index, sequence: REPLACEABLE, ...spent });
  built.addOutput({ script: hex.decode(output.scriptpubkey), amount: BigInt(changeSats) });
  return {
    route: 'child',
    base64: seal(built, { inputs: [`${tx.txid}:${index}`], outputs: [BigInt(changeSats)] }),
    fileName: `speed-up-${tx.txid.slice(0, 8)}.psbt`,
    feeSats: fee,
    remainingSats: changeSats,
  };
}
