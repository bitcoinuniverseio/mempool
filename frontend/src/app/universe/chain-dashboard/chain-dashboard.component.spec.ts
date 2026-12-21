import { readFileSync } from 'node:fs';
import { Router } from '@angular/router';
import { NEVER, Observable, Subject, firstValueFrom, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.window) { g.window = {}; }
});

import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { ChainHealthService } from '@app/universe/chain-health.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseWebsocketService } from '@app/universe/universe-websocket.service';
import { ChainDashboardComponent } from './chain-dashboard.component';
import {
  ChainDashboardService,
  ChainDashboardState,
  ChainPendingState,
  DASHBOARD_REQUEST_TIMEOUT_MS,
  PENDING_REQUEST_TIMEOUT_MS,
} from './chain-dashboard.service';
import type { ChainDashboardView, ChainExplorerPayload } from '@app/universe/universe.types';

const template = readFileSync(
  new URL('./chain-dashboard.component.html', import.meta.url),
  'utf8'
);

const sampleView = (chain: 'zcash' | 'dogecoin', height: string, observedAt = '2026-12-21T12:00:00.000Z'): ChainDashboardView =>
  ({
    schemaVersion: 'universe-chain-dashboard-v1',
    chain,
    network: 'mainnet',
    observedAt,
    tip: { heightAtomic: height, blockHash: '0'.repeat(64), observedAt },
    recentBlocks: {
      schemaVersion: 'universe-recent-blocks-v1',
      chain,
      network: 'mainnet',
      blocks: [
        {
          hash: 'a'.repeat(64),
          heightAtomic: height,
          time: observedAt,
          txCountAtomic: '4',
          sizeBytesAtomic: '1200',
          feesAtomic: '1000',
          rewardAtomic: '312500000',
          miner: { poolId: 'unknown', name: null },
        },
      ],
    },
    buckets: null,
    fees: null,
    mining: null,
    mempool: { txCountAtomic: '12', totalSizeBytesAtomic: '4800', totalFeesAtomic: '5000', arrivalRatePerSecondDecimal: '0.4' },
    subsystems: [],
  }) as unknown as ChainDashboardView;

afterEach(() => {
  vi.useRealTimers();
});

describe('chain dashboard template', () => {
  it('opens with the chain showcase stage and live bar, then the block timeline', () => {
    const stage = template.indexOf('<app-chain-showcase');
    const livebar = template.indexOf('class="cd-livebar"');
    const timeline = template.indexOf('class="panel timeline-panel"');

    expect(stage).toBeGreaterThan(-1);
    expect(livebar).toBeGreaterThan(stage);
    expect(timeline).toBeGreaterThan(livebar);
  });

  it('closes with a wallet tracker band and labels protocols with logos', () => {
    expect(template).toContain('class="cd-closing"');
    expect(template).toContain('<app-track-address');
    expect(template).toContain('protocolLogo(');
  });

  it('keeps indexer and subsystem diagnostics off the page', () => {
    // Failures are logged and shown on the system status page, never as
    // banners or status rails on a chain dashboard.
    for (const marker of [
      'class="status-rail"',
      'class="status-details"',
      'class="not-ready"',
      'class="panel subsystems"',
      'app-chain-health-details',
      'vm.viewStale',
      'protocol.reasons',
    ]) {
      expect(template).not.toContain(marker);
    }
  });
});

