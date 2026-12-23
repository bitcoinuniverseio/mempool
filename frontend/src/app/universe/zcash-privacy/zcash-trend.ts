import { ZcashPrivacySummary, ZcashPrivateTrend, ZcashPrivateTrendPoint } from '@app/universe/universe.types';

/** Bottom to top. The oldest pool sits at the base, so each newer one is seen arriving on top. */
export const TREND_POOLS = ['sprout', 'sapling', 'orchard', 'ironwood'] as const;

export interface TrendPoint {
  readonly x: number;
  readonly y: number;
  readonly date: Date;
  readonly total: string;
  readonly share: string;
}

export interface TrendChart {
  readonly areas: readonly { readonly id: string; readonly path: string }[];
  readonly points: readonly TrendPoint[];
  readonly years: readonly { readonly label: string; readonly x: number }[];
  readonly top: string;
  nearest(position: number): number;
}

const AMOUNT = /^(0|[1-9][0-9]{0,15})$/;

/** 4904862.15 ZEC reads as 4.9M. */
export function compactZec(zat: string): string {
  const amount = Number(BigInt(zat) / 100000n) / 1000;
  if (amount >= 1e6) return (amount / 1e6).toFixed(amount >= 1e7 ? 1 : 2) + 'M';
  if (amount >= 1e4) return (amount / 1e3).toFixed(0) + 'K';
  return amount.toLocaleString('en-US', {maximumFractionDigits: amount >= 100 ? 0 : 2});
}

/** The current balances as the last point, so the chart ends on the same number the page leads with. */
function latest(summary: ZcashPrivacySummary | undefined): ZcashPrivateTrendPoint[] {
  if (!summary || summary.network !== 'mainnet') return [];
  return [{height: summary.tipHeight, time: Math.floor(Date.parse(summary.source.observedAt) / 1000), supplyZat: summary.nodeAccountedSupplyZat,
    privateZat: Object.fromEntries(TREND_POOLS.map(id => [id, summary.pools.find(pool => pool.id === id)?.balanceZat ?? '0']))}];
}

/** Stacked areas in a 100 by 100 box, or null when the reading is not usable. */
export function trendChart(reading: ZcashPrivateTrend | null | undefined, summary?: ZcashPrivacySummary): TrendChart | null {
  const trend = reading && Array.isArray(reading.points) ? {...reading, points: [...reading.points, ...latest(summary)]} : null;
  if (trend?.schema !== 'zcash-private-trend-v1' || trend.network !== 'mainnet' || trend.points.length < 3) return null;
  for (const [index, point] of trend.points.entries()) {
    if (!Number.isSafeInteger(point?.time) || index > 0 && point.time <= trend.points[index - 1].time || !AMOUNT.test(point.supplyZat) || point.supplyZat === '0'
      || TREND_POOLS.some(id => !AMOUNT.test(point.privateZat?.[id]))) return null;
  }
  const stacks = trend.points.map(point => {
    let sum = 0n;
    return TREND_POOLS.map(id => sum += BigInt(point.privateZat[id]));
  });
  const totals = stacks.map(stack => stack[stack.length - 1]);
  const largest = totals.reduce((a, b) => b > a ? b : a, 1n);
  const million = 100000000000000n;
  const top = (largest / million + 1n) * million;
  const start = trend.points[0].time;
  const span = trend.points[trend.points.length - 1].time - start;
  const x = (time: number): number => Math.round((time - start) / span * 10000) / 100;
  const y = (value: bigint): number => 100 - Number(value * 10000n / top) / 100;
  const points = trend.points.map((point, index) => ({
    x: x(point.time), y: y(totals[index]), date: new Date(point.time * 1000), total: compactZec(totals[index].toString()),
    share: (Number(totals[index] * 10000n / BigInt(point.supplyZat)) / 100).toFixed(1),
  }));
  const areas = TREND_POOLS.map((id, level) => {
    const upper = points.map((point, index) => `${point.x},${y(stacks[index][level])}`);
    const lower = points.map((point, index) => `${point.x},${level ? y(stacks[index][level - 1]) : 100}`).reverse();
    return {id, path: `M${upper.join('L')}L${lower.join('L')}Z`};
  });
  const years: { label: string; x: number }[] = [];
  for (let year = points[0].date.getUTCFullYear() + 1; year <= points[points.length - 1].date.getUTCFullYear(); year++) {
    const at = x(Date.UTC(year, 0, 1) / 1000);
    // A label at the very edge would be cut in half.
    if (at > 5 && at < 97) years.push({label: String(year), x: at});
  }
  return {
    areas, points, years, top: compactZec(top.toString()).replace('.00', ''),
    nearest: position => points.reduce((best, point, index) => Math.abs(point.x - position * 100) < Math.abs(points[best].x - position * 100) ? index : best, 0),
  };
}
