// @vitest-environment jsdom
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { PAYJOIN_SAMPLE } from './payjoin-sample';
import { asksForOpenSignature, drawPayjoin } from './payjoin-picture';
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

  /** The sample proposal with a signature type asked of one input. */
  const asking = (type: number, at: number): string => {
    const bytes = Array.from(atob(PAYJOIN_SAMPLE.proposal_psbt), c => c.charCodeAt(0));
    const start = (skip: number): number => {
      let i = 5;
      for (let map = 0; ; map++) { if (map === skip) { return i; } while (bytes[i]) { i += 1 + bytes[i]; const long = bytes[i] === 0xfd; i += (long ? 3 : 1) + (long ? bytes[i + 1] + bytes[i + 2] * 256 : bytes[i]); } i++; }
    };
    bytes.splice(start(1 + at), 0, 1, 3, 4, type, 0, 0, 0);
    return btoa(String.fromCharCode(...bytes));
  };

  it.each([0x02, 0x03, 0x81, 0x82, 0x83, 0x50])('says do not sign when your coin is asked for signature type %i, whatever the server says', async type => {
    const mine = drawPayjoin(PAYJOIN_SAMPLE.original_psbt, asking(type, 0)) && [0, 1].find(at => asksForOpenSignature(PAYJOIN_SAMPLE.original_psbt, asking(type, at)));
    expect(mine).toBeDefined();
    expect(asksForOpenSignature(PAYJOIN_SAMPLE.original_psbt, asking(type, 1 - Number(mine)))).toBe(false);
    const view = page();
    view.originalPsbt = PAYJOIN_SAMPLE.original_psbt; view.proposalPsbt = asking(type, Number(mine)); view.edited();
    await vi.waitFor(() => expect(view.openSignature).toBe(true));
    const good = answer({ is_valid: true, final_signatures_verified: true, node_policy_accepted: true });
    expect([view.verdict(good), view.checks(good)[0].state]).toEqual([false, false]);
    expect(view.reason(good)).toContain('Do not sign it');
    view.reset();
    expect(view.openSignature).toBe(false);
  });

  it('stays quiet for a plain signature, and passes on a warning from the server', () => {
    expect(asksForOpenSignature(PAYJOIN_SAMPLE.original_psbt, PAYJOIN_SAMPLE.proposal_psbt)).toBe(false);
    for (const at of [0, 1]) { expect(asksForOpenSignature(PAYJOIN_SAMPLE.original_psbt, asking(1, at))).toBe(false); }
    expect(page().reason(answer({ is_valid: false, psbt_envelope_checks_passed: false, validation_messages: ['Other.', 'Do not sign: because.'] }))).toBe('Do not sign: because.');
  });
});
