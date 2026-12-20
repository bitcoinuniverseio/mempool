// Type definitions mirroring the Universe protocol overlay API.
// All numeric amounts are transported as strings.

export interface ProtocolCoverage {
  state?: string;
  fromHeight?: string;
  toHeight?: string;
  note?: string;
  [key: string]: unknown;
}

/**
 * Registry rows describe protocols and their read operations. Asset-level
 * protocol/subprotocol classification and per-protocol coverage for one
 * transaction, block or address come from universe-asset-inventory-v1
 * (asset-inventory/asset-inventory.types.ts), whose groups, classifications
 * and coverage roster are taken from the producer, never guessed from names.
 */
export interface ExplorerProtocolDefinition {
  schemaVersion: string;
  id: string;
  aliases: string[];
  displayName: string;
  shortName: string;
  family: string;
  chain: string;
  networks: string[];
  icon: string;
  visualToken: string;
  implementedReadOperations: string[];
  authorizedReadOperations: string[];
  readOperationDescriptors?: ExplorerReadOperation[];
  releaseStatus: string;
  indexerAuthority?: string;
  coverage: ProtocolCoverage | string | null;
  functionalAcceptance?: ProtocolFunctionalAcceptance;
}

/**
 * What a run concluded about one operation. NOT TESTED is the default and the
 * only value a descriptor carries without a qualified evidence record behind
 * it, so it is never a synonym for working.
 */
export type ExplorerAcceptance =
  | 'PASS'
  | 'FAIL'
  | 'BLOCKED'
  | 'NOT TESTED'
  | 'NOT APPLICABLE';

/** Source-declared handler support, independent of configured authority or E2E acceptance. */
export interface ExplorerReadOperation {
  id: string;
  method: 'GET' | 'POST';
  route: string;
  authorityPath: string | null;
  evidence: 'source-contract';
  acceptance: ExplorerAcceptance;
  requiredVariants?: string[];
  variants?: string[];
  evidencePolicy?: { version: 2; checkpoint: 'required' | 'not-required' };
}

/**
 * How many declared operations have been accepted. The denominator counts what
 * the manifest declares, not what the evidence ledger happens to hold, so a
 * reader is never shown a share of an unknown total.
 */
export interface ExplorerAcceptanceSummary {
  declared: number;
  passed: number;
  failed: number;
  blocked: number;
  notApplicable: number;
  notTested: number;
  /** Records that were present but could not be qualified as evidence. */
  rejected: number;
}

/** Immutable artifact qualification bindings, independent of row claims. */
export interface FunctionalAcceptanceBindingV1 {
  schemaVersion: 'universe-functional-acceptance-binding-v1';
  state: 'qualified';
  chain: string;
  deploymentNetwork: string;
  acceptanceNetwork: string;
  validatorSha256: string;
  projectionSha256: string;
  sealedManifestSha256: string;
  applicationRosterSha256: string;
  applicationAcceptanceSha256: string;
  applicationEvidenceClosureSha256: string;
  requiredCoverageCount: number;
  requiredCoverageIdsSha256: string;
  requiredCoverageSnapshotSha256: string;
  sourceSha: string;
  artifactCommit: string;
  registryVersion: string;
  dependencyRevision: string;
  configurationDigest: string;
  specificationRevisions: string[];
  applicationOperationDenominator: number;
  applicationOperationIdsSha256: string;
  evidenceEnvelopeSha256: string;
}

export interface ProtocolFunctionalAcceptanceV1 {
  schemaVersion: 'universe-protocol-functional-acceptance-v1';
  protocol: string;
  chain: string;
  acceptanceNetwork: string;
  deploymentNetwork: string;
  registryVersion: string;
  sourceSha: string;
  artifactCommit: string;
  dependencyRevision: string;
  configurationDigest: string;
  specificationRevisions: string[];
  configurationProof: { network: string; configurationDigest: string; sourceRevision: string; assertions: unknown[]; evidence: { path: string; sha256: string }[] } | null;
  declared: number;
  applicable: number;
  passed: number;
  failed: number;
  blocked: number;
  notTested: number;
  notApplicable: number;
  rows: { operation: string; variant: string; role: string; result: ExplorerAcceptance; evidencePolicyVersion?: 1 | 2; ranAt: string; specificationRevision: string; checkpoint: { height?: number; heightAtomic?: string; blockHash: string } | null; evidence: { path: string; sha256: string }[] }[];
  evidenceEnvelopeSha256: string;
  applicationQualification: { operationDenominator: number; operationIdsSha256: string; rosterSha256: string; acceptanceSha256: string; evidenceClosureSha256: string; requiredCoverageCount: number; requiredCoverageIdsSha256: string; requiredCoverageSnapshotSha256: string };
}

export interface FunctionalAcceptanceContext {
  id: string;
  chain: string;
  acceptanceNetwork: string;
  deploymentNetwork: string;
  acceptanceProfileDigest: string;
  deploymentConfigurationDigest: string;
  justification?: string;
  profileProof: { path: string; sha256: string };
  configurationProof: { chain: string; network: string; configurationDigest: string; sourceRevision: string; acceptanceProfileDigest: string; assertions: unknown[]; evidence: { path: string; sha256: string }[] };
}

export interface FunctionalOperationContext {
  protocol: string;
  operation: string;
  variant: string;
  contextId: string;
}

export interface FunctionalAcceptanceBindingV2 extends Omit<FunctionalAcceptanceBindingV1, 'schemaVersion' | 'acceptanceNetwork'> {
  schemaVersion: 'universe-functional-acceptance-binding-v2';
  contexts: FunctionalAcceptanceContext[];
  operationContexts: FunctionalOperationContext[];
  applicationContexts: { operationId: string; contextIds: string[] }[];
  acceptanceContextsSha256: string;
  contextBindingProof: { path: string; sha256: string };
}

export interface ProtocolFunctionalAcceptanceV2 extends Omit<ProtocolFunctionalAcceptanceV1, 'schemaVersion' | 'acceptanceNetwork' | 'configurationProof' | 'rows'> {
  schemaVersion: 'universe-protocol-functional-acceptance-v2';
  declaredOperations: number;
  declaredOperationVariants: number;
  evidenceCells: number;
  contexts: FunctionalAcceptanceContext[];
  acceptanceContextsSha256: string;
  rows: (ProtocolFunctionalAcceptanceV1['rows'][number] & { contextId: string })[];
}

export type FunctionalAcceptanceBinding = FunctionalAcceptanceBindingV1 | FunctionalAcceptanceBindingV2;
export type ProtocolFunctionalAcceptance = ProtocolFunctionalAcceptanceV1 | ProtocolFunctionalAcceptanceV2;

export interface ProtocolsResponse {
  sourceSha?: string;
  functionalAcceptanceBinding?: FunctionalAcceptanceBinding;
  registryVersion: string;
  primaryStrip: string[];
  protocols: ExplorerProtocolDefinition[];
  /** Absent while a deployment predates the acceptance summary. */
  acceptance?: ExplorerAcceptanceSummary;
}

export type SourceStatus =
  'ready' | 'stale' | 'unreachable' | 'unconfigured' | 'degraded';

export interface SourceCheckpoint {
  chain?: string;
  network?: string;
  heightAtomic: string;
  blockHash: string;
  observedAt: string;
}

