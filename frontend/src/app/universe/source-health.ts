export type SourceHealthState =
  | 'ready'
  | 'behind'
  | 'catching-up'
  | 'degraded'
  | 'failed'
  | 'unconfigured'
  | 'unsupported'
  | 'unknown';

export type SourceHealthTone = 'ok' | 'warn' | 'bad' | 'idle';

export interface SourceCheckpointLike {
  readonly chain?: string | null;
  readonly network?: string | null;
  readonly heightAtomic?: string | number | null;
  readonly blockHash?: string | null;
  readonly observedAt?: string | null;
}

export interface SourceEntryLike {
  readonly authorityId?: string | null;
  readonly chain?: string | null;
  readonly network?: string | null;
  readonly protocols?: readonly string[] | null;
  readonly status?: string | null;
  readonly ready?: boolean | null;
  readonly stale?: boolean | null;
  readonly lagBlocks?: number | string | null;
  readonly blocksBehind?: number | string | null;
  readonly degradedReason?: string | null;
  readonly observedAt?: string | null;
  readonly checkpoint?: SourceCheckpointLike | null;
}

export interface ImpairedCheckpoint {
  readonly heightAtomic: string | null;
  readonly blockHash: string | null;
  readonly reason?: string | null;
}

export interface TrustedChainTip {
  readonly chain: string;
  readonly network: string;
  readonly heightAtomic: string;
  readonly blockHash?: string | null;
  readonly observedAtMs?: number;
}

export interface SourceHealthEvaluation {
  readonly state: SourceHealthState;
  readonly tone: SourceHealthTone;
  readonly label: string;
  readonly strictlyReady: boolean;
  readonly heightAtomic: string | null;
  readonly blockHash: string | null;
  readonly lagBlocks: number | null;
  readonly detail: string | null;
  /** Held across repeated polls after impairment until verified advancement or a proven corrected tip branch. */
  readonly impairedCheckpoint: ImpairedCheckpoint | null;
  /** True when the block hash changed at the same or lower height compared to prior observation or trusted tip. */
  readonly reorgDetected: boolean;
}

export interface EvaluateSourceOptions {
  /** Expected chain when evaluating a protocol-bound source. */
  readonly expectedChain?: string | null;
  /** Expected network when evaluating a network-scoped source. */
  readonly expectedNetwork?: string | null;
  /** Known trusted same-network chain tip height to compute lag independently. */
  readonly chainTipHeightAtomic?: string | number | null;
  /** Known trusted same-network chain tip block hash to verify branch agreement at tip. */
  readonly chainTipBlockHash?: string | null;
  /** Maximum allowed block lag before a source is classified as behind. */
  readonly maxLagBlocks?: number;
  /** Maximum checkpoint age in ms before a source is classified as behind. */
  readonly maxCheckpointAgeMs?: number;
  /** Maximum allowed future clock skew in ms before rejecting observation timestamps. */
  readonly maxClockSkewMs?: number;
  /** Current timestamp in ms for freshness and future-clock checks. */
  readonly nowMs?: number;
  /** Prior raw observation or prior SourceHealthEvaluation for the same authority. */
  readonly previous?: SourceEntryLike | SourceHealthEvaluation | null;
  /** Explicit persisted impaired checkpoint held across repeated unchanged polls. */
  readonly impairedCheckpoint?: ImpairedCheckpoint | null;
  /** Require a valid 64-hex checkpoint blockHash for strict readiness (defaults to true). */
  readonly requireBlockHash?: boolean;
  /** Require an explicit valid ISO observation timestamp for strict readiness (defaults to false for legacy fixtures). */
  readonly requireTimestamp?: boolean;
}

export type ObserveSourceOptions = Omit<EvaluateSourceOptions, 'previous' | 'impairedCheckpoint'>;

const DEFAULT_MAX_LAG_BLOCKS = 3;
const DEFAULT_MAX_CHECKPOINT_AGE_MS = 30 * 60 * 1000;
const DEFAULT_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const BLOCK_HASH_RE = /^[0-9a-f]{64}$/i;

