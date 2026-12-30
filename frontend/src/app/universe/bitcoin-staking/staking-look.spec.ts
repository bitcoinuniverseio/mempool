import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { intelligenceFixtures } from '../../../../../scripts/universe/visual-qa/intelligence-fixtures.mjs';
import { BitcoinStakingApiService } from './bitcoin-staking.service';
import { StakingFindComponent, lasts, phaseSays, phases } from './staking-look';

describe('staking in plain words', () => {
  it('says every state in the words of what happened to the bitcoin, and never calls an unknown one fine', () => {
    expect(['active', 'unbonding_requested', 'unbonded', 'withdrawn', 'slashed_pending'].map(phaseSays)).toEqual(['Locked', 'Coming back', 'Ready to take back', 'Taken back', 'Penalised']);
    expect(['invalid_script', 'something_new', ''].map(phaseSays)).toEqual(['Not accepted', 'Not accepted', 'Not accepted']);
  });

  it('adds states together and leaves out what the source did not say', () => {
    expect(phases({ active: 3, unbonding_requested: 1, unbonding_active: 2, slashed: 0, withdrawn: null as never })).toEqual([{ phase: 'locked', name: 'Locked', count: 3 }, { phase: 'leaving', name: 'Coming back', count: 3 }]);
    expect(phases(undefined)).toEqual([]);
  });

  it('turns blocks into time a person can plan with', () => {
    expect([6, 144, 1008, 64000].map(lasts)).toEqual(['about 1 hour', 'about 24 hours', 'about 7 days', 'about 15 months']);
    expect([null, -1, 1.5].map(lasts)).toEqual(['Not known', 'Not known', 'Not known']);
  });

  it('opens only a real payment ID, also from a pasted link', () => {
    const router = { navigate: vi.fn() };
    const find = new StakingFindComponent(router as never, { network: 'signet', env: { ROOT_NETWORK: 'mainnet', BASE_MODULE: 'mempool' } } as never);
    find.payment = 'bc1qnotapayment'; find.open();
    expect(find.wrong).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
    find.payment = 'https://explorer.example/tx/' + 'AB'.repeat(32) + '?x=1'; find.open();
    expect(router.navigate).toHaveBeenCalledWith(['/signet/tx', 'ab'.repeat(32)]);
  });

  it('has samples the pages accept', () => {
    const http = { get: (url: string) => of((intelligenceFixtures as any)['GET ' + url]), post: (url: string) => of((intelligenceFixtures as any)['POST ' + url]) };
    const api = new BitcoinStakingApiService(http as never, { isBrowser: true, network: '', networkChanged$: of('') } as never);
    const got = vi.fn(), failed = vi.fn();
    for (const read of [api.getOverview$(), api.getDelegations$(), api.getDelegationById$('del-882001-allnodes'), api.getFinalityProviders$(), api.getFinalityProviderById$('fp-allnodes-01'), api.getParameters$(), api.getEvidence$(), api.reconcile$('babylon-pos-hub-1')]) {
      (read as any).subscribe({ next: got, error: failed });
    }
    expect(failed).not.toHaveBeenCalled();
    expect(got).toHaveBeenCalledTimes(8);
  });
});