export interface SourceEntry {
  authorityId: string;
  chain?: string;
  network?: string;
  protocols: string[];
  ready: boolean;
  status: SourceStatus | string;
  checkpoint: SourceCheckpoint | null;
  checkedAt: string;
  /** Blocks behind the chain reference, as a decimal string. */
  lagBlocks?: string | null;
  /** When this authority last answered ready with a usable checkpoint. */
  lastSuccessAt?: string | null;
  /** Consecutive failed checks, so a flapping authority is visible as one. */
  consecutiveFailures?: number;
}

export interface SourcesResponse {
  generatedAt: string;
  sources: SourceEntry[];
}

export interface SourceCounts {
  configured: number;
  ready: number;
  /** Reachable and answering, but too far behind to describe the present. */
  stale: number;
  degraded: number;
  unreachable: number;
}

export interface StatusResponse {
  registryVersion: string;
  protocolCount: number;
  sources: SourceCounts;
  generatedAt: string;
}

/** Release identity reported by the explorer backend. */
export interface BackendInfo {
  hostname?: string;
  version: string;
  gitCommit: string;
  backend?: string;
  coreVersion?: string;
}

// --- Transaction asset flow ---

export interface ExplorerAssetRef {
  protocolId: string;
  assetId: string;
  displayName?: string;
  ticker?: string;
  /** The inscription or content the asset is carried by, when it has one. */
  contentId?: string;
  assetKind: string;
  /**
   * The ruleset this asset's ledger is read under, for the protocols that
   * define more than one reading of one ledger.
   *
   * Part of the identity, not decoration: two rulesets over one ledger are two
   * assets, and a consumer that keys without it sums quantities no authority
   * would agree belong together. Absent for protocols that define a single
   * reading, which is what the producer sends.
   */
  ruleset?: string;
  /**
   * The divisibility the authority stated, when it stated one.
   *
   * Absent means unknown, which a consumer renders as smallest units. Treating
   * absence as zero understates a quantity by up to thirty eight orders of
   * magnitude, so it is never defaulted here.
   */
  decimals?: number;
}

export interface ExplorerEvidenceCheckpoint {
  chain?: string;
  network?: string;
  heightAtomic: string;
  blockHash: string;
  reorgEpoch?: string;
  observedAt?: string;
}

export interface ExplorerPositionEvidence {
  authorityId: string;
  protocolId?: string;
  coverage: string;
  negativeCompleteness?: boolean;
  checkpoint?: ExplorerEvidenceCheckpoint;
  [key: string]: unknown;
}

export type ExplorerSatRarity =
  'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

/** One satoshi whose Rodarmor rarity is above common. */
export interface ExplorerNotableSat {
  satAtomic: string;
  rarity: ExplorerSatRarity;
  heightAtomic: string;
}

export interface ExplorerOutpointPosition {
  outpoint: string;
  vout: number;
  valueSatsAtomic: string;
  asset: ExplorerAssetRef;
  quantityAtomic?: string;
  satRanges?: unknown[];
  notableSats?: ExplorerNotableSat[];
  notableSatsTruncated?: boolean;
  ownerAddress?: string;
  state: string;
  evidence: ExplorerPositionEvidence;
}

export interface ExplorerAssetAction {
  eventId: string;
  protocolId: string;
  actionType: string;
  asset?: ExplorerAssetRef;
  quantityAtomic?: string;
  inputOutpoints?: string[];
  outputOutpoints?: string[];
  evidence: ExplorerPositionEvidence;
}

export type ExplorerTransactionFlowStatus =
  'mempool-candidate' | 'confirmed' | 'replaced' | 'orphaned' | 'enrichment-pending';

export interface ExplorerTransactionAssetFlow {
  schemaVersion: string;
  chain: string;
  network: string;
  txid: string;
  status: ExplorerTransactionFlowStatus;
  checkpoint?: ExplorerEvidenceCheckpoint;
  coinbase?: boolean;
  inputs: ExplorerOutpointPosition[];
  outputs: ExplorerOutpointPosition[];
  actions: ExplorerAssetAction[];
  sourceEvidence: ExplorerPositionEvidence[];
  /** True when every outpoint the authority covers was resolved. */
  complete: boolean;
  /** Outpoints the authority was asked about and could not answer. */
  unknownAttachmentCount: number;
  /**
   * Outpoints the authority answered for but keeps no inventory on. Already
   * spent outputs land here, so this is a coverage boundary, not a failure.
   */
  outOfCoverageCount: number;
}

// error-shaped body the overlay can return instead of a flow
export interface UniverseApiError {
  error: string;
  [key: string]: unknown;
}

// --- Outpoint enrichment ---

export type OutpointEnrichmentStatus =
  'ok' | 'unconfigured' | 'unavailable' | 'stale' | 'malformed' | 'not-indexed';

export interface OutpointEnrichment {
  outpoint: string;
  status: OutpointEnrichmentStatus;
  positions: ExplorerOutpointPosition[];
  coveredProtocolIds: string[];
  unknownAttachments: boolean;
  checkpoint: ExplorerEvidenceCheckpoint | null;
}

export interface OutpointBatchResponse {
  results: OutpointEnrichment[];
}

// --- Transaction flow batch ---

export type TransactionBatchStatus =
  'ok' | 'invalid' | 'not-found' | 'unconfigured' | 'unavailable';

export interface TransactionBatchItem {
  txid: string;
  status: TransactionBatchStatus;
  flow: ExplorerTransactionAssetFlow | null;
}

export interface TransactionBatchResponse {
  results: TransactionBatchItem[];
}

// --- Asset lookups ---

export type AssetLookupStatus =
  'ok' | 'not-found' | 'unconfigured' | 'unavailable' | 'malformed';

export interface AssetLookupResult<T> {
  schemaVersion: string;
  status: AssetLookupStatus;
  authorityId: string;
  checkpoint: ExplorerEvidenceCheckpoint | null;
  value: T | null;
}

export interface OrdInscriptionView {
  id: string;
  numberAtomic: string;
  address: string | null;
  contentType: string | null;
  contentLengthAtomic: string | null;
  heightAtomic: string | null;
  feeAtomic: string | null;
  valueAtomic: string | null;
  satAtomic: string | null;
  satpoint: string | null;
  timestampAtomic: string | null;
  charms: string[];
  parents: string[];
  childCountAtomic: string | null;
  rune: string | null;
  metaprotocol: string | null;
}

export interface OrdRuneTermsView {
  amountAtomic: string | null;
  capAtomic: string | null;
  heightStartAtomic: string | null;
  heightEndAtomic: string | null;
  offsetStartAtomic: string | null;
  offsetEndAtomic: string | null;
}

export interface OrdRuneView {
  id: string;
  spacedRune: string;
  rune: string;
  symbol: string | null;
  divisibilityAtomic: string;
  blockAtomic: string | null;
  numberAtomic: string | null;
  mintsAtomic: string;
  burnedAtomic: string;
  premineAtomic: string;
  etchingTxid: string | null;
  timestampAtomic: string | null;
  turbo: boolean;
  mintable: boolean;
  terms: OrdRuneTermsView | null;
  parentInscriptionId: string | null;
}

export interface OrdSatView {
  numberAtomic: string;
  rarity: string;
  name: string | null;
  decimal: string | null;
  degree: string | null;
  percentile: string | null;
  blockAtomic: string | null;
  cycleAtomic: string | null;
  epochAtomic: string | null;
  periodAtomic: string | null;
  offsetAtomic: string | null;
  timestampAtomic: string | null;
  satpoint: string | null;
  address: string | null;
  inscriptions: string[];
}

