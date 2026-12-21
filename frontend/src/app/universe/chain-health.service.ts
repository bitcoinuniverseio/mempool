import { Injectable } from '@angular/core';
import { Observable, Subject, catchError, defer, distinctUntilChanged, exhaustMap, map, merge, of, scan, shareReplay, startWith, switchMap, take, timeout, timer } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { UniverseApiService } from './universe-api.service';
import { ChainCapabilityEnvelope, ExplorerChain } from './universe.types';

export interface ChainHealthState {
  capabilities: ChainCapabilityEnvelope[];
  loading: boolean;
  error: string | null;
  /** When the capabilities shown were last fetched successfully; null before the first success. */
  observedAt?: string | null;
  /** True when a refresh failed and the capabilities shown are the retained last-good ones. */
  stale?: boolean;
}

/** A single health poll shared by the picker, dashboards, details and sync notice. */
@Injectable({ providedIn: 'root' })
export class ChainHealthService {
  private readonly refresh$ = new Subject<void>();
  readonly state$: Observable<ChainHealthState>;

  constructor(private api: UniverseApiService, state: StateService) {
    const loading: ChainHealthState = { capabilities: [], loading: true, error: null };
    this.state$ = !state.isBrowser ? of(loading) : defer(() => (state.networkChanged$ ?? of(state.network)).pipe(
      startWith(state.network),
      map(() => state.network || 'mainnet'),
      distinctUntilChanged(),
      // Clear the previous partition immediately, including its pending request.
      switchMap(() => merge(timer(0, 15_000), this.refresh$).pipe(
        // A poll in flight is never cancelled by the next tick: on a slow
        // connection a read longer than the interval would otherwise be
        // cancelled every time and the picker would stay on "Checking".
        exhaustMap(() => this.api.getChains$().pipe(
          take(1),
          timeout(20_000),
          map(capabilities => ({ capabilities, loading: false, error: null, observedAt: new Date().toISOString(), stale: false } as ChainHealthState)),
          catchError(() => of<ChainHealthState>({ capabilities: [], loading: false, error: 'Status refresh failed. Current health is unknown.', stale: true })),
        )),
        // A failed refresh keeps the last successful document and marks it
        // stale, so the page does not turn every reading into "not stated"
        // because one poll failed. The stamped observation age still ages
        // the evidence honestly. exhaustMap above runs one read at a time,
        // and the outer switchMap drops a read from a previous network, so no
        // older answer can replace a newer one.
        scan((previous: ChainHealthState, next: ChainHealthState): ChainHealthState => next.error && previous.capabilities.length
          ? { ...next, capabilities: previous.capabilities, observedAt: previous.observedAt ?? null }
          : next, loading),
        startWith(loading),
      )),
    )).pipe(shareReplay({ bufferSize: 1, refCount: true }));
  }

  capability$(chain: ExplorerChain): Observable<ChainCapabilityEnvelope | null> {
    return this.state$.pipe(map(state => state.capabilities.find(row => row.chain === chain) ?? null));
  }

  retry(): void {this.refresh$.next();}
}
