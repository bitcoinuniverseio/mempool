// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';
import { TransactionRawComponent } from './transaction-raw.component';

function component() {
  const c = Object.create(TransactionRawComponent.prototype);
  c.stateService = { isBrowser: true, markBlock$: { next: vi.fn() } };
  c.router = { navigate: vi.fn() };
  c.relativeUrlPipe = { transform: (x: string) => x };
  c.transaction = { txid: 'original' };
  c.rawHexTransaction = 'test-owned-unbroadcast-bytes';
  return c;
}
afterEach(() => vi.useRealTimers());
describe('raw transaction async lifecycle', () => {
  it('bounds absent-container retries, cancels on destroy, and schedules nothing during SSR', () => {
    vi.useFakeTimers(); const c = component();
    c.setGraphSize(); vi.runAllTimers(); expect(vi.getTimerCount()).toBe(0);
    c.setGraphSize(); expect(vi.getTimerCount()).toBe(1);
    c.ngOnDestroy(); expect(vi.getTimerCount()).toBe(0);
    c.setGraphSize(); expect(vi.getTimerCount()).toBe(0);
    const ssr = component(); ssr.stateService.isBrowser = false; ssr.setGraphSize();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('measures a late container and coalesces repeated resize requests', () => {
    vi.useFakeTimers(); const c = component(); c.setGraphSize(); c.setGraphSize();
    expect(vi.getTimerCount()).toBe(1); vi.advanceTimersByTime(16);
    c.graphContainer = { nativeElement: { clientWidth: 777 } }; vi.runAllTimers();
    expect(c.graphWidth).toBe(777); expect(vi.getTimerCount()).toBe(0);
  });
  it('never broadcasts again without a clear answer, and does after a clear refusal', () => {
    const c = component(); const first = new Subject<string>();
    c.apiService = { postTransaction$: vi.fn().mockReturnValueOnce(first) };
    c.postTx(); c.postTx(); expect(c.apiService.postTransaction$).toHaveBeenCalledOnce();
    first.error({ error: 'controlled transport unavailable' });
    expect(c.broadcastOutcome).toMatchObject({ kind: 'unknown', txids: ['original'] }); expect(c.isLoadingBroadcast).toBe(false);
    expect(c.transaction.txid).toBe('original'); expect(c.router.navigate).not.toHaveBeenCalled();
    c.broadcastOutcome = null; c.postTx();
    expect(c.apiService.postTransaction$).toHaveBeenCalledOnce(); expect(c.broadcastOutcome.kind).toBe('unknown');

    const d = component(); d.rawHexTransaction = 'another'; const refused = new Subject<string>(), retry = new Subject<string>();
    d.apiService = { postTransaction$: vi.fn().mockReturnValueOnce(refused).mockReturnValueOnce(retry) };
    d.postTx(); refused.error({ status: 429 }); expect(d.broadcastOutcome.kind).toBe('not-sent');
    d.postTx(); d.ngOnDestroy(); expect(retry.observed).toBe(false);
    d.postTx(); expect(d.apiService.postTransaction$).toHaveBeenCalledTimes(2);
  });
});