// --- Multi-chain explorer ---

export const UNIVERSE_EXPLORER_HEALTH_SCHEMA_VERSION =
  'universe-explorer-health-v2' as const;

export type ExplorerChain = 'bitcoin' | 'dogecoin' | 'zcash';
export type ExplorerNetwork = 'mainnet' | 'testnet' | 'testnet4' | 'signet' | 'regtest';

export type ProtocolQualificationState =
  | 'qualified'
  | 'unknown'
  | 'unqualified';

export interface HealthObservation {
  authorityId?: string | null;
  chain?: ExplorerChain;
  network?: ExplorerNetwork;
  ageSeconds?: number | null;
  stale?: boolean;
  lastFailureKind?: string | null;
}

export interface HealthCheckpointView extends Omit<SourceCheckpoint, 'blockHash'> {
  blockHash: string | null;
  authorityId?: string | null;
  chain?: ExplorerChain;
  network?: ExplorerNetwork;
}

export interface NodeHealthView extends HealthObservation {
  checkpoint?: HealthCheckpointView | null;
  reachability: 'reachable' | 'unreachable' | 'unknown';
  synced: boolean | null;
  state: 'synced' | 'syncing' | 'behind' | 'unavailable' | 'unknown';
  heightAtomic: string | null;
  blockHash: string | null;
  initialBlockDownload: boolean | null;
  blocksBehindNetworkAtomic: string | null;
  observedAt: string | null;
  latencyMs?: number | null;
  degradedReasons: string[];
}

export interface ConfirmedHealthView extends HealthObservation {
  checkpoint?: HealthCheckpointView | null;
  availability: 'ready' | 'degraded' | 'unavailable' | 'unknown';
  coverage: 'complete' | 'partial' | 'unavailable' | 'unknown';
  heightAtomic: string | null;
  blockHash: string | null;
  lagBlocksAtomic: string | null;
  observedAt: string | null;
  reads: {
    block: boolean;
    transaction: boolean;
    outpoint: boolean;
  };
  degradedReasons: string[];
}

export interface AddressHealthView extends HealthObservation {
  availability: 'ready' | 'degraded' | 'unavailable' | 'unknown';
  coverage: 'complete' | 'partial' | 'unavailable' | 'unknown';
  observedAt: string | null;
  degradedReasons: string[];
}

export interface MempoolHealthView extends HealthObservation {
  supported: boolean;
  state: 'ready' | 'degraded' | 'unavailable' | 'unknown';
  completeness: 'complete' | 'partial' | 'unavailable' | 'unknown';
  snapshotId: string | null;
  sequenceAtomic: string | null;
  observedAt: string | null;
  ageSeconds: number | null;
  degradedReasons: string[];
}

export interface ProtocolHealthView extends HealthObservation {
  protocolId: string;
  availability: 'ready' | 'degraded' | 'unavailable' | 'unknown';
  coverage: 'complete' | 'partial' | 'unavailable' | 'unknown';
  qualification: ProtocolQualificationState;
  checkpoint: HealthCheckpointView | null;
  lagBlocksAtomic: string | null;
  observedAt: string | null;
  degradedReasons: string[];
}

export interface HealthSummaryView {
  baseChainSynced: boolean | null;
  servicesReady: boolean;
  allOfferedReady: boolean;
  degradedReasons: string[];
}

export interface UniverseExplorerHealthV2 {
  schemaVersion: typeof UNIVERSE_EXPLORER_HEALTH_SCHEMA_VERSION;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  node: NodeHealthView;
  confirmed: ConfirmedHealthView;
  address: AddressHealthView;
  mempool: MempoolHealthView;
  protocols: ProtocolHealthView[];
  summary: HealthSummaryView;
  observedAt: string;
}

export interface ChainCapabilityProtocol {
  protocolId: string;
  state: 'ready' | 'degraded' | 'unavailable';
  coverage: 'complete' | 'partial' | 'unavailable';
  updatedAt: string | null;
  lagBlocksAtomic: string | null;
  degradedReasons: string[];
}

export interface ChainCapabilityEnvelope {
  schemaVersion: string;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  asset: {
    symbol: string;
    name: string;
    precision: number;
    atomicUnit: string;
  };
  ready: boolean;
  tip: SourceCheckpoint | null;
  sync: {
    state: 'ready' | 'degraded' | 'unavailable';
    initialBlockDownload: boolean | null;
    progressDecimal: string | null;
    updatedAt: string | null;
  };
  mempool: {
    supported: boolean;
    state: 'ready' | 'degraded' | 'unavailable';
    completeness: 'complete' | 'partial' | 'unavailable';
    snapshotId: string | null;
    sequenceAtomic: string | null;
    observedAt: string | null;
  };
  reads: {
    transaction: boolean;
    block: boolean;
    address: boolean;
    outpoint: boolean;
    feeEstimates: boolean;
    projectedBlocks: boolean;
    /**
     * A weaker claim than projected blocks: the pending set grouped under
     * the chain's own fee policy, never a forecast of the next block.
     */
    candidateBuckets?: boolean;
  };
  protocols: ChainCapabilityProtocol[];
  coverage: {
    confirmedHistory: 'complete' | 'partial' | 'unavailable';
    addressHistory: 'complete' | 'partial' | 'unavailable';
    protocolHistory: 'complete' | 'partial' | 'unavailable';
  };
  updatedAt: string;
  lagBlocksAtomic: string | null;
  degradedReasons: string[];
  release: { sha: string };
  health?: UniverseExplorerHealthV2;
}

export type ChainExplorerPayload = Record<string, unknown>;

// --- Chain dashboard, mining, fees, and chart views ---
// Mirrors backend-apis src/universe-explorer/contracts/chain-dashboard.ts.
// Quantities are exact decimal strings; unknown facts are null, never zero.

export type PoolAttributionEvidence =
  | 'coinbase-tag'
  | 'payout-address'
  | 'auxpow-parent-tag';

export interface BlockMinerView {
  poolId: string | null;
  name: string | null;
  evidence: PoolAttributionEvidence | null;
}

export interface ChainBlockSummary {
  heightAtomic: string;
  hash: string;
  time: string;
  txCountAtomic: string;
  sizeBytesAtomic: string | null;
  feesAtomic: string | null;
  subsidyAtomic: string | null;
  rewardAtomic: string | null;
  medianFeeRateDecimal: string | null;
  difficultyDecimal: string | null;
  intervalSecondsAtomic: string | null;
  miner: BlockMinerView;
}

export interface RecentBlocksView {
  schemaVersion: string;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  tip: SourceCheckpoint | null;
  blocks: ChainBlockSummary[];
  coverage: {
    fromHeightAtomic: string | null;
    toHeightAtomic: string | null;
    complete: boolean;
  };
  observedAt: string;
}

export type FeeRecommendationBasis =
  | 'node-estimate'
  | 'mempool-quantile'
  | 'recent-blocks'
  | 'relay-floor'
  | 'zip317-conventional';

export interface FeeRecommendationLevel {
  id: string;
  amountDecimal: string;
  basis: FeeRecommendationBasis;
}

