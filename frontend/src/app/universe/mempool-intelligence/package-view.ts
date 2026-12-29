import type { PackageSimulation } from './mempool-intelligence.types';
import { BLOCK_VSIZE, Headline, headlineFor } from './package-input';
import { formatSats } from './cluster-format';

export interface Verdict {
  readonly tone: 'yes' | 'no' | 'unsure';
  readonly title: string;
  readonly detail: string | null;
}

/** What the node's own refusal codes mean to the person who made the payment. */
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/missing-?inputs|inputs-missingorspent/i, 'It spends coins that are already spent or do not exist.'],
  [/already-in-mempool|same-nonwitness-data-in-mempool/i, 'It is already waiting for a block.'],
  [/already-known|already in (block chain|utxo set)/i, 'It is already in a block.'],
  [/insufficient fee|rejecting replacement/i, 'The fee is too low to replace the earlier payment.'],
  [/min relay fee|mempool min fee|min-fee-not-met|fee-too-low/i, 'The fee is too low.'],
  [/max-?fee-exceeded|absurdly-high-fee/i, 'The fee is suspiciously high.'],
  [/mempool-conflict/i, 'It conflicts with a payment that is already waiting.'],
  [/non-final/i, 'It is locked until a later time.'],
  [/dust/i, 'One of the amounts is too small to send.'],
  [/script-verify-flag|mempool-script|bad-witness/i, 'A signature is missing or wrong.'],
  [/too-long-mempool-chain|too many (unconfirmed|descendants|ancestors)/i, 'Too many unconfirmed payments are linked together.'],
];

export function plainReason(code: string | null | undefined): string | null {
  return code ? REASONS.find(([pattern]) => pattern.test(code))?.[1] ?? null : null;
}

export function verdictFor(simulation: PackageSimulation, { kind }: Headline = headlineFor(simulation)): Verdict {
  const total = simulation.transactions.length;
  const replaced = simulation.replacement?.evictedTxids.length ?? 0;
  if (kind === 'accepted') {
    return {
      tone: 'yes',
      title: 'Our node would take it',
      detail: replaced ? `It replaces ${replaced} waiting ${replaced === 1 ? 'payment' : 'payments'}.` : null,
    };
  }
  if (kind === 'unreadable') {
    return { tone: 'no', title: 'Our node would refuse it', detail: 'These transactions spend each other in a loop.' };
  }
  if (kind === 'replacement-short') {
    return { tone: 'no', title: 'The fee is too low', detail: `Add ${formatSats(simulation.replacement!.shortfallSats)} sat to replace the earlier payment.` };
  }
  const refused = simulation.transactions.filter(tx => !tx.allowed);
  if (!refused.length) {
    return { tone: 'unsure', title: 'We cannot tell yet', detail: simulation.replacement?.incompleteReason ? 'A fee it depends on is not known here.' : null };
  }
  const plain = [...new Set(refused.map(tx => plainReason(tx.rejectReason)))];
  const known = plain.length === 1 ? plain[0] : null;
  return {
    tone: 'no',
    title: total > 1 && refused.length < total ? `Our node would refuse ${refused.length} of ${total}` : 'Our node would refuse it',
    detail: known ?? (refused.length === 1 && refused[0].rejectReason ? `It said: ${refused[0].rejectReason}` : null),
  };
}

/** How many waiting blocks the picture draws before it writes a number instead. */
const DRAWN_BLOCKS = 5;

export interface QueuePicture {
  /** Full blocks of better-paying payments ahead. */
  readonly ahead: number;
  readonly drawn: readonly number[];
  readonly more: number;
  readonly label: string;
}

/** Only for a payment the node would take: a refused one has no place in line. */
export function queueFor(simulation: PackageSimulation): QueuePicture | null {
  if (!simulation.queuePosition || !simulation.accepted || headlineFor(simulation).kind !== 'accepted') { return null; }
  const vsize = simulation.queuePosition.vsizeAhead;
  if (!Number.isFinite(vsize) || vsize < 0) { return null; }
  const ahead = Math.floor(vsize / BLOCK_VSIZE);
  const drawn = Array.from({ length: Math.min(ahead, DRAWN_BLOCKS) }, (_, i) => i);
  return {
    ahead, drawn, more: ahead - drawn.length,
    label: ahead === 0 ? 'In line for the next block' : ahead === 1 ? 'About 1 block ahead of it' : `About ${ahead} blocks ahead of it`,
  };
}
