import DB from '../../database';

export const FEE_TIERS_SAT_VB = [0.1, 0.2, 0.5, 1.0] as const;
export const MIN_POOL_SAMPLE_BLOCKS = 5;

export interface RawPoolBlockFeeRow {
  height: number;
  poolSlug: string | null;
  poolName: string | null;
  minFeeSatVb: number | null;
  medianFeeSatVb: number | null;
  txCount: number;
}

export interface TierObservation {
  tierSatVb: number;
  acceptedBlocks: number;
  sampleBlocks: number;
  acceptanceShare: number | null;
  confidenceInterval95: [number, number] | null;
  suppressed: boolean;
}

export interface PoolFeePolicySummary {
  poolSlug: string;
  poolName: string;
  sampleBlocks: number;
  hashShare: number;
  observedFloorSatVb: number | null;
  suppressed: boolean;
  tiers: TierObservation[];
}

export interface AggregateTierEligibility {
  tierSatVb: number;
  eligibleHashShare: number;
  nextThreeBlocksProbability: number;
  contributingPools: number;
}

export interface PoolFeePolicyReport {
  schemaVersion: 'universe-pool-fee-policies-v1';
  windowBlocks: number;
  totalBlocks: number;
  attributedBlocks: number;
  excludedUnknownBlocks: number;
  excludedUnknownShare: number;
  propagationCutoffSeconds: 30;
  disclaimer: string;
  tiers: AggregateTierEligibility[];
  pools: PoolFeePolicySummary[];
  generatedAt: string;
}

/** Wilson 95% binomial confidence interval for k successes in n trials. */
export function wilsonInterval95(k: number, n: number): [number, number] {
  if (n <= 0) return [0, 1];
  const z = 1.959963984540054;
  const z2 = z * z;
  const p = Math.min(1, Math.max(0, k / n));
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return [
    Math.round(Math.max(0, center - half) * 10000) / 10000,
    Math.round(Math.min(1, center + half) * 10000) / 10000,
  ];
}

/**
 * Computes empirical pool fee-tier inclusion statistics without inferring
 * censorship, policy intent, or confirmation guarantees.
 */