export type FeeRecommendationsView =
  | {
      schemaVersion: string;
      chain: ExplorerChain;
      network: ExplorerNetwork;
      kind: 'fee-per-kilobyte';
      unit: 'koinu/kB';
      levels: FeeRecommendationLevel[];
      minRelayFeeAtomicPerKb: string;
      tip: SourceCheckpoint | null;
      observedAt: string;
    }
  | {
      schemaVersion: string;
      chain: ExplorerChain;
      network: ExplorerNetwork;
      kind: 'zip-317';
      unit: 'zatoshi';
      marginalFeeAtomic: string;
      graceActionsAtomic: string;
      typicalConventionalFeeAtomic: string;
      paidShareDecimal: string | null;
      basis: FeeRecommendationBasis;
      tip: SourceCheckpoint | null;
      observedAt: string;
    };

export type HashrateUnit = 'hashes-per-second' | 'solutions-per-second';

export interface MiningSummaryView {
  schemaVersion: string;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  tip: SourceCheckpoint | null;
  difficultyDecimal: string | null;
  networkRateDecimal: string | null;
  hashrateUnit: HashrateUnit;
  algorithm: string;
  targetBlockSecondsAtomic: string;
  observedIntervalSecondsDecimal: string | null;
  windowBlocksAtomic: string | null;
  subsidyAtomic: string | null;
  meanRewardAtomic: string | null;
  meanFeesAtomic: string | null;
  /**
   * Blocks in the window that stated a reward, and that stated fees.
   *
   * These are the denominators of the two means, and they are not the window:
   * a block whose reward cannot be derived from public data is left out of the
   * mean rather than counted as zero. Optional because an overlay released
   * before they existed sends neither, and the page has to stay correct
   * against one that does.
   */
  rewardBlocksAtomic?: string | null;
  feeBlocksAtomic?: string | null;
  mergedMining: {
    supported: boolean;
    noticeId: string | null;
  };
  observedAt: string;
}

export interface MiningPoolShare {
  poolId: string;
  name: string;
  blocksAtomic: string;
  shareDecimal: string;
  evidence: PoolAttributionEvidence[];
}

export interface MiningPoolsView {
  schemaVersion: string;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  windowId: string;
  windowBlocksAtomic: string;
  pools: MiningPoolShare[];
  attributionDatasetVersion: string;
  coverageComplete: boolean;
  observedAt: string;
}

export interface ChartSeriesLine {
  key: string;
  unit: string;
  points: [string, string | null][];
}

export interface ChartSeriesView {
  schemaVersion: string;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  seriesId: string;
  rangeId: string;
  lines: ChartSeriesLine[];
  aggregation: string;
  bucketSecondsAtomic: string | null;
  coverage: {
    fromAtomic: string | null;
    toAtomic: string | null;
    complete: boolean;
    earliestAtomic: string | null;
  };
  sourceHeightAtomic: string | null;
  observedAt: string;
}

export interface ChainMempoolSummary {
  txCountAtomic: string | null;
  totalSizeBytesAtomic: string | null;
  totalFeesAtomic: string | null;
  arrivalRatePerSecondDecimal: string | null;
  observedAt: string | null;
}

export type ChainSubsystemId =
  | 'core-node'
  | 'confirmed-history'
  | 'address-history'
  | 'mempool'
  | 'mining-analytics'
  | 'historical-statistics'
  | 'protocol-indexers';

export interface ChainSubsystemHealth {
  id: ChainSubsystemId;
  state: 'ready' | 'degraded' | 'unavailable';
  reasonIds: string[];
  /** Additive from the overlay: the four-state verdict; unknown means no evidence. */
  availability?: 'ready' | 'degraded' | 'unavailable' | 'unknown';
  observedAt?: string | null;
  lastFailureKind?: string | null;
  stale?: boolean | null;
  authorityId?: string | null;
  protocols?: {
    protocolId: string;
    availability: 'ready' | 'degraded' | 'unavailable' | 'unknown';
    qualification: 'qualified' | 'unqualified' | 'unknown';
    coverage: 'complete' | 'partial' | 'unavailable' | 'unknown';
  }[];
}

/** The dashboard's own account of its bucket read, beside the collector's health. */
export interface ChainPendingViewStatus {
  state: 'fresh' | 'retained' | 'unavailable';
  observedAt: string | null;
  lastSuccessAt: string | null;
  lastFailureKind: string | null;
  correlationId: string | null;
  consecutiveFailuresAtomic: string;
}

export interface ChainDashboardView {
  schemaVersion: string;
  chain: ExplorerChain;
  network: ExplorerNetwork;
  tip: SourceCheckpoint | null;
  recentBlocks: RecentBlocksView | null;
  buckets: ChainExplorerPayload | null;
  fees: FeeRecommendationsView | null;
  mempool: ChainMempoolSummary | null;
  mining: MiningSummaryView | null;
  subsystems: ChainSubsystemHealth[];
  pendingView?: ChainPendingViewStatus;
  observedAt: string;
}

export interface UniverseSearchResult {
  chain: ExplorerChain;
  network: ExplorerNetwork;
  kind: string;
  reference: string;
  label: string;
  path: string;
  exact: boolean;
  proof: { authority: string; state: 'proved' };
}

export interface UniverseSearchResponse {
  schemaVersion: 'universe-search-v1';
  query: string;
  activeChain: ExplorerChain;
  scope: 'active' | 'all';
  groups: Array<{
    chain: ExplorerChain;
    network: ExplorerNetwork;
    results: UniverseSearchResult[];
  }>;
  failures: Array<{
    chain: ExplorerChain;
    code: 'deadline' | 'unavailable';
  }>;
  privacy: {
    zcash: string;
  };
}

/**
 * One protocol's recent activity, read from that protocol's own first-party
 * authority by the explorer backend. The authority's records travel through
 * verbatim: quantities are the decimal strings the authority issued, and a
 * field this build has no reading for is kept rather than dropped.
 */
export interface ExplorerProtocolActivityPage {
  schemaVersion: 'universe-protocol-activity-v1';
  protocolId: string;
  state: 'served' | 'unconfigured' | 'unavailable' | 'unsupported';
  authorityId: string | null;
  feedPath: string | null;
  source: {
    id: string | null;
    protocol: string | null;
    chain: string | null;
    network: string | null;
    coverage: string | null;
    cursor: string | null;
    asOf: string | null;
  } | null;
  assets: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  invalidations: Array<Record<string, unknown>>;
  holderSnapshots: Array<Record<string, unknown>>;
  nextCursor: string | null;
  hasMore: boolean;
  checkpoint: {
    heightAtomic: string;
    blockHash: string;
    observedAt: string;
  } | null;
  degradedReason: string | null;
  /** The compact typed unsupported response carries no observation timestamp. */
  observedAt: string | null;
}


/**
 * One protocol's standing objects, read from that protocol's own
 * first-party authority. The records travel through verbatim; quantities
 * stay the decimal strings the authority issued.
 */
export interface ExplorerProtocolObjectsPage {
  schemaVersion: 'universe-protocol-objects-v1';
  protocolId: string;
  state: 'served' | 'unconfigured' | 'unavailable' | 'unsupported';
  authorityId: string | null;
  objectsPath: string | null;
  items: Array<Record<string, unknown>>;
  /**
   * Ordex only: the backend's local order journal this page came from. It
   * covers imported orders in this deployment, not all Ordex activity, and
   * each item's storedValidation was not re-checked against Core or Ord.
   */
  ordexJournal?: {
    scope: 'local-order-journal';
    network: string;
    generation: string;
    totalVisible: number;
    filter: string;
    sort: string;
    currentVerification: { performed: false; reason: string };
  };
  nextCursor: string | null;
  checkpoint: {
    heightAtomic: string;
    blockHash: string;
    observedAt: string;
  } | null;
  degradedReason: string | null;
  /** The compact typed unsupported response carries no observation timestamp. */
  observedAt: string | null;
}

