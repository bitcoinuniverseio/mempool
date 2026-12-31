import { describe, expect, it } from 'vitest';
import { PoolRankingComponent } from './pool-ranking.component';

const at = (window: string, stats: object): number | null => {
  const ranking = Object.create(PoolRankingComponent.prototype);
  ranking.miningWindowPreference = window;
  return ranking.hashrate(stats);
};

describe('pool ranking hashrate', () => {
  const stats = { lastEstimatedHashrate: 930, lastEstimatedHashrate3d: 992, lastEstimatedHashrate1w: 933 };

  it('reads the figure of the chosen window', () => {
    expect([at('24h', stats), at('3d', stats), at('1w', stats)]).toEqual([930, 992, 933]);
  });

  it('has no figure for a longer window, or when the server sent none', () => {
    expect(at('1m', stats)).toBeNull();
    expect(at('24h', { lastEstimatedHashrate: 0 })).toBeNull();
    expect(at('1w', { lastEstimatedHashrate: 0, lastEstimatedHashrate1w: NaN })).toBeNull();
  });
});
