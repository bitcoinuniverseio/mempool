import {
  ZcashNetworkUpgrade,
  ZcashPrivacySummary,
  ZcashPrivateTrend,
  ZcashValuePool,
} from './zcash-privacy.types';

/**
 * Raised when a read has no source behind it. The routes map the code to a
 * 503, so an absent integration is reported as an absent integration rather
 * than as an answer.
 */
export { ZcashPrivacyEvidenceError } from './zcash-source-error';
import { ZcashPrivacyEvidenceError } from './zcash-source-error';
import { ownedZcashReader, ZcashPublicReader } from './zcash-owned-reader';
import { observeZcashPools } from './zcash-pool-observation';
import { ZcashPoolHistory, ZcashPoolLedger } from './zcash-pool-ledger';
import { ZcashPrivateTrendReader } from './zcash-private-trend';

/** Activation facts from the Zcash protocol specification; a reference, not an observation. */
const NETWORK_UPGRADES: ZcashNetworkUpgrade[] = [
  {
    name: 'Overwinter',
    activationHeight: 347500,
    branchId: '0x5ba81b19',
    activatedAt: '2018-06-26',
    features: ['Replay protection', 'Transaction version 3', 'Configurable expiry'],
  },
  {
    name: 'Sapling',
    activationHeight: 419200,
    branchId: '0x76b809bb',
    activatedAt: '2018-10-28',
    features: ['Faster private payments', 'Groth16 zk-SNARKs', 'Decoupled spend/output keys', 'Hardware wallet support'],
  },
  {
    name: 'Blossom',
    activationHeight: 653600,
    branchId: '0x2bb40e60',
    activatedAt: '2019-12-11',
    features: ['75-second blocks', 'Doubled throughput'],
  },
  {
    name: 'Heartwood',
    activationHeight: 903000,
    branchId: '0xf5b9230b',
    activatedAt: '2020-07-16',
    features: ['Private mining rewards', 'FlyClient block headers'],
  },
  {
    name: 'Canopy',
    activationHeight: 1046400,
    branchId: '0xe9ff75a6',
    activatedAt: '2020-11-18',
    features: ['First halving', 'Development fund establishment', 'Sprout deprecation start'],
  },
  {
    name: 'NU5',
    activationHeight: 1687104,
    branchId: '0xc2d6d0b4',
    activatedAt: '2022-05-31',
    features: ['Orchard private pool', 'Halo 2 trustless zk-SNARKs', 'Unified Addresses'],
  },
  {
    name: 'NU6', activationHeight: 2726400, branchId: '0xc8e71055', activatedAt: '2024-11-23',
    features: ['Development lockbox', 'ZIP 253 consensus upgrade'], source: 'https://zips.z.cash/zip-0253', referenceStatus: 'final',
  },
  {
    name: 'NU6.1', activationHeight: 3146400, branchId: '0x4dec4df0', activatedAt: '2025-11-24',
    features: ['Community and coinholder funding', 'ZIP 255 consensus upgrade'], source: 'https://zips.z.cash/zip-0255', referenceStatus: 'final',
  },
  {
    name: 'NU6.2', activationHeight: 3364600, branchId: '0x5437f330', activatedAt: '2026-06-03',
    features: ['Corrected Orchard proofs', 'Proof length rules'], source: 'https://zips.z.cash/zip-0257', referenceStatus: 'final',
  },
  {
    name: 'NU6.3', activationHeight: 3428143, branchId: '0x37a5165b', activatedAt: '2026-07-28',
    features: ['Ironwood private pool', 'Orchard inbound transfer restrictions'],
    source: 'https://zips.z.cash/zip-0258', referenceStatus: 'draft-specification-settled-upgrade',
  },
  {
    name: 'NU7', activationHeight: 3543405, branchId: '0x77190ad9', activatedAt: '2026-11-06',
    features: ['25-second blocks', 'Network Sustainability Mechanism', 'Version 4 transaction removal'],
    source: 'https://zips.z.cash/zip-0259',
  },
  {
    name: 'NU8', activationHeight: 3685000, branchId: '0x42e13092', activatedAt: '2026-12-17',
    features: ['Quantum-resistant public addresses', 'Sapling closed to new deposits', 'Future Dev and Legal Defense Fund'],
    source: 'https://zips.z.cash/zip-0280',
  },
];