// ---------------------------------------------------------------------------
// Product Verticals Type Declarations
// ---------------------------------------------------------------------------

export interface FractalSourceProfile { readonly network: 'fractal-testnet'; readonly release: '0.4.0'; readonly sourceRevision: '8c22167f04250c7dd03afe46af4158bd08001183'; readonly configurationSha256: string; readonly binarySha256: string; }
export interface FractalCheckpoint { readonly height: number; readonly hash: string; }
export interface FractalObservation { readonly schema: 'fractal-observation-v1'; readonly network: 'fractal-testnet'; readonly genesisHash: string; readonly blockOneHash: string; readonly checkpoint: FractalCheckpoint; readonly ready: boolean; readonly observedAt: string; readonly source: FractalSourceProfile; }
export interface FractalTip {
  readonly schema: 'fractal-tip-v1';
  readonly observation: FractalObservation;
  readonly height: number; readonly hash: string; readonly time: number; readonly network: 'fractal-testnet';
}

export interface FractalBlockSummary {
  readonly schema: 'fractal-block-v1';
  readonly observation: FractalObservation;
  readonly hash: string;
  readonly height: number;
  readonly time: number;
  readonly txCount: number;
  readonly size: number;
  readonly weight: number;
  readonly merkleRoot: string;
  readonly difficulty: number;
  readonly miner?: string;
}

export interface FractalTransactionView {
  readonly schema: 'fractal-transaction-v1';
  readonly observation: FractalObservation;
  readonly txid: string;
  readonly hash: string;
  readonly version: number;
  readonly size: number;
  readonly weight: number;
  readonly locktime: number;
  readonly vin: readonly FractalVin[];
  readonly vout: readonly FractalVout[];
  readonly blockHash?: string;
  readonly blockHeight?: number;
  readonly blockTime?: number;
  readonly feeAtomic: string | null;
  readonly feeState: 'unknown-prevouts';
  readonly cat20State: 'not-joined';
  readonly cat20Operations?: readonly Cat20Operation[];
}

export interface FractalVin {
  readonly txid?: string;
  readonly vout?: number;
  readonly coinbase?: string;
  readonly sequence: number;
  readonly scriptSig?: string;
  readonly witness?: readonly string[];
  readonly prevout?: FractalVout;
}

export interface FractalVout {
  readonly valueAtomic: string;
  readonly n: number;
  readonly scriptPubKey: {
    readonly asm: string;
    readonly hex: string;
    readonly type: string;
    readonly address?: string;
  };
}

export interface Cat20Token {
  readonly schema: 'cat20-token-v1';
  readonly tokenId: string;
  readonly name: string;
  readonly symbol: string;
  readonly decimals: number;
  readonly maxSupplyAtomic: string | null;
  readonly circulatingSupplyAtomic: string;
  readonly mintLimitAtomic: string | null;
  readonly deployTxid: string;
  readonly deployHeight: number;
  readonly minterAddress: string | null;
  readonly minterPubKey: string;
  readonly minterType: 'open' | 'closed' | 'covenant' | null;
  readonly holderCount: number;
  readonly transferCount: number | null;
  readonly state: 'active' | 'minting' | 'capped' | null;
  readonly unavailable: readonly string[];
}

export interface Cat20Holder {
  readonly address: string | null;
  readonly ownerPubKeyHash: string;
  readonly balanceAtomic: string;
  readonly percentage: string | null;
}

export interface Cat20Operation {
  readonly type: 'deploy' | 'mint' | 'transfer' | 'burn';
  readonly tokenId: string;
  readonly amountAtomic: string;
  readonly fromAddress?: string;
  readonly toAddress?: string;
  readonly valid: boolean;
  readonly invalidReason?: string;
}

export interface FractalMempoolOverview {
  readonly schema: 'fractal-mempool-v1';
  readonly observation: FractalObservation;
  readonly count: number;
  readonly totalBytes: number;
  readonly totalWeight: number | null;
  readonly minFeeRate: number | null;
  readonly maxFeeRate: number | null;
  readonly medianFeeRate: number | null;
  readonly pendingCat20TxCount: number | null;
  readonly unavailable: readonly string[];
}

export interface Cat20Page<T> {
  readonly schema: 'cat20-page-v1';
  readonly observation: FractalObservation;
  readonly trackerSourceRevision: string;
  readonly checkpoint: FractalCheckpoint;
  readonly items: readonly T[];
  readonly total: number;
  readonly nextCursor: string | null;
}
export interface Cat20PageRequest { limit?: number; cursor?: string; }

export interface Cat20TokenDetail extends Cat20Token { readonly observation: FractalObservation; readonly checkpoint: FractalCheckpoint; readonly trackerSourceRevision: string; }

export interface ZcashValuePool {
  readonly id: 'transparent' | 'sprout' | 'sapling' | 'orchard' | 'lockbox' | 'ironwood';
  readonly name: string;
  readonly balanceZat: string;
  readonly balanceZec: string;
  readonly percentageOfSupply: string;
  readonly txCount: number | null;
  readonly monitored: boolean | null;
  readonly description: string;
  readonly shielded: boolean;
  readonly deprecationStatus: 'active' | 'retiring' | 'deprecated' | 'unknown';
}

export interface ZcashPoolFlow {
  readonly height: number;
  readonly blockHash: string;
  readonly timestamp: number;
  readonly pool: string;
  readonly inflowZat: string;
  readonly outflowZat: string;
  readonly netChangeZat: string;
  readonly transactionCount: number;
}

export interface ZcashNetworkUpgrade {
  readonly source?: string;
  readonly referenceStatus?: 'final' | 'draft-specification-settled-upgrade' | 'draft-upcoming';
  readonly network?: string;
  readonly observation?: false;
  readonly name: string;
  readonly activationHeight: number | null;
  readonly branchId: string;
  readonly activatedAt: string;
  readonly features: readonly string[];
}

export interface ZcashPrivacySummary {
  readonly schema: 'zcash-node-accounting-v1';
  readonly network: 'mainnet' | 'testnet';
  readonly source: { readonly implementation: 'zebra' | 'zcashd'; readonly genesis: string; readonly tipHash: string; readonly branchId: string; readonly nextBranchId: string; readonly observedAt: string };
  readonly tipHeight: number;
  readonly totalCirculatingSupplyZat: null;
  readonly nodeAccountedSupplyZat: string;
  readonly nodeAccountedSupplyZec: string;
  readonly historyStatus: 'unavailable';
  readonly totalShieldedSupplyZat: string;
  readonly shieldedPercentage: string;
  readonly pools: readonly ZcashValuePool[];
  readonly recentFlows: readonly ZcashPoolFlow[] | null;
  readonly upgrades: readonly ZcashNetworkUpgrade[];
}

export type { LiquidAssetRecord, LiquidPegRecord, LiquidFederationEpoch, LiquidObservatorySummary } from './liquid-observatory/liquid-observatory.types';

export interface DatasetManifest {
  readonly id: string;
  readonly name: string;
  readonly category: 'blockchain' | 'mempool' | 'protocols' | 'network';
  readonly description: string;
  readonly updateFrequency: 'realtime' | 'per-block' | 'hourly' | 'daily';
  readonly rowCountEstimate: string;
  readonly sizeEstimateBytes: string;
  readonly supportedFormats: readonly ('parquet' | 'ndjson' | 'csv' | 'json')[];
  readonly fields: readonly { readonly name: string; readonly type: string; readonly description: string; readonly primaryKey?: boolean }[];
}

