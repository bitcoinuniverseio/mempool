import { describe, expect, it, vi } from 'vitest';
import { StakingParametersComponent } from './staking-parameters.component';

describe('stake limits', () => {
  const page = new StakingParametersComponent({} as any, { markForCheck: vi.fn() } as any);
  it('shows both limits in the same unit, exactly, and never a zero for a missing one', () => {
    expect([1_000_000, 10_000_000_000, 1, 0].map((sats) => page.btc(sats))).toEqual(['0.01', '100', '0.00000001', '0']);
    expect([null, undefined, 1.5].map((sats) => page.btc(sats))).toEqual(['Not known', 'Not known', 'Not known']);
  });
});