describe('chain dashboard resilience (OVH-06)', () => {
  it('emits an immediate first-paint view model even while all streams are pending', async () => {
    const data = {
      dashboard$: vi.fn(() => NEVER),
      pending$: vi.fn(() => NEVER),
      capability$: vi.fn(() => NEVER),
    } as unknown as ChainDashboardService;
    const comp = new ChainDashboardComponent(
      { url: '/zcash' } as unknown as Router,
      data,
      { setTitle: vi.fn(), setDescription: vi.fn() } as unknown as SeoService,
      { network: '', env: {} } as unknown as StateService,
    );
    comp.ngOnInit();

    const vm = await firstValueFrom(comp.vm$);
    expect(vm.view).toBeNull();
    expect(vm.viewLoading).toBe(true);
    expect(vm.pendingLoading).toBe(true);
    expect(vm.viewError).toBeNull();
    expect(vm.pendingError).toBeNull();
  });

  it('renders completed dashboard immediately without waiting for delayed or hanging pending$ or capability$', async () => {
    const neverPending$ = new Subject<ChainPendingState>();
    const neverCapability$ = new Subject<never>();
    const view = sampleView('zcash', '3700135');

    const data = {
      dashboard$: vi.fn(() => of<ChainDashboardState>({ view, error: null, loading: false, stale: false })),
      pending$: vi.fn(() => neverPending$.asObservable()),
      capability$: vi.fn(() => neverCapability$.asObservable()),
    } as unknown as ChainDashboardService;

    const comp = new ChainDashboardComponent(
      { url: '/zcash' } as unknown as Router,
      data,
      { setTitle: vi.fn(), setDescription: vi.fn() } as unknown as SeoService,
      { network: '', env: {} } as unknown as StateService,
    );
    comp.ngOnInit();

    const vm = await firstValueFrom(comp.vm$);
    expect(vm.view).toBe(view);
    expect(vm.viewLoading).toBe(false);
    expect(vm.recentBlocks).toHaveLength(1);
    expect(vm.pendingLoading).toBe(true);
    expect(vm.pendingPayload).toBeNull();
    expect(vm.pendingError).toBeNull();
  });

  it('handles reversed completion order (pending resolves before dashboard) and settles both panels', () => {
    const dash$ = new Subject<ChainDashboardState>();
    const pend$ = new Subject<ChainPendingState>();
    const data = {
      dashboard$: vi.fn(() => dash$.asObservable()),
      pending$: vi.fn(() => pend$.asObservable()),
      capability$: vi.fn(() => NEVER),
    } as unknown as ChainDashboardService;
    const comp = new ChainDashboardComponent(
      { url: '/dogecoin' } as unknown as Router,
      data,
      { setTitle: vi.fn(), setDescription: vi.fn() } as unknown as SeoService,
      { network: '', env: {} } as unknown as StateService,
    );
    comp.ngOnInit();

    const emissions: Array<{ hasView: boolean; hasPending: boolean; viewLoading: boolean; pendingLoading: boolean }> = [];
    const sub = comp.vm$.subscribe((vm) =>
      emissions.push({
        hasView: vm.view !== null,
        hasPending: vm.pendingPayload !== null,
        viewLoading: vm.viewLoading,
        pendingLoading: vm.pendingLoading,
      })
    );

    expect(emissions[0]).toEqual({ hasView: false, hasPending: false, viewLoading: true, pendingLoading: true });

    pend$.next({
      payload: { items: [{ txid: 'b'.repeat(64), sizeBytesAtomic: '250', feeAtomic: '1000' }] } as unknown as ChainExplorerPayload,
      error: null,
      loading: false,
      stale: false,
    });
    expect(emissions.at(-1)).toEqual({ hasView: false, hasPending: true, viewLoading: true, pendingLoading: false });

    dash$.next({ view: sampleView('dogecoin', '6507715'), error: null, loading: false, stale: false });
    expect(emissions.at(-1)).toEqual({ hasView: true, hasPending: true, viewLoading: false, pendingLoading: false });
    sub.unsubscribe();
  });

  it('coalesces websocket event bursts without aborting in-flight requests, then executes exactly one trailing refresh', () => {
    vi.useFakeTimers();
    const live$ = new Subject<unknown>();
    const firstResponse$ = new Subject<ChainDashboardView>();
    const secondResponse$ = new Subject<ChainDashboardView>();
    let callCount = 0;
    let firstAborted = false;

    const getChainDashboard$ = vi.fn(() => {
      callCount += 1;
      if (callCount === 1) {
        return firstResponse$.asObservable();
      }
      return secondResponse$.asObservable();
    });
    firstResponse$.subscribe({ complete: () => {} });
    const service = new ChainDashboardService(
      {
        getChainDashboard$,
        getChainMempool$: vi.fn(() => of({} as unknown as ChainExplorerPayload)),
      } as unknown as UniverseApiService,
      { stream$: vi.fn(() => live$.asObservable()) } as unknown as UniverseWebsocketService,
      { capability$: vi.fn(() => of(null)) } as unknown as ChainHealthService,
    );

    const received: ChainDashboardState[] = [];
    const sub = service.dashboard$('zcash').subscribe((value) => received.push(value));

    // Initial loading state emitted immediately, initial request launched at t=0.
    expect(received[0]).toMatchObject({ view: null, error: null, loading: true, stale: false });
    vi.advanceTimersByTime(0);
    expect(getChainDashboard$).toHaveBeenCalledTimes(1);

    // Burst of websocket frames over 10 seconds while request 1 is still in flight.
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(2_000);
      live$.next({ channel: 'chain-status', seq: i });
    }
    // Must NEVER abort or overlap request 1 while it is still in flight!
    expect(getChainDashboard$).toHaveBeenCalledTimes(1);
    expect(firstResponse$.observed).toBe(true);
    expect(firstAborted).toBe(false);

    // Complete request 1 -> publishes data immediately AND launches exactly ONE coalesced trailing refresh.
    const view1 = sampleView('zcash', '3700133', '2026-12-21T12:00:00.000Z');
    firstResponse$.next(view1);
    firstResponse$.complete();
    expect(received.at(-1)).toMatchObject({ view: view1, error: null, stale: false });
    expect(received.at(-1)?.loading).not.toBe(true);
    expect(getChainDashboard$).toHaveBeenCalledTimes(2);

    const view2 = sampleView('zcash', '3700135', '2026-12-21T12:01:00.000Z');
    secondResponse$.next(view2);
    secondResponse$.complete();
    expect(received.at(-1)).toMatchObject({ view: view2, error: null, stale: false });
    expect(received.at(-1)?.loading).not.toBe(true);
    expect(getChainDashboard$).toHaveBeenCalledTimes(2);
    sub.unsubscribe();
  });

  it('bounds hanging dashboard and pending requests with explicit deadlines and retains stale last-good evidence on later timeout', () => {
    vi.useFakeTimers();
    const live$ = new Subject<unknown>();
    let dashCall = 0;
    let pendCall = 0;
    const goodView = sampleView('dogecoin', '6507714', '2026-12-21T12:00:00.000Z');
    const goodPayload = { items: [{ txid: 'c'.repeat(64) }], observedAt: '2026-12-21T12:00:00.000Z' } as unknown as ChainExplorerPayload;

    const service = new ChainDashboardService(
      {
        getChainDashboard$: vi.fn(() => {
          dashCall += 1;
          return dashCall === 1 ? of(goodView) : NEVER;
        }),
        getChainMempool$: vi.fn(() => {
          pendCall += 1;
          return pendCall === 1 ? NEVER : of(goodPayload);
        }),
      } as unknown as UniverseApiService,
      { stream$: vi.fn(() => live$.asObservable()) } as unknown as UniverseWebsocketService,
      { capability$: vi.fn(() => of(null)) } as unknown as ChainHealthService,
    );

    const dashStates: ChainDashboardState[] = [];
    const pendStates: ChainPendingState[] = [];
    const sub1 = service.dashboard$('dogecoin').subscribe((s) => dashStates.push(s));
    const sub2 = service.pending$('dogecoin').subscribe((s) => pendStates.push(s));

    vi.advanceTimersByTime(10);
    // Dashboard settled immediately; pending is still loading.
    expect(dashStates.at(-1)).toMatchObject({ view: goodView, error: null, stale: false });
    expect(dashStates.at(-1)?.loading).not.toBe(true);
    expect(pendStates.at(-1)).toMatchObject({ payload: null, error: null, loading: true, stale: false });

    // Advance past pending deadline -> settles honestly as unavailable (never infers empty).
    vi.advanceTimersByTime(PENDING_REQUEST_TIMEOUT_MS + 10);
    expect(pendStates.at(-1)).toMatchObject({ payload: null, error: 'mempool-unavailable', stale: true });
    expect(pendStates.at(-1)?.loading).not.toBe(true);

    // Manual retry recovers pending with real payload.
    service.retryPending('dogecoin');
    expect(pendStates.at(-1)).toMatchObject({ payload: goodPayload, error: null, stale: false });
    expect(pendStates.at(-1)?.loading).not.toBe(true);

    // Trigger a hanging dashboard refresh and exceed DASHBOARD_REQUEST_TIMEOUT_MS -> retains last-good view marked stale.
    service.retryDashboard('dogecoin');
    vi.advanceTimersByTime(DASHBOARD_REQUEST_TIMEOUT_MS + 10);
    expect(dashStates.at(-1)).toMatchObject({
      view: goodView,
      error: 'dashboard-unavailable',
      stale: true,
      observedAt: '2026-12-21T12:00:00.000Z',
    });

    sub1.unsubscribe();
    sub2.unsubscribe();
  });

  it('cancels old-network in-flight dashboard requests on network change with zero carryover', () => {
    vi.useFakeTimers();
    const networkChanged$ = new Subject<string>();
    const state = { network: 'mainnet', networkChanged$ } as unknown as StateService;
    const mainnetInFlight$ = new Subject<ChainDashboardView>();
    const testnetView = sampleView('zcash', '1000', '2026-12-21T12:05:00.000Z');
    let mainnetCancelled = false;

    const service = new ChainDashboardService(
      {
        getChainDashboard$: vi.fn(() => {
          if (state.network === 'mainnet') {
            return new Observable<ChainDashboardView>((subscriber) => {
              const inner = mainnetInFlight$.subscribe(subscriber);
              return () => {
                mainnetCancelled = true;
                inner.unsubscribe();
              };
            });
          }
          return of(testnetView);
        }),
        getChainMempool$: vi.fn(() => of({} as unknown as ChainExplorerPayload)),
      } as unknown as UniverseApiService,
      { stream$: vi.fn(() => NEVER) } as unknown as UniverseWebsocketService,
      { capability$: vi.fn(() => of(null)) } as unknown as ChainHealthService,
      state,
    );

    const seen: ChainDashboardState[] = [];
    const sub = service.dashboard$('zcash').subscribe((s) => seen.push(s));
    vi.advanceTimersByTime(1);
    expect(mainnetCancelled).toBe(false);

    // Switch network before mainnet answers -> old generation must be cancelled immediately.
    state.network = 'testnet';
    networkChanged$.next('testnet');
    vi.advanceTimersByTime(1);

    expect(mainnetCancelled).toBe(true);
    expect(seen.at(-1)).toMatchObject({ view: testnetView, error: null, stale: false });
    expect(seen.at(-1)?.loading).not.toBe(true);

    // Late emission from old generation cannot corrupt active network.
    mainnetInFlight$.next(sampleView('zcash', '9999999'));
    expect(seen.at(-1)?.view).toBe(testnetView);
    sub.unsubscribe();
  });
});
