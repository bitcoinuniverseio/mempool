import { decodePsbtInput, inspectPsbt } from '@app/universe/workbench/psbt-inspect';
import { readDerivations, summarizeAmounts } from '@app/universe/workbench/psbt-summary';
import { looksLikePsbt } from './psbt-text';
import { PaymentTarget, drawPayment } from '@app/universe/workbench/psbt-picture';

export interface PayjoinTarget extends PaymentTarget {
  /** What the same address got in the original payment, when that differs. */
  readonly before: bigint | null;
}

export interface PayjoinPicture {
  /** Coins that were already in the original payment. */
  readonly yours: readonly (bigint | null)[];
  /** Coins that are only in the proposal. */
  readonly added: readonly (bigint | null)[];
  readonly targets: readonly PayjoinTarget[];
  readonly fee: bigint | null;
  readonly feeBefore: bigint | null;
}

function open(text: string, network: string) {
  const file = inspectPsbt(decodePsbtInput(text));
  const amounts = summarizeAmounts(file);
  return { amounts, picture: drawPayment(file, amounts, readDerivations(file), network) };
}

/** Where one payment goes, or nothing when the file cannot be read. */
export function readTargets(text: string, network = ''): readonly PaymentTarget[] {
  try { return looksLikePsbt(text) ? open(text, network).picture.targets : []; } catch { return []; }
}

/**
 * Whether the proposal asks the sender to sign in a way that leaves the payment
 * open. A dishonest receiver can then send all of the sender's coins elsewhere.
 * A plain signature is type 1; Taproot may also say 0. Anything else counts.
 * Nothing found is not a promise: unreadable files, and a 0 on a coin that is not
 * Taproot, are left to the check.
 */
export function asksForOpenSignature(original: string, proposal: string): boolean {
  if (!looksLikePsbt(original) || !looksLikePsbt(proposal)) { return false; }
  try {
    const coin = (c: { previousTxid: string | null; previousIndex: number | null }): string => `${c.previousTxid}:${c.previousIndex}`;
    const mine = new Set(summarizeAmounts(inspectPsbt(decodePsbtInput(original))).inputs.map(coin));
    const file = inspectPsbt(decodePsbtInput(proposal)), inputs = summarizeAmounts(file).inputs;
    return file.sighashFindings.some(found => found.value !== 0 && found.value !== 1 && inputs.some(input => input.index === found.inputIndex && mine.has(coin(input))));
  } catch { return false; }
}

/** Both files in one drawing. It only shows what they say; the check decides. */
export function drawPayjoin(original: string, proposal: string, network = ''): PayjoinPicture | null {
  if (!looksLikePsbt(original) || !looksLikePsbt(proposal)) { return null; }
  try {
    const first = open(original, network), second = open(proposal, network);
    const coin = (c: { previousTxid: string | null; previousIndex: number | null }): string => `${c.previousTxid}:${c.previousIndex}`;
    const known = new Map(first.amounts.inputs.map(input => [coin(input), input.amount]));
    // A proposal may leave out what the sender's own coins are worth.
    const coins = second.amounts.inputs.map(input => ({ mine: known.has(coin(input)), amount: input.amount ?? known.get(coin(input)) ?? null }));
    const left = first.amounts.outputs.slice();
    const targets = second.picture.targets.map((target, i): PayjoinTarget => {
      const at = left.findIndex(o => o.scriptPubKeyHex !== null && o.scriptPubKeyHex === second.amounts.outputs[i].scriptPubKeyHex);
      const before = at < 0 ? null : left.splice(at, 1)[0].amount;
      return { ...target, before: before === target.amount ? null : before };
    });
    const sum = (list: readonly (bigint | null)[]): bigint | null =>
      list.some(v => v === null) ? null : list.reduce<bigint>((total, v) => total + (v ?? 0n), 0n);
    const paid = sum(coins.map(c => c.amount)), out = sum(targets.map(t => t.amount));
    const fee = paid === null || out === null || paid < out ? null : paid - out;
    return { yours: coins.filter(c => c.mine).map(c => c.amount), added: coins.filter(c => !c.mine).map(c => c.amount), targets, fee, feeBefore: first.amounts.fee };
  } catch { return null; }
}