export function aggregatePoolFeePolicies(
  rows: readonly RawPoolBlockFeeRow[],
  windowBlocks: number,
  now: Date = new Date(),
): PoolFeePolicyReport {
  const totalBlocks = rows.length;
  const byPool = new Map<
    string,
    { poolName: string; minFees: number[]; blocks: number }
  >();
  let excludedUnknownBlocks = 0;

  for (const row of rows) {
    const slug = (row.poolSlug ?? '').trim().toLowerCase();
    if (!slug || slug === 'unknown') {
      excludedUnknownBlocks += 1;
      continue;
    }
    const existing = byPool.get(slug) ?? {
      poolName: (row.poolName ?? slug).trim() || slug,
      minFees: [],
      blocks: 0,
    };
    existing.blocks += 1;
    if (
      typeof row.minFeeSatVb === 'number' &&
      Number.isFinite(row.minFeeSatVb) &&
      row.minFeeSatVb >= 0 &&
      row.txCount > 1
    ) {
      existing.minFees.push(row.minFeeSatVb);
    }
    byPool.set(slug, existing);
  }

  const attributedBlocks = totalBlocks - excludedUnknownBlocks;
  const pools: PoolFeePolicySummary[] = [];

  for (const [poolSlug, entry] of byPool.entries()) {
    const sampleBlocks = entry.minFees.length;
    const suppressed = sampleBlocks < MIN_POOL_SAMPLE_BLOCKS;
    const hashShare =
      attributedBlocks > 0
        ? Math.round((entry.blocks / attributedBlocks) * 10000) / 10000
        : 0;
    const sortedFees = [...entry.minFees].sort((a, b) => a - b);
    const observedFloorSatVb =
      !suppressed && sortedFees.length > 0
        ? Math.round(sortedFees[0] * 10000) / 10000
        : null;

    const tiers: TierObservation[] = FEE_TIERS_SAT_VB.map((tierSatVb) => {
      const acceptedBlocks = entry.minFees.filter(
        (fee) => fee <= tierSatVb + 1e-9,
      ).length;
      if (suppressed) {
        return {
          tierSatVb,
          acceptedBlocks,
          sampleBlocks,
          acceptanceShare: null,
          confidenceInterval95: null,
          suppressed: true,
        };
      }
      return {
        tierSatVb,
        acceptedBlocks,
        sampleBlocks,
        acceptanceShare: Math.round((acceptedBlocks / sampleBlocks) * 10000) / 10000,
        confidenceInterval95: wilsonInterval95(acceptedBlocks, sampleBlocks),
        suppressed: false,
      };
    });

    pools.push({
      poolSlug,
      poolName: entry.poolName,
      sampleBlocks,
      hashShare,
      observedFloorSatVb,
      suppressed,
      tiers,
    });
  }

  pools.sort((a, b) => b.hashShare - a.hashShare || a.poolSlug.localeCompare(b.poolSlug));

  const tiers: AggregateTierEligibility[] = FEE_TIERS_SAT_VB.map((tierSatVb) => {
    let weightedAccept = 0;
    let contributingPools = 0;
    for (const pool of pools) {
      if (pool.suppressed) continue;
      const obs = pool.tiers.find((t) => t.tierSatVb === tierSatVb);
      if (!obs || obs.acceptanceShare === null) continue;
      contributingPools += 1;
      weightedAccept += pool.hashShare * obs.acceptanceShare;
    }
    const eligibleHashShare = Math.round(Math.min(1, weightedAccept) * 10000) / 10000;
    const nextThreeBlocksProbability =
      Math.round((1 - Math.pow(1 - eligibleHashShare, 3)) * 10000) / 10000;
    return {
      tierSatVb,
      eligibleHashShare,
      nextThreeBlocksProbability,
      contributingPools,
    };
  });

  return {
    schemaVersion: 'universe-pool-fee-policies-v1',
    windowBlocks,
    totalBlocks,
    attributedBlocks,
    excludedUnknownBlocks,
    excludedUnknownShare:
      totalBlocks > 0
        ? Math.round((excludedUnknownBlocks / totalBlocks) * 10000) / 10000
        : 0,
    propagationCutoffSeconds: 30,
    disclaimer:
      'Empirical recent block observations only. Excludes unknown pools and arrivals under 30s before discovery. Not a policy guarantee or censorship inference.',
    tiers,
    pools,
    generatedAt: now.toISOString(),
  };
}

/** @asyncUnsafe */
export async function computePoolFeePolicies(
  windowBlocks: number,
): Promise<PoolFeePolicyReport> {
  const query = `
    SELECT
      b.height as height,
      p.slug as poolSlug,
      p.name as poolName,
      CAST(JSON_EXTRACT(b.fee_span, '$[0]') AS DOUBLE) as minFeeSatVb,
      CAST(JSON_EXTRACT(b.fee_span, '$[3]') AS DOUBLE) as medianFeeSatVb,
      b.tx_count as txCount
    FROM blocks b
    LEFT JOIN pools p ON b.pool_id = p.id
    WHERE b.stale = 0
    ORDER BY b.height DESC
    LIMIT ?`;
  let rows: unknown = [];
  try {
    const result = await DB.query(query, [windowBlocks]);
    rows = Array.isArray(result) ? result[0] : [];
  } catch (err) {
    throw err;
  }
  const normalized: RawPoolBlockFeeRow[] = Array.isArray(rows)
    ? rows.map((raw) => {
        const row = raw as Record<string, unknown>;
        return {
          height: Number(row.height),
          poolSlug: typeof row.poolSlug === 'string' ? row.poolSlug : null,
          poolName: typeof row.poolName === 'string' ? row.poolName : null,
          minFeeSatVb:
            row.minFeeSatVb === null || row.minFeeSatVb === undefined
              ? null
              : Number(row.minFeeSatVb),
          medianFeeSatVb:
            row.medianFeeSatVb === null || row.medianFeeSatVb === undefined
              ? null
              : Number(row.medianFeeSatVb),
          txCount: Number(row.txCount ?? 0),
        };
      })
    : [];
  return aggregatePoolFeePolicies(normalized, windowBlocks);
}
