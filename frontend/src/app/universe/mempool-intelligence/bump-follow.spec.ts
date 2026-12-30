import { afterEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, NEVER, Observable, of, Subject } from 'rxjs';
import { convertToParamMap } from '@angular/router';
import { BumpComponent, ESTIMATE_AFTER_MS, SPEEDS_LATE_MS } from './bump.component';

/** The page with a router that puts the chosen rate back in the address, as the real one does. */
function open(address: Record<string, string> = {}, plan$: Observable<unknown> = NEVER, tx$: Observable<unknown> = NEVER) {
  const query$ = new BehaviorSubject(convertToParamMap(address));
  const fees$ = new Subject<any>();
  const route = { paramMap: new BehaviorSubject(convertToParamMap({ txid: 'a'.repeat(64) })), queryParamMap: query$, snapshot: { get queryParamMap() { return query$.value; } } };
  const navigate = vi.fn((_: unknown, extras: any) => { query$.next(convertToParamMap({ targetFeerate: String(extras.queryParams.targetFeerate) })); return Promise.resolve(true); });
  const page = new BumpComponent({ getBumpPlan$: () => plan$ } as any, { setTitle: () => {} } as any, route as any, { navigate } as any,
    { markForCheck: () => {} } as any, { network: '', networkChanged$: NEVER, recommendedFees$: fees$ } as any, { getTransaction$: () => tx$ } as any);
  page.ngOnInit();
  const fees = (next: number): void => fees$.next({ fastestFee: next, halfHourFee: 1, hourFee: 1 });
  return { page, fees, navigate };
}

describe('the speed this page starts on', () => {
  it('stays on the next block as fees move', () => {
    const { page, fees, navigate } = open();
    fees(5); expect(page.target).toBe(5);
    fees(5); expect(navigate).toHaveBeenCalledTimes(1);
    fees(2); expect(page.target).toBe(2); page.ngOnDestroy();
  });

  it('leaves a picked speed alone', () => {
    const { page, fees } = open();
    fees(5); page.choose(1); fees(3);
    expect(page.target).toBe(1); page.ngOnDestroy();
  });

  it('leaves the rate in a shared address alone, even when it matches', () => {
    const { page, fees, navigate } = open({ targetFeerate: '5' });
    fees(5); fees(2);
    expect(page.target).toBe(5); expect(navigate).not.toHaveBeenCalled(); page.ngOnDestroy();
  });

  it('does not overwrite a rate somebody is typing', () => {
    const { page, fees } = open();
    fees(5); page.targetInput = '7'; fees(2);
    expect(page.target).toBe(5); expect(page.targetInput).toBe('7'); page.ngOnDestroy();
  });
});

describe('a price check that takes long', () => {
  afterEach(() => { vi.useRealTimers(); });
  const paid = { weight: 800, fee: 1206, status: { confirmed: false }, vin: [{ sequence: 0 }] };

  it('shows the simple answer after a short wait, and the full plan once it is there', () => {
    vi.useFakeTimers(); const plan$ = new Subject<unknown>(); const { page } = open({ targetFeerate: '3' }, plan$, of(paid));
    expect(page.state).toBeNull(); vi.advanceTimersByTime(ESTIMATE_AFTER_MS);
    expect(page.state).toMatchObject({ fast: true, rate: 6.03, target: 3 }); expect(page.loading).toBe(true);
    plan$.next({ txid: 'a'.repeat(64), targetFeerate: 3, currentFeerate: 6.1, alreadyAtTarget: true, rbf: { available: false, evictedTxids: [] }, cpfp: { available: false } });
    expect(page.estimate).toBeNull(); expect(page.state).toMatchObject({ rate: 6.1 }); expect(page.loading).toBe(false); page.ngOnDestroy();
  });

  it('keeps the simple answer when the plan fails after all, and never starts it for a page that was left', () => {
    vi.useFakeTimers(); const plan$ = new Subject<unknown>(); const { page } = open({ targetFeerate: '9' }, plan$, of(paid));
    vi.advanceTimersByTime(ESTIMATE_AFTER_MS); plan$.error(new Error('503'));
    expect(page.estimate?.extraSats).toBe(594); expect(page.error).toBeNull(); page.ngOnDestroy();
    const left = open({ targetFeerate: '9' }, NEVER, of(paid)).page; left.ngOnDestroy(); vi.advanceTimersByTime(ESTIMATE_AFTER_MS * 2); expect(left.estimate).toBeNull();
  });
});

describe('speeds that are slow to arrive', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('names the three speeds at once, and points to typing one only when they stay away', () => {
    vi.useFakeTimers(); const { page, fees } = open();
    expect(page.expected.map(speed => speed.key)).toEqual(['next', 'half', 'hour']); expect(page.speeds).toEqual([]);
    vi.advanceTimersByTime(SPEEDS_LATE_MS - 1); expect(page.speedsLate).toBe(false);
    vi.advanceTimersByTime(1); expect(page.speedsLate).toBe(true);
    fees(5); expect(page.speeds.map(speed => speed.rate)).toEqual([5, 1]); expect(page.target).toBe(5); page.ngOnDestroy();
  });

  it('leaves no timer behind on a page that was left', () => {
    vi.useFakeTimers(); const { page } = open(); page.ngOnDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
