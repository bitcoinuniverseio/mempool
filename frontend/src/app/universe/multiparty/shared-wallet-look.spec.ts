import { describe, expect, it } from 'vitest';
import { afterLosing, withStolen, MultipartyOverviewComponent } from './multiparty-overview.component';
import { MultipartyPoliciesComponent, timeLockRule } from './multiparty-policies.component';

describe('what a shared wallet survives', () => {
  it('two of three survives one lost key, two of two does not', () => {
    expect(afterLosing({ name: '', need: 2, keys: 3 }, 1)).toEqual({ open: true, keys: ['used', 'used', 'lost'] });
    expect(afterLosing({ name: '', need: 2, keys: 2 }, 1)).toEqual({ open: false, keys: ['spare', 'lost'] });
  });
  it('one stolen key never opens a wallet on offer', () => {
    for (const wallet of new MultipartyOverviewComponent().wallets) { expect(withStolen(wallet, 1).open).toBe(false); }
  });
});

describe('the time lock rule', () => {
  it('counts the wait in blocks', () => {
    expect(timeLockRule(90)).toBe('wsh(thresh(2,pk(@0/**),s:pk(@1/**),sln:older(12960)))');
  });
  it('never offers a wait longer than the network can count', () => {
    for (const { days } of new MultipartyPoliciesComponent().waits) { expect(days * 144).toBeLessThanOrEqual(65535); }
  });
});
