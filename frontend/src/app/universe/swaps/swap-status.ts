import { SwapProvider, SwapRecoveryPlan } from './swaps.service';

export interface SwapStatus { mark: 'good' | 'wait' | 'bad' | 'unsure'; title: string; text: string }

const UNSURE: SwapStatus = { mark: 'unsure', title: $localize`:@@mempool.swap.s-unsure:Could not check it`, text: $localize`:@@mempool.swap.s-moment:Try again in a moment.` };

/** Answers any step can give. Whatever is not listed counts as not checked, never as good or bad. */
const COMMON: Record<string, SwapStatus> = {
  'invalid': { mark: 'bad', title: $localize`:@@mempool.swap.s-mismatch:Something does not match`, text: $localize`:@@mempool.swap.s-again:Copy the details again from your swap app.` },
  'wrong-network': { mark: 'bad', title: $localize`:@@mempool.swap.s-wrong-net:Wrong network`, text: $localize`:@@mempool.swap.s-other-net:This swap is on another network.` },
  'unsupported-adapter': { mark: 'unsure', title: $localize`:@@mempool.swap.s-unsupported:This kind of swap is not supported`, text: $localize`:@@mempool.swap.s-use-app:Use the refund in your swap app.` },
  'reorged': { mark: 'wait', title: $localize`:@@mempool.swap.s-not-now:Not in a block right now`, text: $localize`:@@mempool.swap.s-next:Check again after the next block.` },
  'unconfirmed': { mark: 'wait', title: $localize`:@@mempool.swap.s-not-yet:Not in a block yet`, text: $localize`:@@mempool.swap.s-next:Check again after the next block.` },
};

export function refundStatus(plan: SwapRecoveryPlan): SwapStatus {
  switch (plan.stage) {
    case 'unsigned-plan-ready': return { mark: 'good', title: $localize`:@@mempool.swap.s-ready:Your refund is ready`, text: $localize`:@@mempool.swap.s-sign:Check the amount and address, then sign it in your wallet. Nothing is sent yet.` };
    case 'not-yet-mature': return { mark: 'wait', title: $localize`:@@mempool.swap.s-early:Too early`, text: $localize`:@@mempool.swap.s-after:You can take it after block ${plan.timeout_height.toLocaleString('en-US')}:block:. ${waitFor(plan.blocks_until_refund)}:wait:` };
    case 'already-spent': return { mark: 'bad', title: $localize`:@@mempool.swap.s-moved:These coins have moved`, text: $localize`:@@mempool.swap.s-before:They were paid out or refunded before.` };
    default: return COMMON[plan.stage] ?? UNSURE;
  }
}

function spanOf(blocks: number): string {
  const hours = blocks / 6;
  return hours < 1.5 ? $localize`:@@mempool.swap.minutes:${blocks * 10}:count: minutes` : hours < 36 ? $localize`:@@mempool.swap.hours:${Math.round(hours)}:count: hours` : $localize`:@@mempool.swap.days:${Math.round(hours / 24)}:count: days`;
}

/** Blocks come about every ten minutes, so this is a guess and says so. */
export function waitFor(blocks: number | null): string {
  if (!Number.isSafeInteger(blocks) || blocks < 1) { return ''; }
  const time = spanOf(blocks);
  return blocks === 1 ? $localize`:@@mempool.swap.s-one:That is 1 block, about ${time}:time:.` : $localize`:@@mempool.swap.s-many:That is ${blocks.toLocaleString('en-US')}:blocks: blocks, about ${time}:time:.`;
}

/** The three moments of a swap, in the order they can happen. */
export function swapSteps(result: any): (SwapStatus & { name: string })[] {
  const { lockup = {}, claim = {}, refund = {} } = result ?? {};
  return [
    { name: $localize`:@@mempool.swap.s-deposit:Deposit`, ...depositStatus(lockup) },
    { name: $localize`:@@mempool.swap.s-paid:Paid out`, ...endStatus(claim, 'confirmed-claim-verified', $localize`:@@mempool.swap.s-paid:Paid out`, lockup) },
    { name: $localize`:@@mempool.swap.s-refunded:Refunded`, ...endStatus(refund, 'confirmed-refund-verified', $localize`:@@mempool.swap.s-refunded:Refunded`, lockup) },
  ];
}

function depositStatus(lockup: any): SwapStatus {
  if (lockup.verified === true) { return { mark: 'good', title: $localize`:@@mempool.swap.s-there:The deposit is there`, text: $localize`:@@mempool.swap.s-both:Amount and contract match.` }; }
  if (lockup.stage === 'invalid' && lockup.script_matches === true && lockup.amount_matches === true && lockup.current_confirmations === 0) { return COMMON.unconfirmed; }
  if (lockup.stage === 'invalid' && lockup.script_matches === true && lockup.amount_matches === false) { return { mark: 'bad', title: $localize`:@@mempool.swap.s-amount:The amount is wrong`, text: $localize`:@@mempool.swap.s-not-amount:The deposit is not the amount in these details.` }; }
  return COMMON[lockup.stage] ?? UNSURE;
}

function endStatus(end: any, proven: string, word: string, lockup: any): SwapStatus {
  if (end.verified === true && end.stage === proven) { return { mark: 'good', title: word, text: $localize`:@@mempool.swap.s-in-block:It is in a block.` }; }
  if (lockup.verified !== true) { return { mark: 'unsure', title: $localize`:@@mempool.swap.s-unchecked:Not checked`, text: $localize`:@@mempool.swap.s-first:The deposit comes first.` }; }
  if (end.stage === 'not-observable') { return { mark: 'unsure', title: $localize`:@@mempool.swap.s-not-in:Not in these details`, text: $localize`:@@mempool.swap.s-no-tx:No transaction was given for this.` }; }
  if (end.stage === 'premature-refund') { return { mark: 'wait', title: $localize`:@@mempool.swap.s-early:Too early`, text: $localize`:@@mempool.swap.s-wait:The waiting time is not over.` }; }
  return COMMON[end.stage] ?? UNSURE;
}

/** What a service reported, leaving out whatever it did not. */
export function providerFacts(p: Partial<SwapProvider>): [string, string][] {
  const known = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const sats = (value: number) => value.toLocaleString('en-US') + ' sats', facts: [string, string][] = [];
  if (known(p.fee_percentage)) { facts.push([$localize`:@@mempool.swap.f-fee:Fee`, p.fee_percentage + '%']); }
  if (known(p.miner_fee_estimate_sats)) { facts.push([$localize`:@@mempool.swap.f-network:Network fee`, sats(p.miner_fee_estimate_sats)]); }
  if (known(p.minimum_amount_sats)) { facts.push([$localize`:@@mempool.swap.f-small:Smallest`, sats(p.minimum_amount_sats)]); }
  if (known(p.maximum_amount_sats)) { facts.push([$localize`:@@mempool.swap.f-large:Largest`, sats(p.maximum_amount_sats)]); }
  if (known(p.timeout_policy_blocks) && p.timeout_policy_blocks > 0) {
    facts.push([$localize`:@@mempool.swap.f-after:Refund after`, $localize`:@@mempool.swap.about:About ${spanOf(p.timeout_policy_blocks)}:time:`]);
  }
  return facts;
}
