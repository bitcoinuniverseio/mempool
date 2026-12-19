import {
  aggregatePoolFeePolicies,
  wilsonInterval95,
  type RawPoolBlockFeeRow,
} from '../api/mining/pool-fee-policies';

describe('Pool fee policy calibration (Spec §6.F)', () => {
  it('computes Wilson 95% confidence intervals cleanly within [0, 1]', () => {
    const [low, high] = wilsonInterval95(8, 10);
    expect(low).toBeGreaterThan(0.45);
    expect(high).toBeLessThan(0.96);
    expect(low).toBeLessThan(high);
    expect(wilsonInterval95(0, 0)).toEqual([0, 1]);
  });

  it('excludes unknown pools, suppresses thin samples (<5 blocks), and computes sub-1 sat/vB tier eligibility', () => {
    const rows: RawPoolBlockFeeRow[] = [
      // 10 Foundry blocks accepting 0.2 sat/vB
      ...Array.from({ length: 10 }, (_, idx) => ({
        height: 980800 - idx,
        poolSlug: 'foundryusa',
        poolName: 'Foundry USA',
        minFeeSatVb: 0.2,
        medianFeeSatVb: 1.1,
        txCount: 2500,
      })),
      // 10 F2Pool blocks enforcing 1.0 sat/vB floor
      ...Array.from({ length: 10 }, (_, idx) => ({
        height: 980790 - idx,
        poolSlug: 'f2pool',
        poolName: 'F2Pool',
        minFeeSatVb: 1.0,
        medianFeeSatVb: 1.5,
        txCount: 2400,
      })),
      // 2 thin-sample pool blocks (must be suppressed)
      {
        height: 980780,
        poolSlug: 'smallpool',
        poolName: 'Small Pool',
        minFeeSatVb: 0.1,
        medianFeeSatVb: 0.5,
        txCount: 1500,
      },
      {
        height: 980779,
        poolSlug: 'smallpool',
        poolName: 'Small Pool',
        minFeeSatVb: 0.1,
        medianFeeSatVb: 0.5,
        txCount: 1500,
      },
      // 3 unknown pool blocks (must be excluded from attribution)
      {
        height: 980778,
        poolSlug: 'unknown',
        poolName: 'Unknown',
        minFeeSatVb: 0.1,
        medianFeeSatVb: 1.0,
        txCount: 1000,
      },
      {
        height: 980777,
        poolSlug: null,
        poolName: null,
        minFeeSatVb: 0.1,
        medianFeeSatVb: 1.0,
        txCount: 1000,
      },
      {
        height: 980776,
        poolSlug: 'unknown',
        poolName: 'Unknown',
        minFeeSatVb: 0.5,
        medianFeeSatVb: 1.0,
        txCount: 1000,
      },
    ];

    const report = aggregatePoolFeePolicies(
      rows,
      144,
      new Date('2026-12-19T16:00:00Z'),
    );
    expect(report.totalBlocks).toBe(25);
    expect(report.excludedUnknownBlocks).toBe(3);
    expect(report.attributedBlocks).toBe(22);
    expect(report.excludedUnknownShare).toBe(0.12);
    expect(report.propagationCutoffSeconds).toBe(30);

    const smallPool = report.pools.find((p) => p.poolSlug === 'smallpool');
    expect(smallPool?.suppressed).toBe(true);
    expect(smallPool?.observedFloorSatVb).toBeNull();
    expect(smallPool?.tiers.every((t) => t.suppressed && t.acceptanceShare === null)).toBe(true);

    const foundry = report.pools.find((p) => p.poolSlug === 'foundryusa');
    expect(foundry?.suppressed).toBe(false);
    expect(foundry?.observedFloorSatVb).toBe(0.2);
    expect(foundry?.tiers.find((t) => t.tierSatVb === 0.2)?.acceptanceShare).toBe(1);
    expect(foundry?.tiers.find((t) => t.tierSatVb === 0.1)?.acceptanceShare).toBe(0);

    const f2pool = report.pools.find((p) => p.poolSlug === 'f2pool');
    expect(f2pool?.observedFloorSatVb).toBe(1);
    expect(f2pool?.tiers.find((t) => t.tierSatVb === 0.2)?.acceptanceShare).toBe(0);
    expect(f2pool?.tiers.find((t) => t.tierSatVb === 1.0)?.acceptanceShare).toBe(1);

    const tier02 = report.tiers.find((t) => t.tierSatVb === 0.2);
    expect(tier02?.eligibleHashShare).toBeCloseTo(10 / 22, 3);
    expect(tier02?.nextThreeBlocksProbability).toBeGreaterThan(0.8);
  });
});

describe('BlocksRepository sub-1 sat/vB and contiguous reward-stats fixes', () => {
  it('detects sparse block history gaps instead of fabricating startBlock 0', async () => {
    const dbMock = {
      query: jest.fn()
        .mockResolvedValueOnce([[{
          startBlock: 0,
          endBlock: 980800,
          blockCount: 3,
          totalReward: 5626900000,
          totalFee: 1900000,
          totalTx: 5501,
        }]])
        .mockResolvedValueOnce([[
          { height: 980800, tx_count: 3000, fees: 1000000, reward: 313500000 },
          { height: 980799, tx_count: 2500, fees: 900000, reward: 313400000 },
          // Gap here: 980798 missing, jumps to 0
          { height: 0, tx_count: 1, fees: 0, reward: 5000000000 },
        ]]),
    };
    jest.resetModules();
    jest.doMock('../database', () => ({ __esModule: true, default: dbMock }));
    jest.doMock('../api/mempool-blocks', () => ({ __esModule: true, default: {} }));
    const { default: BlocksRepository } = await import('../repositories/BlocksRepository');
    const stats = await BlocksRepository.$getBlockStats(100);
    expect(stats.startBlock).toBe(980799);
    expect(stats.endBlock).toBe(980800);
    expect((stats as { contiguous?: boolean }).contiguous).toBe(false);
    expect((stats as { actualBlockCount?: number }).actualBlockCount).toBe(2);
    expect(stats.totalTx).toBe(5500);
  });

  it('uses floating-point ROUND(AVG(CAST(... AS DOUBLE)), 4) for historical block fee rates', async () => {
    const queryCalls: string[] = [];
    const dbMock = {
      query: jest.fn().mockImplementation(async (sql: string) => {
        queryCalls.push(sql);
        return [[{
          avgHeight: 980800,
          timestamp: 1797690000,
          avgFee_0: 0.125,
          avgFee_10: 0.2,
          avgFee_25: 0.35,
          avgFee_50: 0.5,
          avgFee_75: 0.85,
          avgFee_90: 1.2,
          avgFee_100: 2.5,
        }]];
      }),
    };
    jest.resetModules();
    jest.doMock('../database', () => ({ __esModule: true, default: dbMock }));
    jest.doMock('../api/mempool-blocks', () => ({ __esModule: true, default: {} }));
    const { default: BlocksRepository } = await import('../repositories/BlocksRepository');
    const rows = await BlocksRepository.$getHistoricalBlockFeeRates(1, '24h');
    expect(rows[0].avgFee_10).toBe(0.2);
    expect(queryCalls[0]).toContain("ROUND(AVG(CAST(JSON_EXTRACT(fee_span, '$[1]') AS DOUBLE)), 4)");
    expect(queryCalls[0]).not.toContain("CAST(AVG(JSON_EXTRACT(fee_span, '$[1]')) as INT)");
  });
});
