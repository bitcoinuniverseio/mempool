import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { StateService } from '@app/services/state.service';

/** The shapes the server sends (backend dlc.models.ts). */
export interface DlcOracle {
  oracle_id: string;
  oracle_public_key: string;
  display_name: string;
  endpoint: string;
  endpoint_type: string;
  protocol_revision: string;
  registration_source: string;
  first_observed_at: string;
  last_observed_at: string;
  last_success_at: string;
  health: 'healthy' | 'degraded' | 'inactive';
  coverage: {
    total_events: number;
    total_attestations: number;
    announced_events: number;
    active_conflicts: number;
  };
}

export interface DlcEvent {
  event_id: string;
  oracle_id: string;
  event_descriptor: { type: 'enumerated' | 'numeric'; outcomes?: string[]; num_digits?: number; unit?: string; min_value?: number; max_value?: number };
  event_maturity_epoch: number;
  maturity_formatted: string;
  nonces: string[];
  announcement_signature: string;
  verified: boolean;
}

export interface DlcAttestation {
  event_id: string;
  outcomes: string[];
  signatures: string[];
  attested_at: string;
  verified: boolean;
  has_conflict: boolean;
}

export interface DlcOverviewAnnouncement {
  event_id: string;
  oracle_id: string;
  event_descriptor?: {
    type: 'enumerated' | 'numeric';
  } | null;
  maturity_formatted: string;
  verified?: boolean;
}

export interface DlcOverview {
  total_oracles: number;
  healthy_oracles: number;
  active_events: number;
  total_attestations: number;
  verified_conflicts: number;
  recent_events: DlcOverviewAnnouncement[];
}

@Injectable({
  providedIn: 'root',
})
export class DlcApiService {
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

  getOverview$(): Observable<DlcOverview> {
    return this.httpClient.get<DlcOverview>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/overview`
    );
  }

  getOracles$(): Observable<DlcOracle[]> {
    return this.httpClient.get<DlcOracle[]>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/oracles`
    );
  }

  getOracleById$(oracleId: string): Observable<DlcOracle> {
    return this.httpClient.get<DlcOracle>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/oracles/${encodeURIComponent(oracleId)}`
    );
  }

  getEvents$(): Observable<DlcEvent[]> {
    return this.httpClient.get<DlcEvent[]>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/events`
    );
  }

  getEventById$(eventId: string): Observable<DlcEvent> {
    return this.httpClient.get<DlcEvent>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/events/${encodeURIComponent(eventId)}`
    );
  }

  getEventAnswers$(eventId: string): Observable<DlcAttestation[]> {
    return this.httpClient.get<DlcAttestation[]>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/events/${encodeURIComponent(eventId)}/attestations`
    );
  }

  verifyContractPackage$(pkg: any): Observable<any> {
    return this.httpClient.post<any>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/contracts/verify`,
      pkg
    );
  }

  verifyAnnouncement$(announcement: unknown): Observable<any> {
    return this.httpClient.post<any>(`${this.apiBaseUrl}/api/v1/intelligence/dlc/announcements/verify`, announcement);
  }

  verifyAttestation$(attestation: unknown): Observable<any> {
    return this.httpClient.post<any>(`${this.apiBaseUrl}/api/v1/intelligence/dlc/attestations/verify`, attestation);
  }

  runSimulation$(sim: any): Observable<any> {
    return this.httpClient.post<any>(
      `${this.apiBaseUrl}/api/v1/intelligence/dlc/simulations`,
      sim
    );
  }
}
