import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, NEVER, Subject } from 'rxjs';
import { convertToParamMap } from '@angular/router';
import { BumpComponent } from './bump.component';

/** The page with a router that puts the chosen rate back in the address, as the real one does. */
function open(address: Record<string, string> = {}) {
  const query$ = new BehaviorSubject(convertToParamMap(address));
  const fees$ = new Subject<any>();
  const route = { paramMap: new BehaviorSubject(convertToParamMap({ txid: 'a'.repeat(64) })), queryParamMap: query$, snapshot: { get queryParamMap() { return query$.value; } } };
  const navigate = vi.fn((_: unknown, extras: any) => { query$.next(convertToParamMap({ targetFeerate: String(extras.queryParams.targetFeerate) })); return Promise.resolve(true); });
  const page = new BumpComponent({ getBumpPlan$: () => NEVER } as any, { setTitle: () => {} } as any, route as any, { navigate } as any,
    { markForCheck: () => {} } as any, { network: '', networkChanged$: NEVER, recommendedFees$: fees$ } as any);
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
