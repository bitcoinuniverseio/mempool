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

export interface SourceHealthEvaluation {
  readonly state: SourceHealthState;
  readonly tone: SourceHealthTone;
  readonly label: string;
  readonly strictlyReady: boolean;
  readonly heightAtomic: string | null;
  readonly lagBlocks: number | null;
  readonly detail: string | null;
}

export interface EvaluateSourceOptions {
  /** Expected chain when evaluating a protocol-bound source. */
  readonly expectedChain?: string | null;
  /** Expected network when evaluating a network-scoped source. */
  readonly expectedNetwork?: string | null;
  /** Known chain tip height (when available) to compute lag independently. */
  readonly chainTipHeightAtomic?: string | number | null;
  /** Maximum allowed block lag before a source is classified as behind. */
  readonly maxLagBlocks?: number;
  /** Maximum checkpoint age in ms before a source is classified as behind. */
  readonly maxCheckpointAgeMs?: number;
  /** Current timestamp in ms for age checks. */
  readonly nowMs?: number;
  /** Prior observation of the same authority to detect stagnant non-advancing recovery (OVH-05). */
  readonly previous?: SourceEntryLike | null;
}

const DEFAULT_MAX_LAG_BLOCKS = 3;
const DEFAULT_MAX_CHECKPOINT_AGE_MS = 30 * 60 * 1000;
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

function parseLagValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  }
  return null;
}

function computeLag(source: SourceEntryLike, tipHeight: bigint | null): number | null {
  const behind = parseLagValue(source.blocksBehind);
  if (behind !== null) {
    return behind;
  }
  const lag = parseLagValue(source.lagBlocks);
  if (lag !== null) {
    return lag;
  }
  const srcHeight = parseHeight(source.checkpoint?.heightAtomic);
  if (srcHeight !== null && tipHeight !== null && tipHeight >= srcHeight) {
    const diff = tipHeight - srcHeight;
    return diff > BigInt(Number.MAX_SAFE_INTEGER) ? Number.MAX_SAFE_INTEGER : Number(diff);
  }
  return null;
}

function hasValidCheckpoint(checkpoint: SourceCheckpointLike | null | undefined): boolean {
  if (!checkpoint) {
    return false;
  }
  const height = parseHeight(checkpoint.heightAtomic);
  if (height === null) {
    return false;
  }
  // When blockHash is provided, validate hex format. When omitted on legacy rows,
  // height alone is checked, while explicit invalid hashes fail closed.
  if (checkpoint.blockHash !== undefined && checkpoint.blockHash !== null && checkpoint.blockHash !== '') {
    return typeof checkpoint.blockHash === 'string' && BLOCK_HASH_RE.test(checkpoint.blockHash.trim());
  }
  return true;
}

/**
 * Single unified per-source / per-operation health rule shared by
 * `/system-status`, `/protocols`, protocol details, and receipts (OVH-01 & OVH-05).
 *
 * - Never trusts `ready: true` when `status !== 'ready'`, `stale === true`,
 *   checkpoint is missing/invalid, chain/network disagrees, or lag exceeds threshold.
 * - Guards against stagnant flapping recovery (OVH-05): if a previously degraded
 *   or stale authority flips `status: 'ready'` at the exact same stagnant height
 *   while still lagging, it remains classified as `behind` until it advances.
 * - Distinguishes behind, catching up, degraded, failed read, not configured,
 *   unsupported, and unknown cleanly without green-by-omission.
 */
