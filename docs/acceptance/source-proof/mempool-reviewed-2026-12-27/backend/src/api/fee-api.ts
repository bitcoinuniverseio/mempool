import { MempoolBlock } from '../mempool.interfaces';
import { IBitcoinApi } from './bitcoin/bitcoin-api.interface';
import config from '../config';
import mempool from './mempool';
import projectedBlocks from './mempool-blocks';
import blocks from './blocks';
import backendInfo from './backend-info';
import { bitcoinObservationMatches } from './bitcoin/bitcoin-source-observation';

const isLiquid = config.MEMPOOL.NETWORK === 'liquid' || config.MEMPOOL.NETWORK === 'liquidtestnet';

export interface RecommendedFees {
  fastestFee: number,
  halfHourFee: number,
  hourFee: number,
  economyFee: number,
  minimumFee: number,
}

export interface FeeEstimate {
  schemaVersion: 'universe-fee-estimate-v1';
  chain: 'bitcoin';
  network: string;
  status: 'ready' | 'syncing' | 'stale' | 'unavailable';
  /** When the node was asked for the mempool these values come from. Freshness counts from here. */
  observedAt: string | null;
  /** When that poll had read and projected it, and how long that took. Neither makes it fresher. */
  completedAt: string | null;
  pollDurationMs: number | null;
  tip: { height: number; hash: string } | null;
  values: RecommendedFees | null;
  reason: string | null;
  /** The newest estimate that is no longer current. Present only while `values` is null. */
  lastKnown: LastKnownFees | null;
}

export interface LastKnownFees {
  observedAt: string;
  completedAt: string;
  tip: { height: number; hash: string };
  values: RecommendedFees;
}

/** When a poll asked the node for its mempool, and when it had finished with the answer. */
export interface PollTiming {
  snapshotAt: number;
  completedAt: number;
}

export const FEE_ESTIMATE_MAX_AGE_MS = 120_000;
/** Beyond this the mempool has turned over several times and an old estimate misleads. */
export const LAST_KNOWN_FEES_MAX_AGE_MS = 3_600_000;

class FeeApi {
  private observation: FeeEstimate | null = null;
  private roundedObservation: RecommendedFees | null = null;
  private lastPoll: PollTiming | null = null;
  private lastKnown: (LastKnownFees & { network: string }) | null = null;

  /**
   * Called by the shared producer after a poll, never by a reader. `poll` is
   * null when a block changed the projection and the mempool was not read again.
   */
  public observe(complete: boolean = true, tip = blocks.getBlocks().slice(-1)[0],
    poll: PollTiming | null = { snapshotAt: Date.now(), completedAt: Date.now() }): FeeEstimate {
    if (!mempool.isInSync()) {
      this.invalidate('syncing', 'mempool-syncing');
      return this.getFeeEstimate();
    }
    if (!complete) {
      // A partial poll renews nothing, and does not undo a complete one that is still current.
      const estimate = this.getFeeEstimate();
      if (estimate.status === 'ready') return estimate;
      this.invalidate('syncing', 'mempool-syncing');
      return this.getFeeEstimate();
    }
    if (!tip || !Number.isSafeInteger(tip.height) || tip.height < 0 || !/^[a-f0-9]{64}$/i.test(tip.id)) {
      this.invalidate('unavailable', 'checkpoint-unavailable');
      return this.getFeeEstimate();
    }
    if (!bitcoinObservationMatches(backendInfo.getBackendInfo().chainSync, config.MEMPOOL.NETWORK,
      { height: tip.height, hash: tip.id }, FEE_ESTIMATE_MAX_AGE_MS)) {
      this.awaitTip();
      return this.getFeeEstimate();
    }
    const values = this.getPreciseRecommendedFee();
    const rounded = this.getRecommendedFee();
    if (![...Object.values(values), ...Object.values(rounded)].every(v => Number.isFinite(v) && v >= 0)) {
      this.invalidate('unavailable', 'invalid-fee-calculation');
      return this.getFeeEstimate();
    }
    // A block changes the projection, but its mempool input keeps the date of
    // the poll that read it. Consumers must not extend that input's age.
    const timing = poll ?? this.lastPoll!;
    this.roundedObservation = rounded;
    this.lastPoll = timing;
    const known = { observedAt: new Date(timing.snapshotAt).toISOString(), completedAt: new Date(timing.completedAt).toISOString(),
      tip: { height: tip.height, hash: tip.id }, values };
    this.lastKnown = { ...known, network: config.MEMPOOL.NETWORK };
    this.observation = { schemaVersion: 'universe-fee-estimate-v1', chain: 'bitcoin', network: config.MEMPOOL.NETWORK,
      status: 'ready', ...known, pollDurationMs: timing.completedAt - timing.snapshotAt, reason: null, lastKnown: null };
    // A poll slower than the freshness limit ends with values that are already
    // too old to be current. This read turns them into the last known estimate.
    return this.getFeeEstimate();
  }

