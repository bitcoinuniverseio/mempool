import { SwapProvider, SwapRecoveryPlan } from './swaps.service';

export interface SwapStatus { mark: 'good' | 'wait' | 'bad' | 'unsure'; title: string; text: string }

const UNSURE: SwapStatus = { mark: 'unsure', title: 'Could not check it', text: 'Try again in a moment.' };

/** Answers any step can give. Whatever is not listed counts as not checked, never as good or bad. */
const COMMON: Record<string, SwapStatus> = {
  'invalid': { mark: 'bad', title: 'Something does not match', text: 'Copy the details again from your swap app.' },
  'wrong-network': { mark: 'bad', title: 'Wrong network', text: 'This swap is on another network.' },
  'unsupported-adapter': { mark: 'unsure', title: 'This kind of swap is not supported', text: 'Use the refund in your swap app.' },
  'reorged': { mark: 'wait', title: 'Not in a block right now', text: 'Check again after the next block.' },
  'unconfirmed': { mark: 'wait', title: 'Not in a block yet', text: 'Check again after the next block.' },
};

export function refundStatus(plan: SwapRecoveryPlan): SwapStatus {
  switch (plan.stage) {
    case 'unsigned-plan-ready': return { mark: 'good', title: 'Your refund is ready', text: 'Check the amount and address, then sign it in your wallet. Nothing is sent yet.' };
    case 'not-yet-mature': return { mark: 'wait', title: 'Too early', text: `You can take it after block ${plan.timeout_height.toLocaleString('en-US')}. ${waitFor(plan.blocks_until_refund)}` };
    case 'already-spent': return { mark: 'bad', title: 'These coins have moved', text: 'They were paid out or refunded before.' };
    default: return COMMON[plan.stage] ?? UNSURE;
  }
}

/** Blocks come about every ten minutes, so this is a guess and says so. */
export function waitFor(blocks: number | null): string {
  if (!Number.isSafeInteger(blocks) || blocks < 1) { return ''; }
  const hours = blocks / 6;
  const time = hours < 1.5 ? `${blocks * 10} minutes` : hours < 36 ? `${Math.round(hours)} hours` : `${Math.round(hours / 24)} days`;
  return `That is ${blocks.toLocaleString('en-US')} ${blocks === 1 ? 'block' : 'blocks'}, about ${time}.`;
}

/** The three moments of a swap, in the order they can happen. */
export function swapSteps(result: any): (SwapStatus & { name: string })[] {
  const { lockup = {}, claim = {}, refund = {} } = result ?? {};
  return [
    { name: 'Deposit', ...depositStatus(lockup) },
    { name: 'Paid out', ...endStatus(claim, 'confirmed-claim-verified', 'Paid out', lockup) },
    { name: 'Refunded', ...endStatus(refund, 'confirmed-refund-verified', 'Refunded', lockup) },
  ];
}

function depositStatus(lockup: any): SwapStatus {
  if (lockup.verified === true) { return { mark: 'good', title: 'The deposit is there', text: 'Amount and contract match.' }; }
  if (lockup.stage === 'invalid' && lockup.script_matches === true && lockup.amount_matches === true && lockup.current_confirmations === 0) { return COMMON.unconfirmed; }
  if (lockup.stage === 'invalid' && lockup.script_matches === true && lockup.amount_matches === false) { return { mark: 'bad', title: 'The amount is wrong', text: 'The deposit is not the amount in these details.' }; }
  return COMMON[lockup.stage] ?? UNSURE;
}

function endStatus(end: any, proven: string, word: string, lockup: any): SwapStatus {
  if (end.verified === true && end.stage === proven) { return { mark: 'good', title: word, text: 'It is in a block.' }; }
  if (lockup.verified !== true) { return { mark: 'unsure', title: 'Not checked', text: 'The deposit comes first.' }; }
  if (end.stage === 'not-observable') { return { mark: 'unsure', title: 'Not in these details', text: 'No transaction was given for this.' }; }
  if (end.stage === 'premature-refund') { return { mark: 'wait', title: 'Too early', text: 'The waiting time is not over.' }; }
  return COMMON[end.stage] ?? UNSURE;
}

/** What a service reported, leaving out whatever it did not. */
export function providerFacts(p: Partial<SwapProvider>): [string, string][] {
  const known = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const sats = (value: number) => value.toLocaleString('en-US') + ' sats', facts: [string, string][] = [];
  if (known(p.fee_percentage)) { facts.push(['Fee', p.fee_percentage + '%']); }
  if (known(p.miner_fee_estimate_sats)) { facts.push(['Network fee', sats(p.miner_fee_estimate_sats)]); }
  if (known(p.minimum_amount_sats)) { facts.push(['Smallest', sats(p.minimum_amount_sats)]); }
  if (known(p.maximum_amount_sats)) { facts.push(['Largest', sats(p.maximum_amount_sats)]); }
  if (known(p.timeout_policy_blocks) && p.timeout_policy_blocks > 0) {
    const hours = p.timeout_policy_blocks / 6;
    facts.push(['Refund after', hours < 1.5 ? `About ${p.timeout_policy_blocks * 10} minutes` : hours < 36 ? `About ${Math.round(hours)} hours` : `About ${Math.round(hours / 24)} days`]);
  }
  return facts;
}
