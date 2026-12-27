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
  [/missing-?inputs|inputs-missingorspent/i, $localize`:@@mempool.sim-why.it-spends-coins-that-are-already-spe:It spends coins that are already spent or do not exist.`],
  [/already-in-mempool|same-nonwitness-data-in-mempool/i, $localize`:@@mempool.sim-why.it-is-already-waiting-for-a-block:It is already waiting for a block.`],
  [/already-known|already in (block chain|utxo set)/i, $localize`:@@mempool.sim-why.it-is-already-in-a-block:It is already in a block.`],
  [/insufficient fee|rejecting replacement/i, $localize`:@@mempool.sim-why.the-fee-is-too-low-to-replace-the-ea:The fee is too low to replace the earlier payment.`],
  [/min relay fee|mempool min fee|min-fee-not-met|fee-too-low/i, $localize`:@@mempool.sim-why.the-fee-is-too-low:The fee is too low.`],
  [/max-?fee-exceeded|absurdly-high-fee/i, $localize`:@@mempool.sim-why.the-fee-is-suspiciously-high:The fee is suspiciously high.`],
  [/mempool-conflict/i, $localize`:@@mempool.sim-why.it-conflicts-with-a-payment-that-is:It conflicts with a payment that is already waiting.`],
  [/non-final/i, $localize`:@@mempool.sim-why.it-is-locked-until-a-later-time:It is locked until a later time.`],
  [/dust/i, $localize`:@@mempool.sim-why.one-of-the-amounts-is-too-small-to-s:One of the amounts is too small to send.`],
  [/script-verify-flag|mempool-script|bad-witness/i, $localize`:@@mempool.sim-why.a-signature-is-missing-or-wrong:A signature is missing or wrong.`],
  [/too-long-mempool-chain|too many (unconfirmed|descendants|ancestors)/i, $localize`:@@mempool.sim-why.too-many-unconfirmed-payments-are-li:Too many unconfirmed payments are linked together.`],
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
      title: $localize`:@@mempool.sim-why.our-node-would-take-it:Our node would take it`,
      detail: replaced ? replaced === 1 ? $localize`:@@mempool.sim-why.replaces-one:It replaces 1 waiting payment.` : $localize`:@@mempool.sim-why.replaces:It replaces ${replaced}:n: waiting payments.` : null,
    };
  }
  if (kind === 'unreadable') {
    return { tone: 'no', title: $localize`:@@mempool.sim-why.our-node-would-refuse-it:Our node would refuse it`, detail: $localize`:@@mempool.sim-why.these-transactions-spend-each-other:These transactions spend each other in a loop.` };
  }
  if (kind === 'replacement-short') {
    return { tone: 'no', title: $localize`:@@mempool.sim-why.low:The fee is too low`, detail: $localize`:@@mempool.sim-why.add:Add ${formatSats(simulation.replacement!.shortfallSats)}:n: sat to replace the earlier payment.` };
  }
  const refused = simulation.transactions.filter(tx => !tx.allowed);
  if (!refused.length) {
    return { tone: 'unsure', title: $localize`:@@mempool.sim-why.we-cannot-tell-yet:We cannot tell yet`, detail: simulation.replacement?.incompleteReason ? $localize`:@@mempool.sim-why.a-fee-it-depends-on-is-not-known-her:A fee it depends on is not known here.` : null };
  }
  const plain = [...new Set(refused.map(tx => plainReason(tx.rejectReason)))];
  const known = plain.length === 1 ? plain[0] : null;
  return {
    tone: 'no',
    title: total > 1 && refused.length < total ? $localize`:@@mempool.sim-why.some:Our node would refuse ${refused.length}:n: of ${total}:total:` : $localize`:@@mempool.sim-why.our-node-would-refuse-it:Our node would refuse it`,
    detail: known ?? (refused.length === 1 && refused[0].rejectReason ? $localize`:@@mempool.sim-why.said:It said: ${refused[0].rejectReason}:why:` : null),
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
    label: ahead === 0 ? $localize`:@@mempool.sim-why.in-line-for-the-next-block:In line for the next block` : ahead === 1 ? $localize`:@@mempool.sim-why.about-1-block-ahead-of-it:About 1 block ahead of it` : $localize`:@@mempool.sim-why.ahead:About ${ahead}:n: blocks ahead of it`,
  };
}
