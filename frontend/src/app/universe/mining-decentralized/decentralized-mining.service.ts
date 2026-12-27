import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { StateService } from '@app/services/state.service';

/** The server's own shape (mining-decentralized.models.ts). */
export interface MiningShare {
  share_id: string;
  protocol_id: 'datum_gateway' | 'p2pool_v2' | 'braidpool';
  height: number;
  parent_share_ids: string[];
  miner_payout_script: string;
  difficulty: number;
  template_id: string;
  states: string[];
  is_valid: boolean;
  mined_at: string;
}

export interface DecentralizedMiningOverview {
  total_active_sources: number;
  total_observed_shares: number;
  recent_shares: MiningShare[];
}

export interface TemplateComparison {
  height: number;
  shared_txs_count: number;
  exclusive_txs_a_count: number;
  exclusive_txs_b_count: number;
  similarity_ratio: number;
}

export interface PoolWeek { blockCount: number; pools: { name: string; slug: string; blockCount: number }[]; }

@Injectable({
  providedIn: 'root',
})
export class DecentralizedMiningApiService {
  private apiBaseUrl = '';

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

  getOverview$(): Observable<DecentralizedMiningOverview> {
    return this.httpClient.get<DecentralizedMiningOverview>(
      `${this.apiBaseUrl}/api/v1/intelligence/mining/decentralized/overview`
    );
  }

  /** Which pool found the blocks of the last seven days. */
  getPoolWeek$(): Observable<PoolWeek> {
    const network = this.stateService.network;
    return this.httpClient.get<PoolWeek>(`${this.apiBaseUrl}${network && network !== 'mainnet' ? '/' + network : ''}/api/v1/mining/pools/1w`);
  }

  getShares$(): Observable<MiningShare[]> {
    return this.httpClient.get<MiningShare[]>(`${this.apiBaseUrl}/api/v1/intelligence/mining/decentralized/shares`);
  }

  getShareById$(shareId: string): Observable<MiningShare> {
    return this.httpClient.get<MiningShare>(
      `${this.apiBaseUrl}/api/v1/intelligence/mining/decentralized/shares/${encodeURIComponent(shareId)}`
    );
  }

  getTemplateComparison$(): Observable<TemplateComparison> {
    return this.httpClient.get<TemplateComparison>(
      `${this.apiBaseUrl}/api/v1/intelligence/mining/decentralized/compare`
    );
  }
}
