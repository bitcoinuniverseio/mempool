import { Subject, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ZcashViewingKeyWorkspaceComponent, exactZec, recogniseKey } from './zcash-viewing-key-workspace.component';

function page(tip?: string) {
  const scanner = { run: vi.fn(), publicBlocks: vi.fn() };
  const api = tip === undefined ? null : { getChainStatus$: () => of({ tip: { heightAtomic: tip } }) };
  return new ZcashViewingKeyWorkspaceComponent({ setTitle: vi.fn() } as any, scanner as any, { markForCheck: vi.fn() } as any, { networkChanged$: new Subject<string>() } as any, api as any);
}

describe('a pasted Zcash key', () => {
  it.each([
    ['uview1abc', 'unified-full', 'mainnet'],
    ['uviewtest1abc', 'unified-full', 'testnet'],
    [' uivk1abc ', 'unified-incoming', 'mainnet'],
    ['zxviews1abc', 'sapling-extended-full', 'mainnet'],
    ['zxviewtestsapling1abc', 'sapling-extended-full', 'testnet'],
    ['a'.repeat(64), 'sapling-incoming-hex', null],
    ['a'.repeat(128), 'orchard-incoming-hex', null],
  ])('%s is recognised', (text, type, network) => expect(recogniseKey(text)).toEqual({ type, network }));

  it('leaves the chosen type alone when it does not recognise the key', () => {
    const view = page();
    view.keyType = 'unified-incoming';
    view.keyChanged('something else');
    expect(view.keyType).toBe('unified-incoming');
  });

  it('stops a key that can spend', () => {
    const view = page();
    view.keyChanged('secret-extended-key-main1abc');
    expect(view.spendingKey).toBe(true);
    view.keyChanged('uview1abc');
    expect(view.spendingKey).toBe(false);
  });

  it('shows every digit of an amount', () => {
    expect(exactZec('100000000')).toBe('1');
    expect(exactZec('1')).toBe('0.00000001');
    expect(exactZec('0')).toBe('0');
    expect(exactZec('8567075990963576717')).toBe('85,670,759,909.63576717');
    expect(exactZec('soon')).toBe('Unknown');
  });

  it('starts at the newest blocks unless a person chose where to look', () => {
    const fresh = page('3712059');
    fresh.ngOnInit();
    expect([fresh.startHeight, fresh.blockCount]).toEqual([3712050, 10]);
    const chosen = page('3712059');
    chosen.touched = true;
    chosen.startHeight = 11;
    chosen.ngOnInit();
    expect(chosen.startHeight).toBe(11);
  });
});
