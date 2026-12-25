// @vitest-environment jsdom
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { PAYJOIN_SAMPLE } from './payjoin-sample';
import { drawPayjoin } from './payjoin-picture';
import { looksLikePsbt } from './psbt-text';
import { PayjoinAnalyzeComponent } from './payjoin-analyze.component';

const page = () => new PayjoinAnalyzeComponent({ analyzeProposal$: vi.fn(() => new Subject()) } as any, { markForCheck: vi.fn() } as any, { networkChanged$: new Subject<string>() } as any);
const answer = (over = {}) => ({ is_valid: null, structural_checks_passed: true, psbt_envelope_checks_passed: true, signatures_verified: true, chain_verified: true, ...over }) as any;

describe('the picture of a payjoin', () => {
  it('shows whose coins go in and what changed', () => {
    const pay = drawPayjoin(PAYJOIN_SAMPLE.original_psbt, PAYJOIN_SAMPLE.proposal_psbt);
    expect(pay?.yours).toEqual([100_000n]);
    expect(pay?.added).toEqual([25_000n]);
    expect(pay?.targets.map(t => [t.amount, t.before])).toEqual([[84_500n, 60_000n], [39_000n, null]]);
    expect([pay?.feeBefore, pay?.fee]).toEqual([1_000n, 1_500n]);
  });

  it('draws nothing from text that is not a PSBT', () => {
    expect(drawPayjoin('hello', PAYJOIN_SAMPLE.proposal_psbt)).toBeNull();
    expect(drawPayjoin('cHNidP8=', 'cHNidP8=')).toBeNull();
    expect(looksLikePsbt('abandon abandon about')).toBe(false);
  });

  it('only calls a check passed when the answer says so', () => {
    const view = page();
    expect(view.checks({ is_valid: null } as any).map(c => c.state)).toEqual([null, null, null, null, null]);
    expect(view.checks(answer()).map(c => c.state)).toEqual([true, true, true, null, null]);
    expect(view.checks(answer({ psbt_envelope_checks_passed: false }))[0].state).toBe(false);
  });

  it('says what went wrong and what is left to do', () => {
    const view = page();
    expect(view.reason(answer())).toContain('Sign it in your wallet');
    expect(view.reason(answer({ chain_verified: null }))).toBe('Some checks could not run yet.');
    expect(view.reason(answer({ is_valid: false, chain_verified: false }))).toContain('spent or does not exist');
    expect(view.reason(answer({ is_valid: false }))).toBe('');
  });

  it('offers the outputs of the original payment to choose from', async () => {
    const view = page();
    view.loadDemoPsbts();
    await vi.waitFor(() => expect(view.picture).not.toBeNull());
    expect(view.originalTargets.map(t => t.amount)).toEqual([60_000n, 39_000n]);
    expect(view.name(view.originalTargets[0])).toMatch(/^0\.0006 BTC to bc1q/);
    view.reset();
    expect([view.picture, view.originalTargets.length]).toEqual([null, 0]);
  });

  it('lets only PSBTs be sent from the button', () => {
    const view = page();
    view.originalPsbt = PAYJOIN_SAMPLE.original_psbt; view.proposalPsbt = 'a secret phrase';
    expect(view.ready).toBe(false);
    view.proposalPsbt = PAYJOIN_SAMPLE.proposal_psbt;
    expect(view.ready).toBe(true);
  });
});
