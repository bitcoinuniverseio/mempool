import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { StateService } from '@app/services/state.service';

export interface QuantumPubkeyExposure {
  outpoint: string;
  txid: string;
  vout: number;
  amount_sats: number;
  script_type: 'p2pk' | 'p2pkh' | 'p2sh' | 'p2wpkh' | 'p2wsh' | 'p2tr';
  is_exposed: boolean;
  exposure_reason: 'direct_pubkey_script' | 'address_reuse_spend' | 'keypath_taproot' | 'hash_protected';
  first_exposed_height?: number;
}

export interface QuantumCohortBreakdown {
  script_type: string;
  total_utxos: number;
  total_sats: number;
  exposed_utxos: number;
  exposed_sats: number;
  exposed_percentage: number;
}

export interface QuantumRevealEvent {
  event_id: string;
  pubkey: string;
  txid: string;
  block_height: number;
  timestamp_utc: string;
  affected_outpoints_count: number;
  revealed_sats: number;
}

export interface QuantumMigrationPlanResult {
  plan_id: string;
  total_exposed_sats: number;
  recommended_transactions_count: number;
  estimated_migration_fee_sats: number;
  post_migration_exposure_percentage: number;
  steps: { step_number: number; action: string; description: string }[];
}

export interface QuantumOverview {
  total_utxo_count: number;
  total_supply_sats: number;
  exposed_utxo_count: number;
  exposed_sats: number;
  exposed_supply_percentage: number;
  cohorts: QuantumCohortBreakdown[];
  recent_reveals: QuantumRevealEvent[];
  last_updated: string;
}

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

export interface PqsbFeedItem {
  eventKey: string;
  txid: string;
  vin: number;
  height: number;
  blockHash: string;
  blockTime: number;
  status: 'confirmed';
  funding: {
    txid: string;
    vout: number;
    height: number | null;
  };
  inputValueSats: string;
  txFeeSats: string | null;
  txVsize: number | null;
  txOutputTotalSats: string | null;
  outcome: 'recognized_spend' | 'unknown_layout';
  layout: string | null;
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
  layout: string;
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

@Injectable({
  providedIn: 'root',
})
export class QuantumApiService {
  private apiBaseUrl = '';

  get networkChanged$(): Observable<string> { return this.stateService.networkChanged$; }
  get network(): string { return this.stateService.network; }

  constructor(
    private httpClient: HttpClient,
    private stateService: StateService
  ) {
    if (!this.stateService.isBrowser && this.stateService.env) {
      this.apiBaseUrl =
        this.stateService.env.NGINX_PROTOCOL +
        '://' +
        this.stateService.env.NGINX_HOSTNAME +
        ':' +
        this.stateService.env.NGINX_PORT;
    }
  }

  getOverview$(): Observable<QuantumOverview> {
    return this.httpClient.get<QuantumOverview>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/overview`
    );
  }

  getCohorts$(): Observable<QuantumCohortBreakdown[]> {
    return this.httpClient.get<QuantumCohortBreakdown[]>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/cohorts`
    );
  }

  getHistory$(): Observable<QuantumRevealEvent[]> {
    return this.httpClient.get<QuantumRevealEvent[]>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/history`
    );
  }

  auditIdentifier$(identifier: string): Observable<QuantumPubkeyExposure> {
    return this.httpClient.post<QuantumPubkeyExposure>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/audit`,
      { identifier }
    );
  }

  generateMigrationPlan$(outpoints: string[]): Observable<QuantumMigrationPlanResult> {
    return this.httpClient.post<QuantumMigrationPlanResult>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/migration-plans`,
      { exposed_outpoints: outpoints, target_standard: 'p2wpkh' }
    );
  }

  getPqsbFeed$(params: { limit?: number; cursor?: string | null; layout?: string | null } = {}): Observable<PqsbFeedResponse> {
    const query: string[] = [];
    if (params.limit) {
      query.push(`limit=${encodeURIComponent(String(params.limit))}`);
    }
    if (params.cursor) {
      query.push(`cursor=${encodeURIComponent(params.cursor)}`);
    }
    if (params.layout) {
      query.push(`layout=${encodeURIComponent(params.layout)}`);
    }
    const qs = query.length ? '?' + query.join('&') : '';
    return this.httpClient.get<PqsbFeedResponse>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/pqsb${qs}`
    );
  }

  getPqsbTx$(txid: string): Observable<PqsbTxLookupResponse> {
    return this.httpClient.get<PqsbTxLookupResponse>(
      `${this.apiBaseUrl}/api/v1/intelligence/quantum/pqsb/tx/${encodeURIComponent(txid)}`
    );
  }
}
