import { describe, expect, it } from 'vitest';
import { compactZec, trendChart } from './zcash-trend';

const M = 100000000000000;
function trend(): any {
  return {schema: 'zcash-private-trend-v1', network: 'mainnet', points: [0, 1, 2, 3].map(index => ({
    height: index, time: Date.UTC(2023 + index, 0, 1) / 1000, supplyZat: String(16 * M),
    privateZat: {sprout: '0', sapling: String(M), orchard: String(index * M), ironwood: index === 3 ? String(M / 2) : '0'},
  }))};
}
describe('private ZEC trend chart', () => {
  it('stacks pools under a round top and names each year', () => {
    const chart = trendChart(trend())!;
    expect(chart.top).toBe('5M');
    expect(chart.points.map(point => point.total)).toEqual(['1.00M', '2.00M', '3.00M', '4.50M']);
    expect(chart.points[3]).toMatchObject({x: 100, y: 10, share: '28.1'});
    expect(chart.years.map(year => year.label)).toEqual(['2024', '2025']);
    expect(chart.nearest(0.4)).toBe(1);
  });
  it('ends on the balances the page leads with', () => {
    const summary: any = {network: 'mainnet', tipHeight: 9, nodeAccountedSupplyZat: String(16 * M), source: {observedAt: '2026-06-01T00:00:00Z'},
      pools: [{id: 'orchard', balanceZat: String(4 * M)}, {id: 'transparent', balanceZat: String(12 * M)}]};
    expect(trendChart(trend(), summary)!.points.at(-1)).toMatchObject({x: 100, total: '4.00M', share: '25.0'});
  });
  it.each(['missing pool', 'unordered', 'negative', 'short'])('draws nothing for %s data', mutation => {
    const value = trend();
    if (mutation === 'missing pool') delete value.points[1].privateZat.orchard;
    if (mutation === 'unordered') value.points[1].time = 0;
    if (mutation === 'negative') value.points[1].privateZat.orchard = '-1';
    if (mutation === 'short') value.points.length = 2;
    expect(trendChart(value)).toBeNull();
  });
  it('shortens amounts', () => {
    expect(['490486200000000', '24535136753182', '90283318888', '3'].map(compactZec)).toEqual(['4.90M', '245K', '903', '0']);
  });
});