/**
 * Zcash privacy evidence.
 *
 * Observations require the operator-owned node, explicit readiness and a
 * stable, network-specific checkpoint. Exact amounts are node accounting;
 * historical flows and transaction counts remain unavailable until a durable
 * reversible ledger exists. Upgrade entries are independent references.
 */
export class ZcashPrivacyService {
  private ledger: ZcashPoolLedger | undefined;
  private readonly summaries = new Map<string, { at: number; value?: ZcashPrivacySummary; pending?: Promise<ZcashPrivacySummary> }>();
  private readonly trend: ZcashPrivateTrendReader;
  constructor(private readonly reader: ZcashPublicReader = ownedZcashReader) { this.trend = new ZcashPrivateTrendReader(reader); }
  /** @asyncUnsafe Propagates bounded actual source and durable history failures. */
  public async $getHistory(network = 'mainnet'): Promise<ZcashPoolHistory> {
    if (!this.ledger) this.ledger = new ZcashPoolLedger(this.reader, process.env.UNIVERSE_ZCASH_POOL_LEDGER_FILE);
    return this.ledger.advance(network);
  }
  /**
   * One observation answers every visitor for 15 seconds, so a busy page never
   * runs into the two-read limit. The last good answer covers a short node pause.
   */
  /** @asyncUnsafe Propagates typed evidence failures to the mounted route handler. */
  public async $getSummary(network = 'mainnet'): Promise<ZcashPrivacySummary> {
    const kept = this.summaries.get(network);
    if (kept?.pending) return kept.pending;
    if (kept?.value && Date.now() - kept.at < 15000) return kept.value;
    const pending = this.observe(network);
    this.summaries.set(network, {at: kept?.at ?? 0, value: kept?.value, pending});
    try {
      const value = await pending;
      this.summaries.set(network, {at: Date.now(), value});
      return value;
    } catch (error) {
      if (kept?.value) this.summaries.set(network, {at: kept.at, value: kept.value});
      else this.summaries.delete(network);
      if (kept?.value && Date.now() - kept.at < 300000) return kept.value;
      throw error;
    }
  }

  /** A new block can land while the pools are read; one more read settles it. */
  /** @asyncUnsafe Propagates typed evidence failures to $getSummary. */
  private async observe(network: string): Promise<ZcashPrivacySummary> {
    let observation;
    try { observation = await observeZcashPools(this.reader, network); }
    catch (error) {
      if (!(error instanceof ZcashPrivacyEvidenceError) || error.code !== 'source-changed') throw error;
      observation = await observeZcashPools(this.reader, network);
    }
    return {...observation, upgrades: await this.$getUpgrades(network)};
  }

  /** @asyncUnsafe Propagates typed evidence failures to the mounted route handler. */
  public async $getTrend(network = 'mainnet'): Promise<ZcashPrivateTrend> {
    return this.trend.read(network);
  }

  /** @asyncUnsafe Propagates typed evidence failures to the mounted route handler. */
  public async $getPools(network = 'mainnet'): Promise<ZcashValuePool[]> {
    return (await observeZcashPools(this.reader, network)).pools.slice();
  }

  /** @asyncSafe */
  public async $getUpgrades(network = 'mainnet'): Promise<ZcashNetworkUpgrade[]> {
    if (!['mainnet', 'testnet'].includes(network)) throw new ZcashPrivacyEvidenceError('invalid-network', 'Choose mainnet or testnet.', 400);
    const heights = [207500, 280000, 584000, 903800, 1028500, 1842420, 2976000, 3536500, 4052000, 4134000, 4465026, 4726000];
    return NETWORK_UPGRADES.map((upgrade, index) => ({...upgrade, network, observation: false,
      activationHeight: network === 'testnet' ? heights[index] : upgrade.activationHeight,
      activatedAt: network === 'testnet' ? '' : upgrade.activatedAt}));
  }
}

export const zcashPrivacyService = new ZcashPrivacyService();
