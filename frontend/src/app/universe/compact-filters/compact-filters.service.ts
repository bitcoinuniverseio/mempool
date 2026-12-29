import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { StateService } from '@app/services/state.service';

/** The three shapes below repeat what the server sends. */
export interface CompactFilterProvider {
  provider_id: string;
  endpoint: string;
  peer_address: string;
  supports_compact_filters: boolean;
  has_conflicting_headers: boolean;
  tip_height: number;
  filter_tip_height: number;
  response_latency_ms: number;
  software_version: string;
  last_observed_at: string;
}

export interface CompactFilterOverview {
  total_providers: number;
  healthy_providers: number;
  filter_tip_height: number;
  total_checkpoints: number;
  providers: CompactFilterProvider[];
}

export interface CompactFilterVerification {
  verification_id: string;
  start_height: number;
  end_height: number;
  total_blocks: number;
  checked_providers: string[];
  all_agree: boolean;
  conflicts_found: number;
  status: 'completed' | 'in_progress' | 'discrepancy_detected';
}

@Injectable({
  providedIn: 'root',
})
export class CompactFiltersApiService {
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

  getOverview$(): Observable<CompactFilterOverview> {
    return this.httpClient.get<CompactFilterOverview>(
      `${this.apiBaseUrl}/api/v1/intelligence/compact-filters/overview`
    );
  }

  getProviders$(): Observable<CompactFilterProvider[]> {
    return this.httpClient.get<CompactFilterProvider[]>(
      `${this.apiBaseUrl}/api/v1/intelligence/compact-filters/providers`
    );
  }

  getProviderById$(providerId: string): Observable<CompactFilterProvider> {
    return this.httpClient.get<CompactFilterProvider>(
      `${this.apiBaseUrl}/api/v1/intelligence/compact-filters/providers/${encodeURIComponent(providerId)}`
    );
  }

  getBlockFilter$(blockHash: string, network = 'main'): Observable<any> {
    return this.httpClient.get<any>(
      `${this.apiBaseUrl}/api/v1/intelligence/compact-filters/blocks/${encodeURIComponent(blockHash)}?network=${encodeURIComponent(network)}`
    );
  }

  getRanges$(start: number, end: number, network: string): Observable<any> {
    return this.httpClient.get(`${this.apiBaseUrl}/api/v1/intelligence/compact-filters/ranges?start=${start}&end=${end}&network=${encodeURIComponent(network)}`);
  }

  executeVerification$(req: { start_height: number; end_height: number; providers: string[] }): Observable<CompactFilterVerification> {
    return this.httpClient.post<CompactFilterVerification>(
      `${this.apiBaseUrl}/api/v1/intelligence/compact-filters/verifications`,
      req
    );
  }
}
