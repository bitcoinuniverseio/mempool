import { describe, expect, it } from 'vitest';
import { DlcTryComponent, healthSays, kindOf, payouts, questionOf, signedSays } from './dlc-look';

describe('contracts in plain words', () => {
  it('shows who gets what in each result, and the way back', () => {
    expect(payouts({ cets: [{ outcome: 'Up', local_payout_sats: 300, remote_payout_sats: 100 }, { local_payout_sats: 0, remote_payout_sats: 400 }], refund: { local_payout_sats: 200, remote_payout_sats: 200 } }))
      .toEqual([{ name: 'Up', first: 300, second: 100, share: 75 }, { name: 'Result 2', first: 0, second: 400, share: 0 }, { name: 'No answer from the judge', first: 200, second: 200, share: 50 }]);
  });
  it('leaves out what it cannot read instead of guessing', () => {
    expect(payouts({ cets: [{ local_payout_sats: -1, remote_payout_sats: 1 }, { local_payout_sats: '5', remote_payout_sats: 1 }, null] })).toEqual([]);
    expect(payouts(null)).toEqual([]);
    expect([kindOf({ event_descriptor: { type: 'other' } }), kindOf(null), signedSays(undefined), healthSays('unheard')]).toEqual(['Not known', 'Not known', 'Signature not checked', 'Not known']);
  });
  it('names a question by its answers, and guesses nothing from its code', () => {
    const ask = (event_descriptor: unknown) => questionOf({ event_descriptor });
    expect(ask({ type: 'enumerated', outcomes: ['Up', 'Down'] })).toBe('Up or Down?');
    expect(ask({ type: 'enumerated', outcomes: ['Home', 'Draw', 'Away'] })).toBe('Home, Draw or Away?');
    expect(ask({ type: 'enumerated', outcomes: ['a', 'b', 'c', 'd'] })).toBe('One of 4 answers');
    expect(ask({ type: 'enumerated', outcomes: ['x'.repeat(25), 'Down'] })).toBe('One of a few answers');
    expect(ask({ type: 'numeric', unit: 'USD' })).toBe('A number in USD');
    expect([ask({ type: 'numeric' }), ask({ type: 'other' }), ask(null), questionOf(null)]).toEqual(['A number', 'A question for the judge', 'A question for the judge', 'A question for the judge']);
  });
  it('has an ending for every choice', () => {
    const page = new DlcTryComponent();
    for (const c of page.choices) { expect(page.says[c.id]).toBeTruthy(); }
  });
});
