import { ChainHealthService } from '../chain-health.service';
import { Injectable, Optional } from '@angular/core';
import {
  Observable,
  Subject,
  catchError,
  concat,
  distinctUntilChanged,
  map,
  merge,
  of,
  scan,
  shareReplay,
  startWith,
  switchMap,
  take,
  throttleTime,
  timeout,
  timer,
} from 'rxjs';
import { StateService } from '@app/services/state.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { isChainNetworkUnavailable } from '@app/universe/chain-network';
import { UniverseWebsocketService } from '@app/universe/universe-websocket.service';
import {
  ChainCapabilityEnvelope,
  ChainDashboardView,
  ChainExplorerPayload,
  ExplorerChain,
} from '@app/universe/universe.types';
import { coalescedRefresh, withImmediateFallback } from './coalesced-refresh';

/**
 * 'dashboard-unavailable' is the source failing to answer; 'network-not-offered'
 * is the overlay's typed refusal (`<chain>-network-unavailable`) because the
 * dashboard, mining and fee statistics are offered for mainnet only and the
 * frontend is bound to another network of the chain. The two must never be
 * rendered as the same thing: the second is not an outage.
 */
export type ChainDashboardError = 'dashboard-unavailable' | 'network-not-offered' | 'network-config-invalid';

export interface ChainDashboardState {
  readonly view: ChainDashboardView | null;
  readonly error: ChainDashboardError | null;
  /** True before the first response or error settles for the active generation. */
  readonly loading?: boolean;
  /** True when the view is the retained last-good one after a failed refresh. */
  readonly stale?: boolean;
  /** ISO timestamp of the last verified dashboard response. */
  readonly observedAt?: string | null;
}

export interface ChainPendingState {
  readonly payload: ChainExplorerPayload | null;
  readonly error: string | null;
  /** True before the first response or error settles for the active generation. */
  readonly loading?: boolean;
  /** True when the payload is the retained last-good one after a failed refresh. */
  readonly stale?: boolean;
  /** ISO timestamp of the last verified pending response. */
  readonly observedAt?: string | null;
}

/** The overlay's typed refusal for a scope the statistics are not offered on. */
export function isNetworkNotOffered(failure: unknown): boolean {
  const body = (failure as { error?: unknown } | null)?.error;
  const message = typeof body === 'string' ? body : (body as { message?: unknown } | null)?.message;
  return typeof message === 'string' && /-network-unavailable$/.test(message);
}

/** How often the page re-reads when no live event arrives first. */
const POLL_MS = 15_000;
/** Hard per-request ceiling for aggregate dashboard reads. */
export const DASHBOARD_REQUEST_TIMEOUT_MS = 20_000;
/** Alias retained for #231 polling specs and consumers. */
export const CHAIN_READ_TIMEOUT_MS = DASHBOARD_REQUEST_TIMEOUT_MS;
/** Hard per-request ceiling for pending mempool reads so slow mempools settle before the next poll. */
export const PENDING_REQUEST_TIMEOUT_MS = 12_000;

/**
 * One data feed per chain, shared by every widget on the page. The
 * dashboard, the timeline, the fee panel, and the lens all subscribe to
 * the same replayed stream, so adding a widget never adds a polling loop.
 *
 * Same-chain refresh triggers (timer + websocket bursts + manual retries)
 * are coalesced without aborting an in-flight read, while a network change
 * cancels the old generation immediately and resets retained state.
 */
@Injectable({ providedIn: 'root' })
export class ChainDashboardService {
  private readonly dashboards = new Map<string, Observable<ChainDashboardState>>();
  private readonly pending = new Map<string, Observable<ChainPendingState>>();
  private readonly dashboardRetries = new Map<string, Subject<void>>();
  private readonly pendingRetries = new Map<string, Subject<void>>();

  constructor(
    private readonly api: UniverseApiService,
    private readonly live: UniverseWebsocketService,
    private readonly health: ChainHealthService,
    @Optional() private readonly state?: StateService,
  ) {}

  private networkPartition$(): Observable<string> {
    if (!this.state) {
      return of('mainnet');
    }
    const source$ = this.state.networkChanged$ ?? of(this.state.network);
    return source$.pipe(
      startWith(this.state.network),
      map(() => this.state?.network || 'mainnet'),
      distinctUntilChanged(),
    );
  }

  private retrySubject(mapRef: Map<string, Subject<void>>, chain: string): Subject<void> {
    let subj = mapRef.get(chain);
    if (!subj) {
      subj = new Subject<void>();
      mapRef.set(chain, subj);
    }
    return subj;
  }

