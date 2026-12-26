import { describe, expect, it } from 'vitest';
import { ALL_COINS, coinsMade, nextHalving, rewardAt } from './coins-made';

describe('how many bitcoins exist', () => {
  it('follows the reward rules of Bitcoin exactly', () => {
    expect(ALL_COINS).toBe(2099999997690000n);
    expect([coinsMade(0), coinsMade(209_999), coinsMade(210_000)]).toEqual([5_000_000_000n, 1_050_000_000_000_000n, 1_050_002_500_000_000n]);
    expect(coinsMade(839_999)).toBe(1_968_750_000_000_000n);
    expect(coinsMade(6_930_000)).toBe(ALL_COINS); expect(coinsMade(99_000_000)).toBe(ALL_COINS);
    expect([rewardAt(839_999), rewardAt(840_000), rewardAt(6_930_000)]).toEqual([625_000_000n, 312_500_000n, 0n]);
  });
  it('knows no coins for a height that is not one', () => { for (const height of [-1, 1.5, NaN]) { expect(coinsMade(height)).toBe(0n); } });
  it('names the next halving block', () => {
    const next = nextHalving(981_600, Date.UTC(2026, 11, 26));
    expect(next.block).toBe(1_050_000); expect(next.when.getUTCFullYear()).toBe(2028);
    expect(nextHalving(840_000, 0).block).toBe(1_050_000);
  });
});