  private invalidate(status: FeeEstimate['status'], reason: string): void {
    const prior = this.observation?.network === config.MEMPOOL.NETWORK ? this.observation : null;
    this.roundedObservation = null;
    this.lastPoll = null;
    this.observation = { schemaVersion: 'universe-fee-estimate-v1', chain: 'bitcoin', network: config.MEMPOOL.NETWORK,
      status, observedAt: prior?.observedAt ?? null, completedAt: prior?.completedAt ?? null, pollDurationMs: prior?.pollDurationMs ?? null,
      tip: prior?.tip ?? null, values: null, reason, lastKnown: null };
  }

  /**
   * The node is at another tip than these values, usually because it has a block
   * this backend is still processing. The last poll stays as valid as it was, so
   * that block can bring the fees back without waiting for the next poll.
   */
  private awaitTip(): void {
    const poll = this.lastPoll;
    this.invalidate('syncing', 'node-checkpoint-unverified');
    this.lastPoll = poll;
  }

  /** False for a snapshot past the limit, and for one dated in the future. */
  private isCurrent(snapshotAt: number): boolean {
    const age = Date.now() - snapshotAt;
    return age >= 0 && age < FEE_ESTIMATE_MAX_AGE_MS;
  }

  private getLastKnown(): LastKnownFees | null {
    if (!this.lastKnown || this.lastKnown.network !== config.MEMPOOL.NETWORK) return null;
    const { observedAt, completedAt, tip, values } = this.lastKnown;
    const age = Date.now() - Date.parse(observedAt);
    return age >= 0 && age < LAST_KNOWN_FEES_MAX_AGE_MS ? { observedAt, completedAt, tip: { ...tip }, values: { ...values } } : null;
  }

  public getFeeEstimate(): FeeEstimate {
    if (!mempool.isInSync()) this.invalidate('syncing', 'mempool-syncing');
    else if (!this.observation || this.observation.network !== config.MEMPOOL.NETWORK) this.invalidate('unavailable', 'observation-unavailable');
    else if (this.observation.status === 'ready' && (this.lastPoll === null || !this.isCurrent(this.lastPoll.snapshotAt))) {
      this.invalidate('stale', 'observation-expired');
    }
    else if (this.observation.status === 'ready' && !bitcoinObservationMatches(
      backendInfo.getBackendInfo().chainSync, config.MEMPOOL.NETWORK, this.observation.tip, FEE_ESTIMATE_MAX_AGE_MS)) {
      this.awaitTip();
    }
    const estimate = this.observation!;
    return { ...estimate, tip: estimate.tip ? { ...estimate.tip } : null, values: estimate.values ? { ...estimate.values } : null,
      lastKnown: estimate.values ? null : this.getLastKnown() };
  }

  public getObservedRecommendedFee(precise: boolean): RecommendedFees | null {
    const estimate = this.getFeeEstimate();
    return estimate.status === 'ready' ? (precise ? estimate.values : { ...this.roundedObservation! }) : null;
  }

  /** A block alone cannot renew fees if the shared mempool poll has stalled. */
  public observeBlock(tip: Parameters<FeeApi['observe']>[1]): FeeEstimate {
    if (this.lastPoll === null || !this.isCurrent(this.lastPoll.snapshotAt)) {
      this.invalidate('stale', 'mempool-observation-expired');
      return this.getFeeEstimate();
    }
    return this.observe(true, tip, null);
  }
  constructor() { }

  minimumIncrement = isLiquid ? 0.1 : 1;
  minFastestFee = isLiquid ? 0.1 : 1;
  minHalfHourFee = isLiquid ? 0.1 : 0.5;
  priorityFactor = isLiquid ? 0 : 0.5;

  public getRecommendedFee(): RecommendedFees {
    const pBlocks = projectedBlocks.getMempoolBlocks();
    const mPool = mempool.getMempoolInfo();

    return this.calculateRecommendedFee(pBlocks, mPool);
  }