  retryDashboard(chain: Exclude<ExplorerChain, 'bitcoin'>): void {
    this.retrySubject(this.dashboardRetries, chain).next();
  }

  retryPending(chain: Exclude<ExplorerChain, 'bitcoin'>): void {
    this.retrySubject(this.pendingRetries, chain).next();
  }

  retry(chain: Exclude<ExplorerChain, 'bitcoin'>): void {
    this.retryDashboard(chain);
    this.retryPending(chain);
    this.health.retry?.();
  }

  dashboard$(
    chain: Exclude<ExplorerChain, 'bitcoin'>
  ): Observable<ChainDashboardState> {
    let stream = this.dashboards.get(chain);
    if (!stream) {
      const initial: ChainDashboardState = {
        view: null,
        error: null,
        loading: true,
        stale: false,
      };
      const manualRetry$ = this.retrySubject(this.dashboardRetries, chain);
      stream = this.networkPartition$().pipe(
        switchMap(() =>
          withImmediateFallback(
            this.refreshing$(chain, manualRetry$, () =>
              this.api.getChainDashboard$(chain).pipe(
                take(1),
                timeout({ first: DASHBOARD_REQUEST_TIMEOUT_MS }),
                map((view): ChainDashboardState => ({
                  view,
                  error: null,
                  stale: false,
                  ...(view?.observedAt ? { observedAt: view.observedAt } : {}),
                })),
                catchError((failure: unknown) =>
                  of<ChainDashboardState>({
                    view: null,
                    error: isChainNetworkUnavailable(failure)
                      ? 'network-config-invalid'
                      : isNetworkNotOffered(failure)
                        ? 'network-not-offered'
                        : 'dashboard-unavailable',
                    stale: true,
                  })
                )
              )
            ).pipe(
              // Keep the last good view through a failed poll, marked stale, so
              // the page keeps its evidence and its observation time instead of
              // going blank.
              scan(
                (previous: ChainDashboardState, next: ChainDashboardState): ChainDashboardState =>
                  next.error && previous.view
                    ? {
                        ...next,
                        view: previous.view,
                        ...(previous.observedAt ?? previous.view.observedAt
                          ? { observedAt: previous.observedAt ?? previous.view.observedAt }
                          : {}),
                      }
                    : next,
                { view: null, error: null }
              ),
            ),
            initial,
          )
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.dashboards.set(chain, stream);
    }
    return stream;
  }

  capability$(
    chain: Exclude<ExplorerChain, 'bitcoin'>
  ): Observable<ChainCapabilityEnvelope | null> {
    return this.health.capability$(chain);
  }

  pending$(
    chain: Exclude<ExplorerChain, 'bitcoin'>
  ): Observable<ChainPendingState> {
    let stream = this.pending.get(chain);
    if (!stream) {
      const initial: ChainPendingState = {
        payload: null,
        error: null,
        loading: true,
        stale: false,
      };
      const manualRetry$ = this.retrySubject(this.pendingRetries, chain);
      stream = this.networkPartition$().pipe(
        switchMap(() =>
          withImmediateFallback(
            this.refreshing$(chain, manualRetry$, () =>
              this.api.getChainMempool$(chain, 400).pipe(
                take(1),
                timeout({ first: PENDING_REQUEST_TIMEOUT_MS }),
                map((payload): ChainPendingState => ({
                  payload,
                  error: null,
                  stale: false,
                  observedAt: typeof payload?.observedAt === 'string'
                    ? payload.observedAt
                    : new Date().toISOString(),
                })),
                catchError(() =>
                  of<ChainPendingState>({
                    payload: null,
                    error: 'mempool-unavailable',
                    stale: true,
                  })
                )
              )
            ).pipe(
              scan(
                (previous: ChainPendingState, next: ChainPendingState): ChainPendingState =>
                  next.error && previous.payload
                    ? {
                        ...next,
                        payload: previous.payload,
                        ...(previous.observedAt ? { observedAt: previous.observedAt } : {}),
                      }
                    : next,
                { payload: null, error: null }
              ),
            ),
            initial,
          )
        ),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.pending.set(chain, stream);
    }
    return stream;
  }

  private refreshing$<T>(
    chain: Exclude<ExplorerChain, 'bitcoin'>,
    manualRetry$: Observable<void>,
    request: () => Observable<T>
  ): Observable<T> {
    const throttledLive$ = this.live.stream$(chain).pipe(
      throttleTime(3000, undefined, { leading: true, trailing: true }),
    );
    const trailingTriggers$ = merge(throttledLive$, manualRetry$);
    const pollTrigger$ = concat(of(0), timer(POLL_MS, POLL_MS));
    return coalescedRefresh(trailingTriggers$, request, pollTrigger$);
  }
}
