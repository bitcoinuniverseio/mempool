// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { UtxoReconstructionComponent } from './utxo-reconstruction.component';
import { checkedReconstructionV5, UtxoReconstructionV5View } from './utxo-reconstruction-v5-view';
/** Real answers of the backend reader, in order: a full list, a second look while waiting payments cannot be read, a new block, a cancel. */
import journey from './utxo-reconstruction-v5.fixture.json';

const address = 'address';
const step = (n: number): UtxoReconstructionV5View => structuredClone(journey[n]) as unknown as UtxoReconstructionV5View;
const check = (n: number, mutate: (view: any) => void = () => {}): UtxoReconstructionV5View => {
  const view = step(n); mutate(view);
  return checkedReconstructionV5(view, address, 'mainnet', n ? step(n - 1) : undefined, n === 0 ? 'create' : n === 9 ? 'cancel' : 'next');
};

describe('confirmed coins', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('accepts every answer of a real run', () => {
    for (let n = 0; n < journey.length; n++) { expect(() => check(n), `step ${n}`).not.toThrow(); }
  });

  it.each<[string, number, (view: any) => void]>([
    ['another address', 1, v => v.address = 'other'],
    ['another network', 1, v => v.network = 'signet'],
    ['another scope', 1, v => v.scope = 'all'],
    ['another session', 1, v => v.sessionId = v.sessionId.replace('1', '2')],
    ['another anchor', 1, v => v.confirmedAnchor.blockHash = 'f'.repeat(64)],
    ['a jump of the cursor', 1, v => v.cursor = 3],
    ['coins before every one was checked', 3, v => v.result = step(4).result],
    ['waiting payments before every coin was checked', 3, v => v.pending = step(4).pending],
    ['a missing coin', 4, v => { v.result.items.pop(); v.result.outputCount--; v.progress.candidateOutputs--; v.progress.verifiedOutputs--; }],
    ['a changed amount', 4, v => v.result.items[0].valueAtomic = '1'],
    ['a balance that does not add up', 4, v => v.result.balanceAtomic = '111'],
    ['a coin twice', 4, v => v.result.items[1] = v.result.items[0]],
    ['a waiting coin in the list', 4, v => v.result.items[0].status = { confirmed: false }],
    ['a coin from after the block', 4, v => v.result.items[0].status.block_height = 21],
    ['a lost mark of a waiting spend', 4, v => v.result.items.forEach(item => item.pendingSpend = false)],
    ['a claim that the waiting payments are complete', 4, v => v.pending.completeness = 'complete'],
    ['receipts that do not add up', 4, v => v.pending.receiptsAtomic = '36'],
    ['receipts nobody has read', 5, v => v.pending.receipts = step(4).pending.receipts],
    ['a new block without a stated reason', 6, v => delete v.reason],
    ['a list kept over a new block', 6, v => v.result = step(4).result],
    ['a list bound to an older block', 8, v => v.confirmedTailAnchor.checkpoint.blockHeight = 20],
  ])('refuses %s', (_name, n, mutate) => { expect(() => check(n, mutate)).toThrow(); });

  function setup() {
    const answers = [...journey.keys()].map(step), http = { post: vi.fn(() => of(answers.shift())), delete: vi.fn(() => of(step(9))) };
    const component = new UtxoReconstructionComponent(http as any, { network: '', networkChanged$: new BehaviorSubject(''), env: { ROOT_NETWORK: 'mainnet' } } as any, { markForCheck: vi.fn() } as any);
    component.address = address; component.ngOnInit(); return { component, http };
  }

  it('is what Start uses, and says what waits without adding it to the balance', () => {
    const { component, http } = setup(); component.start();
    expect(http.post).toHaveBeenLastCalledWith('/api/v1/address/address/utxo-reconstruction/v5', {});
    for (let i = 0; i < 4; i++) { expect(component.visibleOutputs).toEqual([]); component.advance(); }
    expect(component.error).toBeNull(); expect([component.statusLabel, component.stepLabel, component.progressPct]).toEqual(['Done', 'Every confirmed coin counted', 100]);
    expect(component.view!.result!.balanceAtomic).toBe('110'); expect(component.visibleOutputs.filter(output => component.leaving(output))).toHaveLength(1);
    expect(component.waiting(component.v5View!)).toEqual({ leaving: '0.00000040', arriving: '0.00000035', note: '' });
  });

  it('looks again at waiting payments without losing the list, and starts the last part over after a new block', () => {
    const { component, http } = setup(); component.start(); for (let i = 0; i < 4; i++) { component.advance(); }
    http.post.mockReturnValueOnce(throwError(() => ({ error: {} })));
    component.advance(); expect(component.error).toContain('unavailable'); expect(component.view!.result!.outputCount).toBe(2);
    component.advance(); expect(component.waiting(component.v5View!)).toEqual({ leaving: null, arriving: null, note: 'Waiting payments could not be checked.' });
    component.advance(); expect(component.view!.result).toBeUndefined(); expect(component.statusLabel).toBe('In progress');
    component.advance(); component.advance();
    expect(component.waiting(component.v5View!)).toEqual({ leaving: null, arriving: null, note: 'No waiting payments seen.' }); expect(component.view!.result!.balanceAtomic).toBe('95');
    component.ngOnDestroy(); expect(http.delete).toHaveBeenCalledWith(`/api/v1/address/address/utxo-reconstruction/v5/${step(0).sessionId}`);
  });

  describe('reads on by itself', () => {
    const hide = (hidden: boolean): void => { vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden); document.dispatchEvent(new Event('visibilitychange')); };

    it('one request at a time, one second after each answer, until every coin is counted', () => {
      const { component, http } = setup(); component.start(); expect(http.post).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(999); expect(http.post).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1); expect(http.post).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(3000); expect(http.post).toHaveBeenCalledTimes(5);
      expect(component.view!.status).toBe('COMPLETE_CONFIRMED'); expect(component.auto).toBe(false);
      vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(5);
    });

    it('waits for a slow answer before it asks again', () => {
      const { component, http } = setup(), slow = new Subject<any>(); component.start(); http.post.mockReturnValueOnce(slow as any);
      vi.advanceTimersByTime(20000); expect(http.post).toHaveBeenCalledTimes(2);
      slow.next(step(1)); slow.complete(); vi.advanceTimersByTime(999); expect(http.post).toHaveBeenCalledTimes(2);
      component.ngOnDestroy();
    });

    it.each([409, 429, 500, 503, 0])('stops on error %i and does not repeat by itself', status => {
      const { component, http } = setup(); component.start(); http.post.mockReturnValueOnce(throwError(() => ({ status, error: {} })));
      vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(2);
      expect([component.auto, component.mainLabel, component.view!.status]).toEqual([false, 'Try again', 'PARTIAL']);
    });

    it('stops on an answer that does not check out', () => {
      const { component, http } = setup(); component.start(); http.post.mockReturnValueOnce(of({ ...step(1), address: 'other' } as any));
      vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(2); expect(component.auto).toBe(false); expect(component.error).toContain('address');
    });

    it('stops on Pause, keeps what was read, and goes on with Continue', () => {
      const { component, http } = setup(); component.start(); vi.advanceTimersByTime(1000); component.press();
      vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(2); expect(component.view!.cursor).toBe(1); expect(component.mainLabel).toBe('Continue');
      component.press(); expect(http.post).toHaveBeenCalledTimes(3); component.ngOnDestroy();
    });

    it('takes the answer that was on its way when the reader pressed Pause, and asks for nothing more', () => {
      const { component, http } = setup(), slow = new Subject<any>(); component.start(); http.post.mockReturnValueOnce(slow as any);
      vi.advanceTimersByTime(1000); component.press(); slow.next(step(1)); slow.complete();
      vi.advanceTimersByTime(60000); expect(component.view!.cursor).toBe(1); expect(http.post).toHaveBeenCalledTimes(2);
    });

    it('stops on Stop', () => {
      const { component, http } = setup(); component.start(); component.cancel();
      vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(1); expect(http.delete).toHaveBeenCalledTimes(1);
    });

    it('stops when the reader leaves the page or opens another address', () => {
      const left = setup(); left.component.start(); left.component.ngOnDestroy();
      const moved = setup(); moved.component.start(); moved.component.address = 'other'; moved.component.ngOnChanges();
      vi.advanceTimersByTime(60000); expect(left.http.post).toHaveBeenCalledTimes(1); expect(moved.http.post).toHaveBeenCalledTimes(1);
    });

    it('stops when the tab is hidden, and waits for a press after that', () => {
      const { component, http } = setup(); component.start(); hide(true); hide(false);
      vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(1); expect([component.wasHidden, component.mainLabel]).toEqual([true, 'Continue']);
      component.press(); expect(component.wasHidden).toBe(false); expect(http.post).toHaveBeenCalledTimes(2); component.ngOnDestroy();
    });

    it('stops after 50 pages, and the next press reads up to 50 more', () => {
      const { component, http } = setup(), many = (cursor: number): any => { const view = step(1) as any; view.cursor = cursor; view.progress.confirmedTransactionsProcessed = 0; view.progress.phase = 'confirmed';
        view.status = 'PARTIAL'; view.confirmedTailAnchor = null; view.progress.candidateOutputs = view.progress.verifiedOutputs = 0; delete view.result; delete view.pending; return view; };
      let cursor = 0; component.start(); http.post.mockImplementation(() => of(many(++cursor)));
      vi.advanceTimersByTime(200000); expect(component.error).toBeNull(); expect(cursor).toBe(50); expect([component.auto, component.mainLabel]).toEqual([false, 'Continue']);
      component.press(); vi.advanceTimersByTime(200000); expect(cursor).toBe(100); component.ngOnDestroy();
    });

    it('leaves the other methods to the reader', () => {
      const { component, http } = setup(); component.selectVersion('v3'); http.post.mockReturnValue(of({} as any)); component.start();
      expect(component.auto).toBe(false); vi.advanceTimersByTime(60000); expect(http.post).toHaveBeenCalledTimes(1);
    });
  });
});
