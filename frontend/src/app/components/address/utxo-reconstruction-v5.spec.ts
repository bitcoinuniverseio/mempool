import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, of, throwError } from 'rxjs';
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
});
