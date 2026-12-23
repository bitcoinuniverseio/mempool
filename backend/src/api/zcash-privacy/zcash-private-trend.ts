import { ZcashPublicReader } from './zcash-owned-reader';
import { PRIVATE_POOLS } from './zcash-pool-observation';
import { ZcashPrivacyEvidenceError } from './zcash-source-error';
import { ZcashPrivateTrend, ZcashPrivateTrendPoint } from './zcash-privacy.types';

/** Known mainnet block dates (seconds). Heights between them are estimated; every point carries its real block time. */
const ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [419200, Date.UTC(2018, 9, 28) / 1000],
  [653600, Date.UTC(2019, 11, 11) / 1000],
  [1687104, Date.UTC(2022, 4, 31) / 1000],
  [2726400, Date.UTC(2024, 10, 23) / 1000],
  [3428143, Date.UTC(2026, 6, 28) / 1000],
  [3543405, Date.UTC(2026, 10, 6) / 1000],
];
const SPACING = 25;
const SETTLED = 1000;
const AMOUNT = /^(0|[1-9][0-9]{0,15})$/;

/** The first day of every second month since Sapling, as block heights below the settled tip. */
export function trendHeights(tip: number): number[] {
  const heights: number[] = [];
  for (let month = 0; ; month += 2) {
    const time = Date.UTC(2018, 10 + month, 1) / 1000;
    let next = ANCHORS.findIndex(anchor => anchor[1] > time);
    if (next < 1) next = ANCHORS.length;
    const [height, at] = ANCHORS[next - 1];
    const pace = next < ANCHORS.length ? (ANCHORS[next][0] - height) / (ANCHORS[next][1] - at) : 1 / SPACING;
    const estimate = Math.round(height + (time - at) * pace);
    if (estimate > tip - SETTLED) return heights;
    heights.push(estimate);
  }
}

/** Private balances over time. Old blocks never change, so each one is read once. */
export class ZcashPrivateTrendReader {
  private readonly points = new Map<number, ZcashPrivateTrendPoint>();
  private pending: Promise<ZcashPrivateTrend> | undefined;
  constructor(private readonly reader: ZcashPublicReader) {}

  /** @asyncUnsafe Propagates typed evidence failures to the mounted route handler. */
  public async read(network: string): Promise<ZcashPrivateTrend> {
    if (network !== 'mainnet') throw new ZcashPrivacyEvidenceError('trend-mainnet-only', 'The private balance trend covers mainnet.', 404);
    this.pending ??= this.fill().finally(() => { this.pending = undefined; });
    return this.pending;
  }

  /** @asyncUnsafe Propagates typed evidence failures to read. */
  private async fill(): Promise<ZcashPrivateTrend> {
    const info = await this.reader.call('getblockchaininfo', []);
    if (info?.chain !== 'main' || !Number.isSafeInteger(info.blocks)) throw invalid();
    const heights = trendHeights(info.blocks);
    const missing = heights.filter(height => !this.points.has(height));
    for (let i = 0; i < missing.length; i += 4) {
      const blocks = await Promise.all(missing.slice(i, i + 4).map(height => this.reader.call('getblock', [String(height), 1])));
      blocks.forEach((block, index) => this.points.set(missing[i + index], decode(block, missing[i + index])));
    }
    return {schema: 'zcash-private-trend-v1', network: 'mainnet', points: heights.map(height => this.points.get(height) as ZcashPrivateTrendPoint)};
  }
}

const invalid = () => new ZcashPrivacyEvidenceError('invalid-pool-evidence', 'The owned node returned incomplete pool balances.');

function decode(block: any, height: number): ZcashPrivateTrendPoint {
  if (block?.height !== height || !Number.isSafeInteger(block.time) || !Array.isArray(block.valuePools)) throw invalid();
  const amounts = new Map<string, string>();
  for (const pool of block.valuePools) {
    const amount = String(pool?.chainValueZat);
    if (!AMOUNT.test(amount) || amounts.has(pool.id)) throw invalid();
    amounts.set(pool.id, amount);
  }
  const supplyZat = String(block.chainSupply?.chainValueZat);
  if (!AMOUNT.test(supplyZat) || [...amounts.values()].reduce((sum, amount) => sum + BigInt(amount), 0n) !== BigInt(supplyZat)) throw invalid();
  return {height, time: block.time, supplyZat, privateZat: Object.fromEntries(PRIVATE_POOLS.map(id => [id, amounts.get(id) ?? '0']))};
}