export function evaluateSourceHealth(
  source: SourceEntryLike | null | undefined,
  options: EvaluateSourceOptions = {},
): SourceHealthEvaluation {
  if (!source) {
    return {
      state: 'unknown',
      tone: 'idle',
      label: 'Unknown',
      strictlyReady: false,
      heightAtomic: null,
      lagBlocks: null,
      detail: 'No authority snapshot available.',
    };
  }

  const status = normalizeStatus(source.status);
  const tipHeight = parseHeight(options.chainTipHeightAtomic);
  const height = parseHeight(source.checkpoint?.heightAtomic);
  const heightAtomic = height !== null ? height.toString() : null;
  const lagBlocks = computeLag(source, tipHeight);
  const maxLag = options.maxLagBlocks ?? DEFAULT_MAX_LAG_BLOCKS;

  if (options.expectedChain && source.chain && source.chain.toLowerCase() !== options.expectedChain.toLowerCase()) {
    return {
      state: 'degraded',
      tone: 'warn',
      label: 'Degraded',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: `Chain mismatch: expected ${options.expectedChain}, got ${source.chain}.`,
    };
  }
  if (options.expectedNetwork && source.network && source.network.toLowerCase() !== options.expectedNetwork.toLowerCase()) {
    return {
      state: 'degraded',
      tone: 'warn',
      label: 'Degraded',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: `Network mismatch: expected ${options.expectedNetwork}, got ${source.network}.`,
    };
  }

  if (status === 'unconfigured') {
    return {
      state: 'unconfigured',
      tone: 'idle',
      label: 'Not configured',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: source.degradedReason ?? 'Authority is not configured for this environment.',
    };
  }

  if (status === 'unsupported' || status === 'disabled') {
    return {
      state: 'unsupported',
      tone: 'idle',
      label: 'Unsupported',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: source.degradedReason ?? 'Operation is not offered by this authority.',
    };
  }

  if (status === 'unreachable' || status === 'error' || status === 'unavailable' || status === 'down') {
    return {
      state: 'failed',
      tone: 'bad',
      label: 'Failed read',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: source.degradedReason ?? 'Authority did not answer the latest health probe.',
    };
  }

  if (status === 'syncing' || status === 'pending' || status === 'catching-up') {
    return {
      state: 'catching-up',
      tone: 'warn',
      label: 'Catching up',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: lagBlocks !== null && lagBlocks > 0
        ? `Catching up (${lagBlocks} blocks behind).`
        : source.degradedReason ?? 'Authority is syncing.',
    };
  }

  if (status === 'stale' || source.stale === true) {
    return {
      state: 'behind',
      tone: 'warn',
      label: 'Behind',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: lagBlocks !== null && lagBlocks > 0
        ? `Behind tip by ${lagBlocks} blocks.`
        : source.degradedReason ?? 'Checkpoint is stale.',
    };
  }

  if (status === 'degraded' || status === 'partial') {
    return {
      state: 'degraded',
      tone: 'warn',
      label: 'Degraded',
      strictlyReady: false,
      heightAtomic,
      lagBlocks,
      detail: source.degradedReason ?? 'Authority reported degraded coverage.',
    };
  }

  if (status === 'ready') {
    if (source.ready === false) {
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        lagBlocks,
        detail: 'Authority reported ready=false.',
      };
    }

    if (!hasValidCheckpoint(source.checkpoint)) {
      return {
        state: 'degraded',
        tone: 'warn',
        label: 'Degraded',
        strictlyReady: false,
        heightAtomic,
        lagBlocks,
        detail: 'Missing or invalid durable checkpoint.',
      };
    }

    if (lagBlocks !== null && lagBlocks > maxLag) {
      return {
        state: 'behind',
        tone: 'warn',
        label: 'Behind',
        strictlyReady: false,
        heightAtomic,
        lagBlocks,
        detail: `Lagging ${lagBlocks} blocks behind tip (threshold ${maxLag}).`,
      };
    }

    // OVH-05 stagnant flapping guard: a source that was previously degraded/stale
    // at the exact same height and still has non-zero lag cannot flip green without
    // advancing to a newer block.
    if (options.previous) {
      const prevStatus = normalizeStatus(options.previous.status);
      const prevHeight = parseHeight(options.previous.checkpoint?.heightAtomic);
      const prevWasImpaired =
        prevStatus === 'degraded' ||
        prevStatus === 'stale' ||
        prevStatus === 'unreachable' ||
        options.previous.stale === true ||
        options.previous.ready === false;
      if (
        prevWasImpaired &&
        prevHeight !== null &&
        height !== null &&
        height <= prevHeight &&
        lagBlocks !== null &&
        lagBlocks > 0
      ) {
        return {
          state: 'behind',
          tone: 'warn',
          label: 'Behind',
          strictlyReady: false,
          heightAtomic,
          lagBlocks,
          detail: `Checkpoint stayed at ${heightAtomic} (${lagBlocks} blocks behind) without advancing since prior degraded observation.`,
        };
      }
    }

    // Optional checkpoint age check when caller passes explicit observation clock.
    if (options.nowMs !== undefined && source.checkpoint?.observedAt) {
      const observedMs = Date.parse(source.checkpoint.observedAt);
      const maxAge = options.maxCheckpointAgeMs ?? DEFAULT_MAX_CHECKPOINT_AGE_MS;
      if (Number.isFinite(observedMs) && options.nowMs - observedMs > maxAge) {
        return {
          state: 'behind',
          tone: 'warn',
          label: 'Behind',
          strictlyReady: false,
          heightAtomic,
          lagBlocks,
          detail: 'Checkpoint observation timestamp exceeded freshness threshold.',
        };
      }
    }

    return {
      state: 'ready',
      tone: 'ok',
      label: 'Working',
      strictlyReady: true,
      heightAtomic,
      lagBlocks,
      detail: null,
    };
  }

  return {
    state: 'unknown',
    tone: 'idle',
    label: 'Unknown',
    strictlyReady: false,
    heightAtomic,
    lagBlocks,
    detail: source.degradedReason ?? null,
  };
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