export interface StreamManifest {
  readonly id: string;
  readonly name: string;
  readonly endpoint: string;
  readonly transport: 'sse' | 'websocket';
  readonly description: string;
  readonly schemaRef: string;
  readonly messageRatePerSec: number;
}

export interface QueryResult {
  readonly datasetId: string;
  readonly rowCount: number;
  readonly totalAvailable: number;
  readonly executionTimeMs: number;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

export interface McpToolDeclaration {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  readonly sampleCall: string;
}

// Network observatory contracts mirror backend/src/api/network-observatory/network-observatory.types.ts.
// This deployment has one observer, its own mempool poll of the owned Core node;
// dimensions one local observer cannot measure are null or 'unknown', never estimated.

/** Who observed, and how far its clock can be trusted. */
export interface ObserverIdentity {
  readonly observerId: string;
  readonly observers: 1;
  readonly clockOffsetMs: number | null;
  readonly clockUncertaintyMs: number | null;
  readonly method: string;
}

/** Freshness and bound of what is retained. */
export interface ObservationWindow {
  readonly observedAtUtc: string;
  readonly ageMs: number;
  readonly freshnessLimitMs: number;
  readonly retentionMs: number;
  readonly retainedTransactions: number;
  readonly lastPollUtc: string | null;
  readonly lastCompletePollUtc: string | null;
  readonly collection: 'not_started' | 'observing' | 'interrupted' | 'stale';
}

export interface ObserverNode {
  readonly id: string;
  readonly name: string;
  /** 'unknown': a single local observer does not measure regions. */
  readonly region: string;
  readonly clientVersion: string;
  readonly protocolVersion: number | null;
  readonly fullRbf: boolean | null;
  readonly minRelayFeeRate: number | null;
  readonly clockOffsetMs: number | null;
  readonly connectedPeers: number;
  readonly mempoolTxCount: number | null;
  readonly status: 'online' | 'syncing' | 'degraded';
  readonly network: string;
  readonly observedAtUtc: string;
  readonly policySourceAvailable: boolean;
  readonly scope: string;
}

export interface NodeArrival {
  readonly nodeId: string;
  readonly nodeName: string;
  readonly arrivedAt: number;
  readonly deltaFromFirstMs: number;
  readonly accepted: boolean;
  readonly rejectionReason?: string;
  readonly presence: 'present' | 'left_mempool';
  readonly completePoll: boolean;
  readonly previousCompletePollUtc: string | null;
}

export interface PropagationObservation {
  readonly txid: string | null;
  readonly network: string;
  /** observed: a retained lifecycle; not-observed: the txid was never retained; no-observations: the observer has not polled yet. */
  readonly state: 'observed' | 'not-observed' | 'no-observations';
  readonly firstSeenTimestamp: number | null;
  readonly lastSeenTimestamp: number | null;
  readonly nodeObservations: readonly NodeArrival[];
  readonly medianLatencyMs: number | null;
  readonly p95LatencyMs: number | null;
  readonly spreadDeltaMs: number | null;
  readonly observer: ObserverIdentity;
  readonly window: ObservationWindow;
  readonly expiresAtUtc: string | null;
  readonly scope: string;
}

export interface TemplateSourceStatus {
  readonly sourceId: string;
  readonly name: string;
  readonly status: 'active' | 'degraded' | 'offline' | 'not_collected';
  readonly lastTemplateAt: string | null;
  readonly lastError: string | null;
}

export interface CandidateTemplate {
  readonly poolName: string;
  readonly templateId: string;
  readonly sourceId: string;
  readonly sourceType: 'core_gbt' | 'mempool_projection';
  readonly observedAtUtc: string;
  readonly prevBlockHash: string;
  readonly txCount: number;
  readonly totalWeight: number | null;
  readonly estimatedWeight?: number | null;
  readonly weightBasis?: 'core-transaction-weights' | 'vsize-derived-estimate' | null;
  readonly configuredNetwork?: string | null;
  readonly observationContext?: import('./intelligence-platform/mining-template-observation').TemplateObservationContext | null;
  readonly totalFeesSats: string;
  readonly expectedMedianFeeRate: number | null;
  readonly uniqueTxids: readonly string[];
  readonly missingFromLocalMempool: number | null;
}

export interface BlockTemplateComparison {
  readonly network: string;
  readonly state: 'observed' | 'no-templates-observed';
  readonly blockHeight: number | null;
  readonly generatedAt: number | null;
  readonly candidateTemplates: readonly CandidateTemplate[];
  readonly consensusMempoolTxCount: number | null;
  readonly missingFromLocalCount: number | null;
  readonly feeRateSpreadSatVb: number | null;
  readonly sources: readonly TemplateSourceStatus[];
  readonly observer: ObserverIdentity;
  readonly retention: { readonly templates: number; readonly txidsPerTemplate: number };
  readonly scope: string;
}

export interface TaprootAssetItem {
  readonly assetId: string;
  readonly assetType: 'normal' | 'collectible';
  readonly name: string;
  readonly groupKey?: string;
  readonly genesisPoint: string;
  /** The genesis block height when this proof is the genesis output, null when the anchor is a later transfer. */
  readonly genesisHeight: number | null;
  readonly totalAmountAtomic: string;
  readonly anchorTxid: string;
  readonly anchorOutpoint: string;
  readonly scriptKey: string;
  readonly hasProofFile: boolean | null;
  readonly mintTime: number;
}

export interface TaprootAssetGroup {
  readonly groupKey: string;
  readonly name: string;
  readonly totalAssetsCount: number;
  readonly totalCirculatingSupplyAtomic: string;
}

export interface Bolt12Offer {
  readonly offerId: string;
  readonly decoderOfferId: string;
  readonly offerString: string;
  readonly description: string;
  readonly issuer?: string;
  readonly amountMsat?: string;
  readonly currency?: string;
  readonly blindRoutesCount: number;
  readonly valid: boolean;
  readonly expiry?: number;
  readonly currencyAmountAtomic?: string;
  readonly expiryAtomic: string | null;
  readonly syntaxValid: true;
  readonly sourceActive: boolean;
  readonly sourceUsed: boolean;
  readonly singleUse: boolean;
  readonly networkCompatible: boolean;
  readonly unknownRequiredFeatures: boolean;
  readonly validity: 'usable-unverified' | 'source-disabled' | 'already-used' | 'expired' | 'wrong-chain' | 'unsupported-required-features';
  readonly invoiceAvailability: 'unverified';
  readonly paymentVerified: false;
}

export interface Bolt12OfferPage {
  readonly offers: Bolt12Offer[];
  readonly total: number;
  readonly nextCursor: string | null;
  readonly source: {
    readonly implementation: 'CoreLightning'; readonly version: string; readonly nodeId: string;
    readonly network: string; readonly genesisHash: string; readonly signetChallenge?: string;
    readonly publicationSha256: string; readonly observedAt: string; readonly scope: string;
    readonly checkpoint: { readonly height: number; readonly hash: string };
    readonly catalogAnchor: { readonly height: number; readonly hash: string };
  };
}

export interface LightningRfqQuote {
  readonly quoteId: string;
  readonly baseAsset: string;
  readonly quoteAsset: string;
  /** A quote is one-sided: a buy quote carries an ask rate, a sell quote a bid rate. */
  readonly askRate: string | null;
  readonly bidRate: string | null;
  readonly spreadBps: number | null;
  readonly validUntil: number;
}

export interface ArkOperator {
  readonly id: string;
  readonly name: string;
  readonly aspPubkey: string;
  readonly roundIntervalSec: number | null;
  readonly currentBatchHeight: number | null;
  readonly activeVtxoCount: number | null;
  readonly totalVolumeSats: string | null;
  readonly providerVersion?: string;
  /** Native session duration is distinct from the scheduled round cadence. */
  readonly sessionDurationSeconds?: string;
  readonly status: 'online' | 'degraded' | 'observed';
  readonly source?: import('./ark/ark-native-view').ArkNativeObservation;
}

export interface ArkBatch {
  readonly batchId: string;
  readonly operatorId: string;
  readonly anchorTxid: string;
  readonly rootHash: string | null;
  readonly vtxoCount: number | null;
  readonly totalAmountSats: string | null;
  readonly roundTimestamp: number;
  readonly expirationTimestamp: number | null;
  readonly status: 'settled' | 'provisional' | 'swept' | 'observed-completed';
  readonly endedAt?: number;
  readonly nativeStage?: 'FINALIZATION_STAGE';
  readonly confirmation?: null;
  readonly source?: import('./ark/ark-native-view').ArkNativeObservation;
}

export interface ArkVirtualTx {
  readonly virtualTxId: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly { readonly userPubkey: string; readonly amountSats: string }[];
  readonly feeSats: string;
  readonly roundSequence: number;
  readonly submittedAt: number;
}

export interface ArkVtxo {
  readonly vtxoId: string;
  readonly batchId: string;
  readonly amountSats: string;
  readonly userPubkey: string;
  readonly aspPubkey: string;
  readonly timelockExpiryBlocks: number;
  readonly treeDepth: number;
  readonly treeIndex: number;
  readonly status: 'spendable' | 'settled' | 'exiting' | 'expired';
  readonly exitTxid?: string;
}

export { StratumV2RoleStatus, StratumV2Template, StratumV2JobDeclaration } from './stratum-v2/stratum-v2.types';

export interface L2BridgeSystem {
  readonly id: string;
  readonly name: string;
  readonly architecture: 'bitvm2' | 'clementine-bitvm' | 'zk-rollup-bridge' | 'sidechain-peg';
  readonly trustModel: '1-of-n' | 'multisig-federated' | 'committee-attested';
  readonly bridgeContractAddress: string;
  readonly lockedBtcSats: string;
  readonly operatorCount: number;
  readonly challengePeriodBlocks: number;
  readonly activeChallengesCount: number;
  readonly status: 'live' | 'testing' | 'halted';
  readonly description: string;
}

export interface L2Challenge {
  readonly challengeId: string;
  readonly systemId: string;
  readonly assertionTxid: string;
  readonly challengeTxid: string;
  readonly assertBlockHeight: number;
  readonly challengerAddress: string;
  readonly bondAmountSats: string;
  readonly status: 'pending_response' | 'disproved' | 'confirmed_honest' | 'slashed';
  readonly timeoutBlockHeight: number;
}

export interface L2ReserveAudit {
  readonly systemId: string;
  readonly totalLockedReserveSats: string;
  readonly reportedL2SupplySats: string;
  readonly reserveRatio: string;
  readonly lastAuditHeight: number;
  readonly reserveOutpoints: readonly { readonly outpoint: string; readonly valueSats: string }[];
}

export interface UtxoCheckpoint {
  readonly blockHeight: number;
  readonly blockHash: string;
  readonly muhashHex: string;
  readonly totalTxOuts: number;
  readonly bogoSize: string;
  readonly totalAmountSats: string;
  readonly verifiedAtTimestamp: number;
}

export interface SupplyCohort {
  readonly label: string;
  readonly txOutCount: number;
  readonly totalAmountSats: string;
  readonly supplyPercentage: string;
}

export interface ScriptTypeDistribution {
  readonly scriptType: 'p2pk' | 'p2pkh' | 'p2sh' | 'p2wpkh' | 'p2wsh' | 'p2tr' | 'other';
  readonly count: number;
  readonly totalAmountSats: string;
  readonly percentage: string;
}

export interface ProtocolBearingUtxos {
  readonly ordinalsBearingCount: number;
  readonly runesBearingCount: number;
  readonly stampsBearingCount: number;
  readonly multiProtocolCount: number;
  readonly pureBitcoinCount: number;
}

export interface UtreexoRootsView {
  readonly blockHeight: number;
  readonly numLeaves: number;
  readonly roots: readonly string[];
  readonly forestRows: number;
}

export interface WildkinCreature {
  readonly creatureId: string;
  readonly inscriptionId: string;
  readonly inscriptionNumber: number;
  readonly name: string;
  readonly generation: number;
  readonly bindingUtxo: string;
  readonly ownerAddress: string;
  readonly parentAId?: string;
  readonly parentBId?: string;
  readonly genomeHex: string;
  readonly formatTag: 'wk';
  readonly rulesetVersion: number;
  readonly hasBraided: boolean;
  readonly status: 'active' | 'transferred' | 'braided';
  readonly birthBlockHeight: number;
  readonly birthTimestamp: number;
}

export interface WildkinBraidCeremony {
  readonly braidTxid: string;
  readonly heirCreatureId: string;
  readonly parentAId: string;
  readonly parentBId: string;
  readonly inheritanceManifestHash: string;
  readonly relationshipAttestationHash: string;
  readonly blockHeight: number;
  readonly timestamp: number;
  readonly confirmations: number;
  readonly valid: boolean;
}

export interface WildkinStatusSummary {
  readonly ruleset: string;
  readonly activationStatus: 'draft' | 'active';
  readonly totalCreaturesCount: number;
  readonly totalBraidsCount: number;
  readonly maxAncestryDepth: number;
  readonly latestCreatures: readonly WildkinCreature[];
}


/**
 * Block asset activity (universe-block-asset-activity-v1), served by the
 * overlay at /api/v1/universe/blocks/:reference/assets. Mirrors
 * backend-apis src/universe-explorer/contracts/block-asset-activity.ts.
 */
export type BlockAssetOperationGroup = 'transfer' | 'creation' | 'burn' | 'position' | 'other';
export type BlockAssetSort = 'tx' | 'protocol' | 'asset';
export type BlockAssetCompleteness = 'complete' | 'partial' | 'pending';
export type BlockProtocolCoverageState =
  'read' | 'partial' | 'pending' | 'unavailable' | 'unconfigured' | 'not-block-readable';

export interface BlockAssetEvent {
  eventId: string;
  /** An `output-position` proves where an asset is, never how it got there. */
  kind: 'action' | 'output-position';
  txid: string;
  txIndex: number;
  protocolId: string;
  operation: string;
  asset: ExplorerAssetRef | null;
  quantityAtomic: string | null;
  inputOutpoints: string[];
  outputOutpoints: string[];
  outputAddress: string | null;
  inputAddress: string | null;
  verification: 'verified' | 'partial';
  evidence: ExplorerPositionEvidence;
}

export interface BlockProtocolCoverage {
  protocolId: string;
  displayName: string;
  family: string;
  releaseStatus: string;
  state: BlockProtocolCoverageState;
  reason: string | null;
  authorityId: string | null;
  negativeCompleteness: boolean;
  transactionCountAtomic: string;
  eventCountAtomic: string;
  checkpoint: ExplorerEvidenceCheckpoint | null;
}

export interface BlockAssetCounts {
  transactionsAtomic: string;
  assetBearingTransactionsAtomic: string;
  distinctAssetsAtomic: string;
  transfersAtomic: string;
  creationsAtomic: string;
  burnsAtomic: string;
  otherOperationsAtomic: string;
  outputPositionsAtomic: string;
  protocolsWithActivityAtomic: string;
}

export interface BlockAssetActivitySummary {
  schemaVersion: 'universe-block-asset-activity-v1';
  chain: string;
  network: string;
  block: { heightAtomic: string; hash: string; onMainChain: boolean };
  generatedAt: string;
  completeness: BlockAssetCompleteness;
  progress: { processedTransactionsAtomic: string; totalTransactionsAtomic: string };
  counts: BlockAssetCounts;
  protocols: BlockProtocolCoverage[];
  outOfCoverageOutputsAtomic: string;
  unresolvedOutputsAtomic: string;
  privacy: { notice: string; untrackableEventsAtomic: string } | null;
  retryAfterSeconds: number | null;
}

export interface BlockAssetEventQuery {
  group?: BlockAssetOperationGroup;
  protocol?: string;
  assetKind?: string;
  txid?: string;
  q?: string;
  sort?: BlockAssetSort;
  cursor?: string;
  limit?: number;
}

export interface BlockAssetEventsPage {
  schemaVersion: 'universe-block-asset-events-v1';
  chain: string;
  network: string;
  block: { heightAtomic: string; hash: string };
  completeness: BlockAssetCompleteness;
  totalAtomic: string;
  items: BlockAssetEvent[];
  nextCursor: string | null;
}

export type OutpointSafetyState =
  | 'HOLD_CONFIRMED_ASSET'
  | 'HOLD_PENDING_STRUCTURAL_ENVELOPE'
  | 'UNVERIFIED_LAG_GAP'
  | 'SAFE_BTC_SPEND';

export interface OutpointVerdictAttachment {
  protocol: string;
  assetId: string;
  displayName: string | null;
  symbol: string | null;
  amountAtomic: string | null;
  sourceId: string | null;
}

export interface OutpointVerdictUnresolvedAuthority {
  sourceId: string;
  protocol: string;
  status: string;
  reason: string;
  indexedHeightAtomic: string | null;
  chainTipHeightAtomic: string | null;
}

export interface OutpointVerdictDocument {
  schemaVersion: 'universe-outpoint-verdict-v1';
  chain: string;
  network: string;
  txid: string;
  vout: number;
  outpoint: string;
  generatedAt: string;
  verdict: OutpointSafetyState;
  recommendedAction: string;
  summary: string;
  negativeCompleteness: boolean;
  negativeCompletenessScope: string;
  valueAtomic: string | null;
  address: string | null;
  confirmed: boolean | null;
  confirmationsAtomic: string | null;
  blockHeightAtomic: string | null;
  blockHash: string | null;
  attachments: OutpointVerdictAttachment[];
  structuralSignals: string[];
  unresolvedAuthorities: OutpointVerdictUnresolvedAuthority[];
  checkpoints: Array<{
    sourceId: string;
    protocol: string | null;
    heightAtomic: string | null;
    blockHash: string | null;
    status: string;
  }>;
}

export type PerAssetConfidenceState =
  | 'confirmed'
  | 'provisional'
  | 'stale'
  | 'unavailable'
  | 'unsupported'
  | 'conflicting'
  | 'verified_absent';

export type PerAssetOperationKind =
  | 'issuance'
  | 'transfer'
  | 'burn'
  | 'return'
  | 'fee'
  | 'unknown';

export interface PerAssetFreshnessReceipt {
  schemaVersion: 'universe-per-asset-receipt-v1';
  receiptKey: string;
  chain: string;
  network: string;
  txid: string;
  side: 'input' | 'output';
  position: number;
  protocolId: string;
  assetId: string;
  symbol: string | null;
  decimals: number | null;
  operation: PerAssetOperationKind;
  rulesRevision: string;
  baseHeightAtomic: string | null;
  baseBlockHash: string | null;
  indexedHeightAtomic: string | null;
  indexedBlockHash: string | null;
  coverageBounds: {
    startHeightAtomic: string | null;
    endHeightAtomic: string | null;
  };
  coverageHoles: Array<{
    fromHeightAtomic: string;
    toHeightAtomic: string;
    reason: string;
  }>;
  observedAt: string;
  authorityId: string;
  exactAmountAtomic: string | null;
  confidenceState: PerAssetConfidenceState;
  confidenceReason: string;
  missingProof: string | null;
  safeNextRead: string;
  minimumCheckpointHeightAtomic: string | null;
}

export interface TransferReceiptDocument {
  schemaVersion: 'universe-transfer-receipt-v1';
  chain: string;
  network: string;
  txid: string;
  generatedAt: string;
  replayKey: string;
  complete?: boolean;
  waitReason?: string | null;
  digest: {
    algorithm: 'sha256';
    kind: 'unsigned-evidence-digest';
    value: string;
  };
  inclusion: {
    status: 'confirmed' | 'unconfirmed' | 'unknown';
    confirmed: boolean | null;
    blockHeightAtomic: string | null;
    blockHash: string | null;
    blockTime: number | null;
    confirmationsAtomic: string | null;
    tipHeightAtomic?: string | null;
    feeAtomic: string | null;
    vsize: number | null;
    weight: number | null;
    rbfSignaling: boolean | null;
  };
  overallSafety: OutpointSafetyState;
  summary: string;
  inputs: Array<{
    vin: number;
    txid: string | null;
    vout: number | null;
    valueAtomic: string | null;
    address: string | null;
    attachments?: OutpointVerdictAttachment[];
  }>;
  outputs: OutpointVerdictDocument[];
  perAssetReceipts?: PerAssetFreshnessReceipt[];
  unresolvedAuthorities: OutpointVerdictUnresolvedAuthority[];
  sourceEvidence: Array<{
    sourceId: string;
    protocol: string | null;
    status: string;
    heightAtomic: string | null;
    blockHash: string | null;
    reorgEpoch?: string | null;
    reason: string | null;
  }>;
}

export interface PoolFeePolicyTierReport {
  tierSatVb: number;
  eligibleHashShare: number;
  ciLow: number;
  ciHigh: number;
  nextBlockProbability: number;
  nextThreeBlocksProbability: number;
  nextSixBlocksProbability: number;
  acceptingBlocks: number;
  attributedBlocks: number;
}

export interface PoolFeePolicyPoolReport {
  poolSlug: string;
  poolName: string;
  blockCount: number;
  shareOfAttributed: number;
  suppressed: boolean;
  suppressionReason: string | null;
  observedFloorSatVb: number | null;
  medianMinFeeSatVb: number | null;
  tiers: Array<{
    tierSatVb: number;
    acceptanceShare: number | null;
    ciLow: number | null;
    ciHigh: number | null;
    acceptingBlocks: number;
    suppressed: boolean;
  }>;
}

export interface PoolFeePolicyReport {
  schemaVersion: 'universe-pool-fee-policies-v1';
  generatedAt: string;
  windowBlocks: number;
  totalBlocks: number;
  attributedBlocks: number;
  excludedUnknownBlocks: number;
  excludedUnknownShare: number;
  minSampleThreshold: number;
  propagationCutoffSeconds: number;
  tiers: PoolFeePolicyTierReport[];
  pools: PoolFeePolicyPoolReport[];
}