function parseHeight(value: unknown): bigint | null {
  if (typeof value === 'bigint') {
    return value >= 0n ? value : null;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return BigInt(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  return null;
}

function normalizeStatus(status: unknown): string {
  return String(status ?? '').trim().toLowerCase();
}

function normalizeBlockHash(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().toLowerCase();
  return BLOCK_HASH_RE.test(trimmed) ? trimmed : null;
}

function hasExplicitValue(value: unknown): boolean {
  return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');
}

function parseLagValue(value: unknown): { present: boolean; valid: boolean; value: number | null } {
  if (!hasExplicitValue(value)) {
    return { present: false, valid: true, value: null };
  }
  if (typeof value === 'number') {
    if (Number.isSafeInteger(value) && value >= 0) {
      return { present: true, valid: true, value };
    }
    return { present: true, valid: false, value: null };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isSafeInteger(n) && n >= 0) {
        return { present: true, valid: true, value: n };
      }
    }
    return { present: true, valid: false, value: null };
  }
  return { present: true, valid: false, value: null };
}

function clampBigIntToNumber(diff: bigint): number {
  return diff > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(diff);
}

function isEvaluation(
  prev: SourceEntryLike | SourceHealthEvaluation | null | undefined,
): prev is SourceHealthEvaluation {
  return !!prev && typeof (prev as SourceHealthEvaluation).strictlyReady === 'boolean' && 'impairedCheckpoint' in prev;
}

function extractPriorState(options: EvaluateSourceOptions): {
  impaired: ImpairedCheckpoint | null;
  priorHeight: bigint | null;
  priorHash: string | null;
} {
  let impaired: ImpairedCheckpoint | null = options.impairedCheckpoint ?? null;
  let priorHeight: bigint | null = null;
  let priorHash: string | null = null;

  if (options.previous) {
    if (isEvaluation(options.previous)) {
      priorHeight = parseHeight(options.previous.heightAtomic);
      priorHash = normalizeBlockHash(options.previous.blockHash);
      if (!impaired && options.previous.impairedCheckpoint) {
        impaired = options.previous.impairedCheckpoint;
      } else if (!impaired && !options.previous.strictlyReady && options.previous.state !== 'unconfigured' && options.previous.state !== 'unsupported' && options.previous.state !== 'unknown') {
        impaired = {
          heightAtomic: options.previous.heightAtomic,
          blockHash: options.previous.blockHash,
          reason: options.previous.detail,
        };
      }
    } else {
      priorHeight = parseHeight(options.previous.checkpoint?.heightAtomic);
      priorHash = normalizeBlockHash(options.previous.checkpoint?.blockHash);
      const prevStatus = normalizeStatus(options.previous.status);
      const prevWasImpaired =
        prevStatus === 'degraded' ||
        prevStatus === 'partial' ||
        prevStatus === 'stale' ||
        prevStatus === 'unreachable' ||
        prevStatus === 'error' ||
        prevStatus === 'unavailable' ||
        prevStatus === 'down' ||
        prevStatus === 'syncing' ||
        prevStatus === 'pending' ||
        prevStatus === 'catching-up' ||
        options.previous.stale === true ||
        options.previous.ready === false;
      if (!impaired && prevWasImpaired) {
        impaired = {
          heightAtomic: priorHeight !== null ? priorHeight.toString() : null,
          blockHash: priorHash,
          reason: options.previous.degradedReason ?? `Previous status was ${prevStatus || 'impaired'}.`,
        };
      }
    }
  }

  return { impaired, priorHeight, priorHash };
}

function holdImpairedCheckpoint(
  currentHeight: bigint | null,
  currentHash: string | null,
  priorImpaired: ImpairedCheckpoint | null,
  reason: string | null,
): ImpairedCheckpoint {
  const priorHeight = parseHeight(priorImpaired?.heightAtomic);
  if (priorImpaired && (currentHeight === null || (priorHeight !== null && priorHeight > currentHeight))) {
    return priorImpaired;
  }
  return {
    heightAtomic: currentHeight !== null ? currentHeight.toString() : (priorImpaired?.heightAtomic ?? null),
    blockHash: currentHash ?? priorImpaired?.blockHash ?? null,
    reason: reason ?? priorImpaired?.reason ?? null,
  };
}

