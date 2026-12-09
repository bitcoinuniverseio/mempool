export const PQSB_RULES_REVISION = 'pqsb-segwit-v1';
export const PQSB_MAINNET_START_HEIGHT = 978243;

export type PqsbLayoutId =
  | 'p2wsh-first'
  | 'p2wsh-nopins-90'
  | 'p2wsh-nopins-121'
  | 'p2wsh-pins'
  | 'p2wsh-pins-88';

export type PqsbInputOutcome =
  | 'recognized_spend'
  | 'unknown_layout'
  | 'missing_evidence'
  | 'unsupported_legacy'
  | 'not_pqsb';

export interface PqsbVerificationChecks {
  prevoutIsP2wshV0: boolean;
  witnessScriptHashMatch: boolean;
  layoutReconstructed: boolean;
  commitmentsVerified: boolean;
  pinsVerified: boolean | null;
  tLengthsVerified: boolean;
  bip143SignaturesVerified: boolean;
  signatureChecksPassed: number;
  signatureChecksExpected: number;
  relayStandard: boolean;
  arrangementsChecked: boolean | null;
}

export interface PqsbAttributedEstimate {
  classicalForgeryLevelBits: number;
  forgerBoundPerTry: string;
  source: string;
  sourceUrl: string;
  scopeNote: string;
  arrangementsLeft: number | null;
  arrangementsCutoff: number | null;
}

export interface PqsbInputVerificationResult {
  outcome: PqsbInputOutcome;
  rulesRevision: string;
  layout: PqsbLayoutId | null;
  layoutTitle: string | null;
  layoutDetail: string | null;
  witnessScriptSha256: string | null;
  witnessScriptBytes: number | null;
  witnessItems: number | null;
  scriptOpCount: number | null;
  commitmentsCount: number | null;
  positionsCount: number | null;
  pinsCount: number | null;
  dLengths: number[] | null;
  checks: PqsbVerificationChecks;
  attributedEstimate: PqsbAttributedEstimate | null;
  rejectionReason: string | null;
}

export interface PqsbFundingReference {
  txid: string;
  vout: number;
  height: number | null;
}

export interface PqsbFeedItem {
  eventKey: string;
  txid: string;
  vin: number;
  height: number;
  blockHash: string;
  blockTime: number;
  status: 'confirmed';
  funding: PqsbFundingReference;
  inputValueSats: string;
  txFeeSats: string | null;
  txVsize: number | null;
  txOutputTotalSats: string | null;
  outcome: 'recognized_spend' | 'unknown_layout';
  layout: PqsbLayoutId | null;
  layoutTitle: string | null;
  layoutDetail: string | null;
  witnessScriptSha256: string | null;
  witnessScriptBytes: number | null;
  witnessItems: number | null;
  dLengths: number[] | null;
  checks: PqsbVerificationChecks;
  attributedEstimate: PqsbAttributedEstimate | null;
  rulesRevision: string;
}

export interface PqsbCoverageStatus {
  status: 'complete' | 'syncing' | 'incomplete' | 'unavailable';
  startHeight: number;
  indexedTipHeight: number | null;
  indexedTipHash: string | null;
  observedTipHeight: number | null;
  observedTipHash: string | null;
  lagBlocks: number | null;
  lastSyncedAt: string | null;
  reorgCount: number;
  gapNote: string | null;
}

export interface PqsbFeedSummary {
  recognizedSpendInputs: number;
  recognizedSpendTransactions: number;
  recognizedInputValueSats: string;
  byLayout: Record<string, number>;
  unknownSegwitCandidatesExcluded: number;
}

export interface PqsbMethodologyNotice {
  explorerVerified: string;
  espressoAttribution: string;
  exclusions: string;
  references: { label: string; url: string }[];
}

export interface PqsbFeedResponse {
  schemaVersion: 'universe-pqsb-segwit-feed-v1';
  chain: 'bitcoin';
  network: string;
  rulesRevision: string;
  coverage: PqsbCoverageStatus;
  summary: PqsbFeedSummary;
  items: PqsbFeedItem[];
  nextCursor: string | null;
  methodology: PqsbMethodologyNotice;
}

export interface PqsbTxFundingLink {
  vout: number;
  spendTxid: string;
  spendVin: number;
  spendHeight: number;
  spendBlockHash: string;
  spendBlockTime: number;
  valueSats: string;
  layout: PqsbLayoutId;
  layoutTitle: string;
  attributedEstimate: PqsbAttributedEstimate | null;
}

export interface PqsbTxLookupResponse {
  schemaVersion: 'universe-pqsb-segwit-tx-v1';
  chain: 'bitcoin';
  network: string;
  txid: string;
  rulesRevision: string;
  coverage: PqsbCoverageStatus;
  hasRecognizedSpend: boolean;
  hasFundingLink: boolean;
  spends: PqsbFeedItem[];
  fundingLinks: PqsbTxFundingLink[];
  unknownCandidatesExcluded: number;
  methodology: PqsbMethodologyNotice;
}

export interface PqsbHealthResponse {
  schemaVersion: 'universe-pqsb-segwit-health-v1';
  chain: 'bitcoin';
  network: string;
  enabled: boolean;
  rulesRevision: string;
  coverage: PqsbCoverageStatus;
  summary: PqsbFeedSummary;
}
