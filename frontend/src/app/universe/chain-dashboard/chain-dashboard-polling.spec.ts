import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEVER, Subject, of, timer, map } from 'rxjs';
import { ChainDashboardService, ChainDashboardState, CHAIN_READ_TIMEOUT_MS } from './chain-dashboard.service';
import { ChainHealthService, ChainHealthState } from '../chain-health.service';
import { ChainDashboardView } from '../universe.types';
import { StateService } from '@app/services/state.service';
import { UniverseApiService } from '../universe-api.service';

const view = (observedAt: string): ChainDashboardView =>
  ({ chain: 'zcash', network: 'mainnet', subsystems: [], observedAt } as unknown as ChainDashboardView);

/**
 * Reported 2026-12-21: /zcash and /dogecoin stayed on their title. Live events
 * arrive every few seconds and each one cancelled the dashboard read in
 * flight, so on a connection where a read takes longer than that the page
 * never received an answer.
 */
describe('chain dashboard reads on a slow connection', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lets a slow read land while live events keep arriving', () => {
    const live = new Subject<unknown>();
    const calls: number[] = [];
    const api = {
      // Every read takes 8 s, longer than the gap between live events.
      getChainDashboard$: () => { calls.push(Date.now()); return timer(8_000).pipe(map(() => view('2026-12-21T12:00:00.000Z'))); },
      getChainMempool$: () => of({}),
    };
    const service = new ChainDashboardService(api as never, { stream$: () => live } as never, { capability$: () => of(null) } as never);
    const seen: ChainDashboardState[] = [];
    const subscription = service.dashboard$('zcash').subscribe(s => seen.push(s));
    for (let second = 0; second < 7; second++) {
      vi.advanceTimersByTime(1_000);
      live.next({});
    }
    // Seven live events while the first read is in flight start no second read.
    expect(calls).toHaveLength(1);
    vi.advanceTimersByTime(1_100);
    expect(seen.at(-1)?.view?.observedAt).toBe('2026-12-21T12:00:00.000Z');
    subscription.unsubscribe();
  });

  it('gives up on a read that never answers and tries again', () => {
    let call = 0;
    const api = {
      getChainDashboard$: () => (call++ === 0 ? NEVER : of(view('2026-12-21T12:01:00.000Z'))),
      getChainMempool$: () => of({}),
    };
    const service = new ChainDashboardService(api as never, { stream$: () => new Subject() } as never, { capability$: () => of(null) } as never);
    const seen: ChainDashboardState[] = [];
    const subscription = service.dashboard$('zcash').subscribe(s => seen.push(s));
    vi.advanceTimersByTime(CHAIN_READ_TIMEOUT_MS + 10);
    expect(seen.at(-1)).toMatchObject({ view: null, error: 'dashboard-unavailable' });
    vi.advanceTimersByTime(15_000);
    expect(call).toBe(2);
    expect(seen.at(-1)).toMatchObject({ error: null, stale: false });
    subscription.unsubscribe();
  });

  it('keeps the health read in flight past the next poll', () => {
    const get = vi.fn(() => timer(18_000).pipe(map(() => [])));
    const service = new ChainHealthService({ getChains$: get } as unknown as UniverseApiService, { isBrowser: true } as StateService);
    const seen: ChainHealthState[] = [];
    const subscription = service.state$.subscribe(value => seen.push(value));
    vi.advanceTimersByTime(18_100);
    expect(get).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)).toMatchObject({ loading: false, error: null });
    subscription.unsubscribe();
  });
});