/**
 * Single unified per-source / per-operation health rule shared by
 * `/system-status`, `/protocols`, `/protocols/:id`, `/portfolio`, and `/receipt` (OVH-01 & OVH-05).
 *
 * - Always derives lag from trusted same-network chain tip when available,
 *   never trusting a contradictory reported lag (e.g. `lagBlocks: 0` when tip is 405 blocks ahead).
 * - Rejects future heights, conflicting tip hashes, missing/invalid durable checkpoints,
 *   future clocks, and expired observation timestamps.
 * - Holds an impaired checkpoint across repeated unchanged `ready` polls (`poll 2`, `poll 3`, ...)
 *   until verified block advancement (`height > impairedHeight`) or a proven corrected tip branch.
 */
export function evaluateSourceHealth(
  source: SourceEntryLike | null | undefined,
  options: EvaluateSourceOptions = {},
): SourceHealthEvaluation {
  const { impaired: priorImpaired, priorHeight, priorHash } = extractPriorState(options);

  if (!source) {
    return {
      state: 'unknown',
      tone: 'idle',
      label: 'Unknown',
      strictlyReady: false,
      heightAtomic: null,
      blockHash: null,
      lagBlocks: null,
      detail: 'No authority snapshot available.',
      impairedCheckpoint: priorImpaired,
      reorgDetected: false,
    };
  }

  const status = normalizeStatus(source.status);
  const tipHeight = parseHeight(options.chainTipHeightAtomic);
  const tipHash = normalizeBlockHash(options.chainTipBlockHash);
  const height = parseHeight(source.checkpoint?.heightAtomic);
  const heightAtomic = height !== null ? height.toString() : null;
  const rawBlockHash = source.checkpoint?.blockHash;
  const blockHash = normalizeBlockHash(rawBlockHash);
  const hasInvalidBlockHash = hasExplicitValue(rawBlockHash) && blockHash === null;

  const parsedBehind = parseLagValue(source.blocksBehind);
  const parsedLagField = parseLagValue(source.lagBlocks);
  const hasInvalidLagField = !parsedBehind.valid || !parsedLagField.valid;
  const reportedLagDisagrees =
    parsedBehind.value !== null &&
    parsedLagField.value !== null &&
    parsedBehind.value !== parsedLagField.value;
  const reportedLag = parsedBehind.value ?? parsedLagField.value;

  const isFutureHeight = tipHeight !== null && height !== null && height > tipHeight;
  const derivedLag =
    tipHeight !== null && height !== null && !isFutureHeight
      ? clampBigIntToNumber(tipHeight - height)
      : null;
  // Always trust derived lag from same-network tip over self-reported lag.
  const lagBlocks = derivedLag !== null ? derivedLag : reportedLag;
  const lagContradictsTip =
    derivedLag !== null &&
    reportedLag !== null &&
    reportedLag !== derivedLag;

  const maxLag = options.maxLagBlocks ?? DEFAULT_MAX_LAG_BLOCKS;
  const requireBlockHash = options.requireBlockHash !== false;

  const effectiveChain = source.chain ?? source.checkpoint?.chain ?? null;
  const effectiveNetwork = source.network ?? source.checkpoint?.network ?? null;

  if (options.expectedChain && effectiveChain && effectiveChain.toLowerCase() !== options.expectedChain.toLowerCase()) {
    const detail = `Chain mismatch: expected ${options.expectedChain}, got ${effectiveChain}.`;
    return {
      state: 'degraded',
      tone: 'warn',
      label: 'Degraded',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail,
      impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
      reorgDetected: false,
    };
  }

  if (options.expectedNetwork && effectiveNetwork && effectiveNetwork.toLowerCase() !== options.expectedNetwork.toLowerCase()) {
    const detail = `Network mismatch: expected ${options.expectedNetwork}, got ${effectiveNetwork}.`;
    return {
      state: 'degraded',
      tone: 'warn',
      label: 'Degraded',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail,
      impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
      reorgDetected: false,
    };
  }

  if (status === 'unconfigured') {
    return {
      state: 'unconfigured',
      tone: 'idle',
      label: 'Not configured',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail: source.degradedReason ?? 'Authority is not configured for this environment.',
      impairedCheckpoint: priorImpaired,
      reorgDetected: false,
    };
  }

  if (status === 'unsupported' || status === 'disabled') {
    return {
      state: 'unsupported',
      tone: 'idle',
      label: 'Unsupported',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail: source.degradedReason ?? 'Operation is not offered by this authority.',
      impairedCheckpoint: priorImpaired,
      reorgDetected: false,
    };
  }

  if (status === 'unreachable' || status === 'error' || status === 'unavailable' || status === 'down') {
    const detail = source.degradedReason ?? 'Authority did not answer the latest health probe.';
    return {
      state: 'failed',
      tone: 'bad',
      label: 'Failed read',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail,
      impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
      reorgDetected: false,
    };
  }

  if (status === 'syncing' || status === 'pending' || status === 'catching-up') {
    const detail = lagBlocks !== null && lagBlocks > 0
      ? `Catching up (${lagBlocks} blocks behind).`
      : source.degradedReason ?? 'Authority is syncing.';
    return {
      state: 'catching-up',
      tone: 'warn',
      label: 'Catching up',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail,
      impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
      reorgDetected: false,
    };
  }

  if (status === 'stale' || source.stale === true) {
    const detail = lagBlocks !== null && lagBlocks > 0
      ? `Behind tip by ${lagBlocks} blocks.`
      : source.degradedReason ?? 'Checkpoint is stale.';
    return {
      state: 'behind',
      tone: 'warn',
      label: 'Behind',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail,
      impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
      reorgDetected: false,
    };
  }

  if (status === 'degraded' || status === 'partial') {
    const detail = source.degradedReason ?? 'Authority reported degraded coverage.';
    return {
      state: 'degraded',
      tone: 'warn',
      label: 'Degraded',
      strictlyReady: false,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail,
      impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
      reorgDetected: false,
    };
  }

  if (status === 'ready') {
    if (source.ready === false) {
      const detail = 'Authority reported ready=false.';
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    if (height === null || hasInvalidBlockHash || (requireBlockHash && blockHash === null)) {
      const detail = height === null
        ? 'Missing or invalid durable checkpoint height.'
        : hasInvalidBlockHash
          ? 'Invalid durable checkpoint block hash.'
          : 'Missing durable checkpoint block hash.';
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    if (isFutureHeight) {
      const detail = `Checkpoint height ${heightAtomic} exceeds trusted chain tip ${tipHeight!.toString()}.`;
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks: null,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    if (hasInvalidLagField || reportedLagDisagrees) {
      const detail = 'Contradictory or invalid lag metadata reported by authority.';
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    if (tipHeight !== null && height === tipHeight && tipHash !== null && blockHash !== null && blockHash !== tipHash) {
      const detail = `Checkpoint block hash conflicts with trusted chain tip at height ${heightAtomic}.`;
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: true,
      };
    }

    if (lagContradictsTip) {
      const detail = `Contradictory lag: source reported ${reportedLag} blocks behind, but trusted tip ${tipHeight!.toString()} places height ${heightAtomic} at ${derivedLag} blocks behind.`;
      const behind = derivedLag! > maxLag;
      return {
        state: behind ? 'behind' : 'degraded',
        tone: 'warn',
        label: behind ? 'Behind' : 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks: derivedLag,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    // Validate observation timestamp against shared clock (reject future, invalid, or expired clocks).
    const rawObservedAt = source.checkpoint?.observedAt !== undefined
      ? source.checkpoint.observedAt
      : source.observedAt;
    if (rawObservedAt !== undefined && rawObservedAt !== null) {
      const trimmedObserved = String(rawObservedAt).trim();
      if (trimmedObserved === '') {
        const detail = 'Checkpoint observation timestamp is empty.';
        return {
          state: 'degraded',
          tone: 'warn',
          label: 'Degraded',
          strictlyReady: false,
          heightAtomic,
          blockHash,
          lagBlocks,
          detail,
          impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
          reorgDetected: false,
        };
      }
      if (trimmedObserved === 'now') {
        if (options.requireTimestamp) {
          const detail = 'Checkpoint observation timestamp is not a concrete ISO timestamp.';
          return {
            state: 'degraded',
            tone: 'warn',
            label: 'Degraded',
            strictlyReady: false,
            heightAtomic,
            blockHash,
            lagBlocks,
            detail,
            impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
            reorgDetected: false,
          };
        }
      } else {
        const observedMs = Date.parse(trimmedObserved);
        if (!Number.isFinite(observedMs)) {
          const detail = 'Checkpoint observation timestamp is invalid.';
          return {
            state: 'degraded',
            tone: 'warn',
            label: 'Degraded',
            strictlyReady: false,
            heightAtomic,
            blockHash,
            lagBlocks,
            detail,
            impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
            reorgDetected: false,
          };
        }
        const refNowMs = options.nowMs ?? Date.now();
        const maxSkewMs = options.maxClockSkewMs ?? DEFAULT_MAX_CLOCK_SKEW_MS;
        const maxAge = options.maxCheckpointAgeMs ?? DEFAULT_MAX_CHECKPOINT_AGE_MS;
        if (observedMs - refNowMs > maxSkewMs) {
          const detail = 'Checkpoint observation timestamp is in the future.';
          return {
            state: 'degraded',
            tone: 'warn',
            label: 'Degraded',
            strictlyReady: false,
            heightAtomic,
            blockHash,
            lagBlocks,
            detail,
            impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
            reorgDetected: false,
          };
        }
        if (refNowMs - observedMs > maxAge) {
          const detail = 'Checkpoint observation timestamp exceeded freshness threshold.';
          return {
            state: 'behind',
            tone: 'warn',
            label: 'Behind',
            strictlyReady: false,
            heightAtomic,
            blockHash,
            lagBlocks,
            detail,
            impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
            reorgDetected: false,
          };
        }
      }
    } else if (options.requireTimestamp) {
      const detail = 'Missing checkpoint observation timestamp.';
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    if (lagBlocks !== null && lagBlocks > maxLag) {
      const detail = `Lagging ${lagBlocks} blocks behind tip (threshold ${maxLag}).`;
      return {
        state: 'behind',
        tone: 'warn',
        label: 'Behind',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, priorImpaired, detail),
        reorgDetected: false,
      };
    }

    const hashChangedAtSameOrLowerHeight =
      priorHeight !== null &&
      height <= priorHeight &&
      priorHash !== null &&
      blockHash !== null &&
      blockHash !== priorHash;

    const heightRegressed = priorHeight !== null && height < priorHeight;

    // Hold impaired checkpoint across repeated unchanged polls until either:
    // (a) verified advancement past the impaired height, or
    // (b) a proven corrected branch hash at trusted tip (lag === 0).
    if (priorImpaired) {
      const impHeight = parseHeight(priorImpaired.heightAtomic);
      const impHash = normalizeBlockHash(priorImpaired.blockHash);
      const verifiedAdvancement = impHeight !== null && height > impHeight;
      const hashChangedFromImpaired = impHash !== null && blockHash !== null && blockHash !== impHash;
      const provenCorrectedBranch =
        impHeight !== null &&
        height === impHeight &&
        hashChangedFromImpaired &&
        lagBlocks === 0 &&
        (tipHash === null || blockHash === tipHash);

      if (!verifiedAdvancement && !provenCorrectedBranch) {
        const detail = lagBlocks !== null && lagBlocks > 0
          ? `Checkpoint stayed at ${heightAtomic} (${lagBlocks} blocks behind) without advancing since prior impairment.`
          : `Checkpoint stayed at ${heightAtomic} without verified advancement or corrected tip branch since prior impairment.`;
        return {
          state: 'behind',
          tone: 'warn',
          label: 'Behind',
          strictlyReady: false,
          heightAtomic,
          blockHash,
          lagBlocks,
          detail,
          impairedCheckpoint: priorImpaired,
          reorgDetected: hashChangedAtSameOrLowerHeight || hashChangedFromImpaired,
        };
      }

      return {
        state: 'ready',
        tone: 'ok',
        label: 'Working',
        strictlyReady: true,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail: null,
        impairedCheckpoint: null,
        reorgDetected: provenCorrectedBranch || hashChangedAtSameOrLowerHeight,
      };
    }

    // Reorg or height regression detection when previously healthy.
    if (heightRegressed) {
      const detail = `Checkpoint height regressed from ${priorHeight!.toString()} to ${heightAtomic}.`;
      return {
        state: 'behind',
        tone: 'warn',
        label: 'Behind',
        strictlyReady: false,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail,
        impairedCheckpoint: holdImpairedCheckpoint(priorHeight, blockHash, null, detail),
        reorgDetected: true,
      };
    }

    if (hashChangedAtSameOrLowerHeight) {
      const provenAtTip =
        tipHeight !== null &&
        height === tipHeight &&
        tipHash !== null &&
        blockHash === tipHash;
      if (!provenAtTip) {
        const detail = `Checkpoint block hash changed at height ${heightAtomic} without trusted tip hash confirmation.`;
        return {
          state: 'degraded',
          tone: 'warn',
          label: 'Degraded',
          strictlyReady: false,
          heightAtomic,
          blockHash,
          lagBlocks,
          detail,
          impairedCheckpoint: holdImpairedCheckpoint(height, blockHash, null, detail),
          reorgDetected: true,
        };
      }
      return {
        state: 'ready',
        tone: 'ok',
        label: 'Working',
        strictlyReady: true,
        heightAtomic,
        blockHash,
        lagBlocks,
        detail: null,
        impairedCheckpoint: null,
        reorgDetected: true,
      };
    }

    return {
      state: 'ready',
      tone: 'ok',
      label: 'Working',
      strictlyReady: true,
      heightAtomic,
      blockHash,
      lagBlocks,
      detail: null,
      impairedCheckpoint: null,
      reorgDetected: false,
    };
  }

  return {
    state: 'unknown',
    tone: 'idle',
    label: 'Unknown',
    strictlyReady: false,
    heightAtomic,
    blockHash,
    lagBlocks,
    detail: source.degradedReason ?? null,
    impairedCheckpoint: priorImpaired,
    reorgDetected: false,
  };
}

export function sourceScopeKey(
  chain: string | null | undefined,
  network: string | null | undefined,
): string {
  return `${String(chain ?? 'bitcoin').trim().toLowerCase()}:${String(network ?? 'mainnet').trim().toLowerCase()}`;
}

export function sourceAuthorityKey(
  source: Pick<SourceEntryLike, 'chain' | 'network' | 'authorityId'>,
  fallbackChain?: string | null,
  fallbackNetwork?: string | null,
): string {
  const scope = sourceScopeKey(source.chain ?? fallbackChain, source.network ?? fallbackNetwork);
  const authority = String(source.authorityId ?? 'unknown').trim().toLowerCase();
  return `${scope}:${authority}`;
}

/**
 * Shared stateful source-health ledger holding one clock, trusted same-network tips,
 * and persistent impaired checkpoints across `/system-status`, `/protocols`,
 * `/protocols/:id`, `/portfolio`, and `/receipt`.
 */
export class SourceHealthTracker {
  private readonly tips = new Map<string, TrustedChainTip>();
  private readonly ledger = new Map<string, SourceHealthEvaluation>();

  constructor(private readonly clock: () => number = () => Date.now()) {}

  now(): number {
    return this.clock();
  }

  setTrustedTip(tip: TrustedChainTip): void {
    const height = parseHeight(tip.heightAtomic);
    if (height === null) {
      return;
    }
    const key = sourceScopeKey(tip.chain, tip.network);
    this.tips.set(key, {
      chain: tip.chain.trim().toLowerCase(),
      network: tip.network.trim().toLowerCase(),
      heightAtomic: height.toString(),
      blockHash: normalizeBlockHash(tip.blockHash),
      observedAtMs: tip.observedAtMs ?? this.clock(),
    });
  }

  getTrustedTip(chain?: string | null, network?: string | null): TrustedChainTip | null {
    return this.tips.get(sourceScopeKey(chain, network)) ?? null;
  }

  getLedgerEntry(
    authorityId: string,
    chain?: string | null,
    network?: string | null,
  ): SourceHealthEvaluation | null {
    return this.ledger.get(sourceAuthorityKey({ authorityId, chain, network })) ?? null;
  }

  private resolveOptions(
    source: SourceEntryLike | null | undefined,
    options: ObserveSourceOptions = {},
  ): { key: string | null; evalOptions: EvaluateSourceOptions } {
    if (!source) {
      return {
        key: null,
        evalOptions: {
          ...options,
          nowMs: options.nowMs ?? this.clock(),
        },
      };
    }
    const chain = source.chain ?? source.checkpoint?.chain ?? options.expectedChain ?? 'bitcoin';
    const network = source.network ?? source.checkpoint?.network ?? options.expectedNetwork ?? 'mainnet';
    const key = sourceAuthorityKey(source, chain, network);
    const tip = this.getTrustedTip(chain, network);
    const previous = this.ledger.get(key) ?? null;
    return {
      key,
      evalOptions: {
        ...options,
        chainTipHeightAtomic: options.chainTipHeightAtomic ?? tip?.heightAtomic ?? null,
        chainTipBlockHash: options.chainTipBlockHash ?? tip?.blockHash ?? null,
        nowMs: options.nowMs ?? this.clock(),
        previous,
        impairedCheckpoint: previous?.impairedCheckpoint ?? null,
      },
    };
  }

  /** Evaluates and records the observation into the shared ledger. */
  observe(
    source: SourceEntryLike | null | undefined,
    options: ObserveSourceOptions = {},
  ): SourceHealthEvaluation {
    const { key, evalOptions } = this.resolveOptions(source, options);
    const evaluated = evaluateSourceHealth(source, evalOptions);
    if (key) {
      this.ledger.set(key, evaluated);
    }
    return evaluated;
  }

  /** Evaluates against the current ledger without mutating stored history (safe in templates). */
  peek(
    source: SourceEntryLike | null | undefined,
    options: ObserveSourceOptions = {},
  ): SourceHealthEvaluation {
    const { evalOptions } = this.resolveOptions(source, options);
    return evaluateSourceHealth(source, evalOptions);
  }

  /** Records a batch of authority snapshots in one poll cycle. */
  observeBatch(
    sources: readonly SourceEntryLike[],
    optionsFor?: (source: SourceEntryLike) => ObserveSourceOptions,
  ): Map<string, SourceHealthEvaluation> {
    const results = new Map<string, SourceHealthEvaluation>();
    for (const src of sources) {
      const opts = optionsFor ? optionsFor(src) : {};
      const ev = this.observe(src, opts);
      const key = sourceAuthorityKey(src, opts.expectedChain, opts.expectedNetwork);
      results.set(key, ev);
    }
    return results;
  }

  /**
   * Clears observations and tips for a specific `(chain, network)` scope on switch,
   * or clears the entire tracker on full reload.
   */
  resetScope(chain?: string | null, network?: string | null): void {
    if (!chain && !network) {
      this.tips.clear();
      this.ledger.clear();
      return;
    }
    const targetChain = chain ? chain.trim().toLowerCase() : null;
    const targetNetwork = network ? network.trim().toLowerCase() : null;
    for (const key of Array.from(this.tips.keys())) {
      const [c, n] = key.split(':');
      if ((!targetChain || c === targetChain) && (!targetNetwork || n === targetNetwork)) {
        this.tips.delete(key);
      }
    }
    for (const key of Array.from(this.ledger.keys())) {
      const [c, n] = key.split(':');
      if ((!targetChain || c === targetChain) && (!targetNetwork || n === targetNetwork)) {
        this.ledger.delete(key);
      }
    }
  }
}

export function countStrictlyReadySources(
  sources: readonly SourceEntryLike[],
  optionsFor?: (source: SourceEntryLike) => EvaluateSourceOptions,
): number {
  let count = 0;
  for (const src of sources) {
    if (evaluateSourceHealth(src, optionsFor ? optionsFor(src) : undefined).strictlyReady) {
      count += 1;
    }
  }
  return count;
}
