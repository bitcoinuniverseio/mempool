import { readFileSync } from 'node:fs';
import { Router } from '@angular/router';
import { Subject, firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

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
import { ChainDashboardService } from './chain-dashboard.service';
import type { ChainDashboardView, ChainExplorerPayload } from '@app/universe/universe.types';

const template = readFileSync(
  new URL('./chain-dashboard.component.html', import.meta.url),
  'utf8'
);

describe('chain dashboard template', () => {
  it('opens with the chain logo and name, then the block timeline', () => {
    const hero = template.indexOf('class="cd-hero"');
    const timeline = template.indexOf('class="panel timeline-panel"');

    expect(hero).toBeGreaterThan(-1);
    expect(template).toContain("'/resources/universe/chains/' + chain + '.png'");
    expect(timeline).toBeGreaterThan(hero);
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

describe('chain dashboard resilience', () => {
  it('renders dashboard immediately when dashboard$ emits without blocking on pending$ or capability$', async () => {
    const neverPending$ = new Subject<never>();
    const neverCapability$ = new Subject<never>();
    const sampleView = {
      schemaVersion: 'universe-chain-dashboard-v1',
      chain: 'zcash',
      network: 'mainnet',
      observedAt: '2026-12-20T08:00:00.000Z',
      tip: { heightAtomic: '3696050', blockHash: '0'.repeat(64), observedAt: '2026-12-20T08:00:00.000Z' },
      recentBlocks: { schemaVersion: 'universe-recent-blocks-v1', chain: 'zcash', network: 'mainnet', blocks: [] },
      buckets: null,
      fees: null,
      mining: null,
      mempool: null,
      subsystems: [],
    } as unknown as ChainDashboardView;

    const data = {
      dashboard$: vi.fn(() => of({ view: sampleView, error: null, stale: false })),
      pending$: vi.fn(() => neverPending$),
      capability$: vi.fn(() => neverCapability$),
    } as unknown as ChainDashboardService;
    const seo = { setTitle: vi.fn(), setDescription: vi.fn() };
    const state = { network: '', env: {} };

    const comp = new ChainDashboardComponent(
      { url: '/dogecoin' } as unknown as Router,
      data,
      seo as unknown as SeoService,
      state as unknown as StateService,
    );
    expect(comp.chain).toBe('dogecoin');
    comp.ngOnInit();

    const vm = await firstValueFrom(comp.vm$);
    expect(vm.view).toBe(sampleView);
    expect(vm.viewError).toBeNull();
    expect(vm.pendingPayload).toBeNull();
  });

  it('does not cancel an in-flight dashboard request when live websocket frames arrive', async () => {
    const live$ = new Subject<unknown>();
    const firstResponse$ = new Subject<ChainDashboardView>();
    const getChainDashboard$ = vi.fn(() => firstResponse$.asObservable());
    const service = new ChainDashboardService(
      {
        getChainDashboard$,
        getChainMempool$: vi.fn(() => of({} as unknown as ChainExplorerPayload)),
      } as unknown as UniverseApiService,
      { stream$: vi.fn(() => live$.asObservable()) } as unknown as UniverseWebsocketService,
      { capability$: vi.fn(() => of(null)) } as unknown as ChainHealthService,
    );

    const received: unknown[] = [];
    const sub = service.dashboard$('zcash').subscribe((value) => received.push(value));

    live$.next({ channel: 'chain-status' });
    live$.next({ channel: 'mempool-snapshot' });
    expect(getChainDashboard$).toHaveBeenCalledTimes(1);

    const view = { chain: 'zcash', network: 'mainnet' } as unknown as ChainDashboardView;
    firstResponse$.next(view);
    firstResponse$.complete();
    expect(received).toEqual([{ view, error: null, stale: false }]);
    sub.unsubscribe();
  });
});