  public getPreciseRecommendedFee(): RecommendedFees {
    const pBlocks = projectedBlocks.getMempoolBlocks();
    const mPool = mempool.getMempoolInfo();

    // minimum non-zero minrelaytxfee / incrementalrelayfee is 1 sat/kvB = 0.001 sat/vB
    const recommendations = this.calculateRecommendedFee(pBlocks, mPool, 0.001);
    // enforce floor & offset for highest priority recommendations while <100% hashrate accepts sub-sat fees
    recommendations.fastestFee = Math.max(recommendations.fastestFee + this.priorityFactor, this.minFastestFee);
    recommendations.halfHourFee = Math.max(recommendations.halfHourFee + (this.priorityFactor / 2), this.minHalfHourFee);
    return {
      'fastestFee': Math.round(recommendations.fastestFee * 1000) / 1000,
      'halfHourFee': Math.round(recommendations.halfHourFee * 1000) / 1000,
      'hourFee': Math.round(recommendations.hourFee * 1000) / 1000,
      'economyFee': Math.round(recommendations.economyFee * 1000) / 1000,
      'minimumFee': Math.round(recommendations.minimumFee * 1000) / 1000,
    };
  }

  public calculateRecommendedFee(pBlocks: MempoolBlock[], mPool: IBitcoinApi.MempoolInfo, minIncrement: number = this.minimumIncrement): RecommendedFees {
    const purgeRate = this.roundUpToNearest(mPool.mempoolminfee * 100000, minIncrement);
    const minimumFee = Math.max(purgeRate, minIncrement);

    if (!pBlocks.length) {
      return {
        'fastestFee': minimumFee,
        'halfHourFee': minimumFee,
        'hourFee': minimumFee,
        'economyFee': minimumFee,
        'minimumFee': minimumFee,
      };
    }

    const firstMedianFee = this.optimizeMedianFee(pBlocks[0], pBlocks[1], undefined, minimumFee, minIncrement);
    const secondMedianFee = pBlocks[1] ? this.optimizeMedianFee(pBlocks[1], pBlocks[2], firstMedianFee, minimumFee, minIncrement) : minimumFee;
    const thirdMedianFee = pBlocks[2] ? this.optimizeMedianFee(pBlocks[2], pBlocks[3], secondMedianFee, minimumFee, minIncrement) : minimumFee;

    // explicitly enforce a minimum of ceil(mempoolminfee) on all recommendations.
    // simply rounding up recommended rates is insufficient, as the purging rate
    // can exceed the median rate of projected blocks in some extreme scenarios
    // (see https://bitcoin.stackexchange.com/a/120024)
    let fastestFee = Math.max(minimumFee, firstMedianFee);
    let halfHourFee = Math.max(minimumFee, secondMedianFee);
    let hourFee = Math.max(minimumFee, thirdMedianFee);
    const economyFee = Math.max(minimumFee, Math.min(2 * minimumFee, thirdMedianFee));

    // ensure recommendations always increase w/ priority
    fastestFee = Math.max(fastestFee, halfHourFee, hourFee, economyFee);
    halfHourFee = Math.max(halfHourFee, hourFee, economyFee);
    hourFee = Math.max(hourFee, economyFee);

    return {
      'fastestFee': this.roundToNearest(fastestFee, minIncrement),
      'halfHourFee': this.roundToNearest(halfHourFee, minIncrement),
      'hourFee': this.roundToNearest(hourFee, minIncrement),
      'economyFee': this.roundToNearest(economyFee, minIncrement),
      'minimumFee': this.roundToNearest(minimumFee, minIncrement),
    };
  }

  private optimizeMedianFee(pBlock: MempoolBlock, nextBlock: MempoolBlock | undefined, previousFee: number | undefined, minFee: number, minIncrement: number = this.minimumIncrement): number {
    const useFee = previousFee ? (pBlock.medianFee + previousFee) / 2 : pBlock.medianFee;
    if (pBlock.blockVSize <= 500000 || pBlock.medianFee < minFee) {
      return minFee;
    }
    if (pBlock.blockVSize <= 950000 && !nextBlock) {
      const multiplier = (pBlock.blockVSize - 500000) / 500000;
      return Math.max(this.roundToNearest(useFee * multiplier, minIncrement), minFee);
    }
    return Math.max(this.roundUpToNearest(useFee, minIncrement), minFee);
  }

  private roundUpToNearest(value: number, nearest: number): number {
    if (nearest !== 0) {
      return Math.ceil(value / nearest) * nearest;
    }
    return value;
  }

  private roundToNearest(value: number, nearest: number): number {
    if (nearest !== 0) {
      return Math.round(value / nearest) * nearest;
    }
    return value;
  }
}

export default new FeeApi();
