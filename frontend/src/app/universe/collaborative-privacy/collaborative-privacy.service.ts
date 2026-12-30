import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, startWith, distinctUntilChanged } from 'rxjs';
import { StateService } from '@app/services/state.service';

/** The shapes below repeat what the server sends, with the network it answers for. */
export interface CollaborativeRound {
  round_id: string;
  network: string;
  protocol: string;
  phase: 'input_registration' | 'connection_confirmation' | 'output_registration' | 'signing' | 'ended';
  input_count: number;
  output_count: number;
  registered_amount_sats: number;
  mining_fee_sats: number;
  coordinator_fee_sats: number;
  effective_anonymity_set_min: number;
  final_txid?: string;
  classification: string;
  started_at_utc: string;
  completed_at_utc?: string;
}

export interface CollaborativeOverview {
  active_coordinators_count: number;
  observed_rounds_24h: number;
  recent_rounds: CollaborativeRound[];
}

/**
 * Reads for this surface.
 *
 * Every call returns what the intelligence API returned, or it errors. There
 * is deliberately no fallback value: the revision this replaces answered a
 * failed request with an invented one, and on this surface that included a
 * verification reporting itself verified. A reader who cannot tell a checked
 * result from an unchecked one has nothing.
 */
@Injectable({
  providedIn: 'root',
})
export class CollaborativePrivacyApiService {
  constructor(private http: HttpClient, private state: StateService) {}
  get network(): string { return this.state.network || this.state.env?.ROOT_NETWORK || 'mainnet'; }
  get networkChanged$() { return this.state.networkChanged$.pipe(startWith(this.network),map(() => this.network),distinctUntilChanged()); }
  private get baseUrl(): string { const root=this.state.env?.ROOT_NETWORK || 'mainnet'; return (this.network===root?'':'/'+this.network)+'/api/v1/intelligence/collaborative'; }
  private rows(kind: string): Observable<any[]> { const network=this.network; return this.http.get<any>(`${this.baseUrl}/${kind}`).pipe(map(res=>{ const key=kind==='fidelity-bonds'?'fidelity_bonds':kind; if(!Array.isArray(res?.[key]) || res[key].length>10000) throw new Error('Malformed source response'); if(kind!=='protocols' && res.network!==network) throw new Error('Source network is not bound'); return res[key]; })); }

  public getOverview$(): Observable<CollaborativeOverview> {
    return this.http.get<CollaborativeOverview>(`${this.baseUrl}/overview`);
  }

  public getProtocols$(): Observable<any[]> {
    return this.rows('protocols');
  }

  public getCoordinators$(): Observable<any[]> {
    return this.rows('coordinators');
  }

  public getRounds$(): Observable<any[]> {
    return this.rows('rounds');
  }

  public getRound$(roundId: string): Observable<CollaborativeRound> {
    return this.http.get<CollaborativeRound>(`${this.baseUrl}/rounds/${encodeURIComponent(roundId)}`);
  }

  public getFidelityBonds$(): Observable<any[]> {
    return this.rows('fidelity-bonds');
  }

  public verifyPublicPackage$(payload: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/public-packages/verify`, payload);
  }
}
