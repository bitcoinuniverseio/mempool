import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { ABSP_CHAIN, AbspEvent, AbspEvidence, AbspHolder, AbspReceipt, AbspToken, checkedEvidence, checkedToken, DBTC_LAUNCH, liveEvidence } from './absp';

const WAIT_MS = 20_000;
export interface TokenPage { readonly evidence: AbspEvidence; readonly tokens: AbspToken[]; readonly total: number; readonly nextCursor: string | null }
export interface Page<T> { readonly rows: T[]; readonly total: number | null; readonly nextCursor: string | null }
export type AbspView = 'all' | 'upcoming' | 'archived';

@Injectable({ providedIn: 'root' })
export class AbspApiService {
  private readonly base: string;

  constructor(private http: HttpClient, state: StateService) {
    this.base = (state.isBrowser ? '' : `${state.env.NGINX_PROTOCOL}://${state.env.NGINX_HOSTNAME}:${state.env.NGINX_PORT}`) + '/api/v1/universe/absp/';
  }

  tokens$(view: AbspView, cursor: string | null = null): Observable<TokenPage> {
    return this.read('tokens', { view, limit: '24' }, cursor).pipe(map((body) => {
      // An empty list counts only when the answer also says there are none.
      if (!Array.isArray(body.tokens) || !Number.isSafeInteger(body.total) || (!body.tokens.length && body.total !== 0 && !cursor)) { throw new Error('Not a whole list.'); }
      return { evidence: checkedEvidence(body.evidence), tokens: body.tokens.map((token: unknown) => checkedToken(token)), total: body.total, nextCursor: body.nextCursor ?? null };
    }));
  }

  token$(address: string): Observable<{ evidence: AbspEvidence; token: AbspToken }> {
    return this.read(`tokens/${address}`).pipe(map((body) => ({ evidence: checkedEvidence(body.evidence), token: checkedToken(body.token, address) })));
  }

  /** Every contract with this name or symbol. Symbols are not unique, so none is picked. */
  named$(name: string): Observable<{ evidence: AbspEvidence; tokens: AbspToken[]; complete: boolean }> {
    return this.read('resolve', { q: name }).pipe(map((body) => {
      if (body.kind !== 'token' || !Array.isArray(body.tokens) || !body.tokens.length) { throw new Error('Not a list of tokens.'); }
      return { evidence: checkedEvidence(body.evidence), tokens: body.tokens.map((token: unknown) => checkedToken(token)), complete: body.complete === true };
    }));
  }

  holders$(address: string, cursor: string | null): Observable<Page<AbspHolder>> {
    return this.read(`tokens/${address}/holders`, { limit: '10' }, cursor).pipe(map((body) => ({ rows: this.rows(body, address, body.holders), total: body.total ?? null, nextCursor: body.nextCursor ?? null })));
  }

  activity$(address: string, cursor: string | null): Observable<Page<AbspEvent>> {
    return this.read(`tokens/${address}/activity`, { limit: '10' }, cursor).pipe(map((body) => ({ rows: this.rows(body, address, body.events), total: null, nextCursor: body.nextCursor ?? null })));
  }

  receipt$(hash: string, cursor: string | null = null): Observable<AbspReceipt> {
    return this.read(`transactions/${hash}`, {}, cursor).pipe(map((body) => {
      if (body.transactionHash !== hash || !Array.isArray(body.events) || !['indexed', 'deployment-record'].includes(body.status)) { throw new Error('Not the receipt that was asked for.'); }
      // Only the launch is a fixed record. Every other receipt has to come from the running index.
      if (body.status === 'deployment-record') { if (hash !== DBTC_LAUNCH) { throw new Error('Not the launch.'); } checkedEvidence(body.evidence); } else { liveEvidence(body.evidence); }
      if (typeof body.blockHeightAtomic !== 'string' || (body.status === 'indexed' && !body.events.length)) { throw new Error('An empty receipt is not a receipt.'); }
      return { ...body, nextCursor: body.nextCursor ?? null };
    }));
  }

  private rows<T>(body: any, address: string, rows: T[]): T[] {
    if (body.token !== `${ABSP_CHAIN}:${address.toLowerCase()}` || !Array.isArray(rows)) { throw new Error('Not the token that was asked for.'); }
    liveEvidence(body.evidence);
    return rows;
  }

  private read(path: string, query: Record<string, string> = {}, cursor: string | null = null): Observable<any> {
    return this.http.get<any>(this.base + path, { params: new HttpParams({ fromObject: cursor ? { ...query, cursor } : query }) }).pipe(timeout(WAIT_MS));
  }
}
