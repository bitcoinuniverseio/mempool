import { describe, expect, it, vi } from 'vitest';
import { simulateSwapRollback } from './swaps-simulation';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { SwapsSimulateComponent, waitFor } from './swaps-simulate.component';

vi.mock('@app/services/state.service', () => ({ StateService: class {} }));
vi.mock('@app/shared/pipes/relative-url/relative-url.pipe', () => ({ RelativeUrlPipe: class {} }));

describe('Explicitly local swap rollback simulation', () => {
  const input = { currentHeight: 200, lockupHeight: 198, timeoutHeight: 200, depth: 3, feeRate: 10, feeThreshold: 45 };
  it('displaces a lockup above the common ancestor and restores the refund wait', () => {
    expect(simulateSwapRollback(input)).toEqual({ status: 'simulation-only', ancestorHeight: 197, confirmations: 0,
      lockupDisplaced: true, refundHeightSatisfied: false, blocksUntilRefund: 3, belowHypotheticalFeeThreshold: true });
  });
  it('preserves unaffected confirmations and the BIP65 next-block height boundary', () => {
    expect(simulateSwapRollback({ ...input, depth: 0 })).toMatchObject({ confirmations: 3, refundHeightSatisfied: true, blocksUntilRefund: 0 });
  });
  it.each([{ depth: 201 }, { depth: 1.5 }, { feeRate: 0 }, { lockupHeight: 201 }, { timeoutHeight: 500000000 }])('rejects invalid input %j', changed => {
    expect(() => simulateSwapRollback({ ...input, ...changed })).toThrow();
  });
});

describe('When can I get my refund?', () => {
  const page = (tip: () => any = () => of('1000')) => {
    const chainTip$ = new BehaviorSubject(-1), networkChanged$ = new Subject<string>();
    const http = { get: vi.fn(tip) }, state = { network: '', env: { ROOT_NETWORK: '' }, chainTip$, networkChanged$ };
    const view = new SwapsSimulateComponent(http as any, state as any, { markForCheck: vi.fn() } as any);
    view.ngOnInit();
    const ask = (timeout: string, paid = '') => { view.timeoutText = timeout; view.paidText = paid; view.type(); return view; };
    return { view, ask, http, state, chainTip$, networkChanged$ };
  };
  it('needs only the refund block', () => {
    expect(page().ask('1,084').result).toMatchObject({ blocksUntilRefund: 84, refundHeightSatisfied: false });
    expect(page().ask('1000').result?.refundHeightSatisfied).toBe(true);
  });
  it('counts down by itself when a block arrives', () => {
    const { ask, chainTip$ } = page(), view = ask('1002'); chainTip$.next(1001);
    expect(view.result?.blocksUntilRefund).toBe(1); chainTip$.next(1000); expect(view.result?.blocksUntilRefund).toBe(1);
  });
  it('shows what undone blocks change', () => {
    const { ask } = page(), view = ask('1084', '998'); view.depth = 3; view.work();
    expect(view.result).toMatchObject({ ancestorHeight: 997, lockupDisplaced: true, blocksUntilRefund: 87 });
    expect(view.lostPart).toBeGreaterThan(0);
  });
  it.each([['abc', ''], ['1084', 'x'], ['1084', '1001'], ['900', '950'], ['600000000', '']])('explains %j paid %j instead of guessing', (timeout, paid) => {
    const view = page().ask(timeout, paid); expect(view.result).toBeNull(); expect(view.error).not.toBe('');
  });
  it('gives no answer without the newest block, and recovers', () => {
    let up = false; const { ask, view } = page(() => up ? of('1000') : throwError(() => new Error('down')));
    expect(ask('1084').result).toBeNull(); expect(view.offline).toBe(true);
    up = true; view.readTip(); expect(view.offline).toBe(false); expect(view.result?.blocksUntilRefund).toBe(84);
  });
  it('forgets the old chain on a network change', () => {
    const { ask, state, networkChanged$, http } = page(), view = ask('1084'); http.get.mockReturnValue(of('50')); state.network = 'signet'; networkChanged$.next('signet');
    expect(http.get).toHaveBeenLastCalledWith('/signet/api/blocks/tip/height', { responseType: 'text' }); expect([view.tip, view.result]).toEqual([50, null]);
  });
  it('says the wait in words', () => {
    expect([1, 5, 6, 84, 288, 1008].map(waitFor)).toEqual(['About 10 minutes', 'About 50 minutes', 'About 1 hour', 'About 14 hours', 'About 2 days', 'About 7 days']);
  });
});
