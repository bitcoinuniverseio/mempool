import { describe, expect, it } from 'vitest';
import { refundStatus, swapSteps, waitFor, providerFacts } from './swap-status';

const plan = (stage: string, more = {}) => ({ stage, timeout_height: 981500, blocks_until_refund: 6, ...more }) as any;

describe('swap answers in plain words', () => {
  it.each([['unsigned-plan-ready', 'good'], ['not-yet-mature', 'wait'], ['already-spent', 'bad'], ['wrong-network', 'bad'], ['invalid', 'bad'], ['reorged', 'wait']])('reads %s as %s', (stage, mark) => {
    const said = refundStatus(plan(stage)); expect(said.mark).toBe(mark); expect(said.title).not.toContain(stage);
  });
  it.each(['unavailable-source', 'source-busy', 'source-changed', 'unverified', 'something-new', undefined])('never calls %s good or bad', stage => {
    expect(refundStatus(plan(stage))).toMatchObject({ mark: 'unsure', title: 'Could not check it' });
  });
  it('says how long to wait', () => {
    expect(refundStatus(plan('not-yet-mature')).text).toBe('You can take it after block 981,500. That is 6 blocks, about 60 minutes.');
    expect(waitFor(1)).toContain('1 block, about 10 minutes'); expect(waitFor(1008)).toContain('7 days'); expect(waitFor(null)).toBe('');
  });
  it('shows a payout only when the server proved it', () => {
    const lockup = { verified: true }, none = { verified: false, stage: 'not-observable' };
    expect(swapSteps({ lockup, claim: { verified: true, stage: 'confirmed-claim-verified' }, refund: none }).map(s => s.mark)).toEqual(['good', 'good', 'unsure']);
    expect(swapSteps({ lockup, claim: { verified: true, stage: 'other' }, refund: none })[1].mark).toBe('unsure');
    expect(swapSteps(null).map(s => s.mark)).toEqual(['unsure', 'unsure', 'unsure']);
  });
  it('tells a waiting deposit from a wrong one', () => {
    const base = { verified: false, stage: 'invalid', script_matches: true, current_confirmations: 0 };
    expect(swapSteps({ lockup: { ...base, amount_matches: true } })[0]).toMatchObject({ mark: 'wait' });
    expect(swapSteps({ lockup: { ...base, amount_matches: false, current_confirmations: 3 } })[0]).toMatchObject({ mark: 'bad', title: 'The amount is wrong' });
    expect(swapSteps({ lockup: { ...base, script_matches: false, amount_matches: true } })[0]).toMatchObject({ mark: 'bad', title: 'Something does not match' });
  });
});

describe('what a swap service reported', () => {
  it('leaves out what is missing instead of showing an empty unit', () => {
    expect(providerFacts({})).toEqual([]);
    expect(providerFacts({ fee_percentage: 0, minimum_amount_sats: 25000, maximum_amount_sats: null, timeout_policy_blocks: 1008 })).toEqual([['Fee', '0%'], ['Smallest', '25,000 sats'], ['Refund after', 'About 7 days']]);
  });
});
