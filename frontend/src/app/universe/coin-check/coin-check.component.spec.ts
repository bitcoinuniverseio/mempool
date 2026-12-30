// @vitest-environment jsdom
import 'zone.js';
import { ChangeDetectorRef } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { Utxo } from '@interfaces/electrs.interface';
import { CheckedCoin, CoinAsset, CoinVerdict } from './coin-check';
import { CoinCheckComponent, present } from './coin-check.component';

const ART = `${'a'.repeat(64)}i0`;
const held = (protocolId: string, assetId: string, patch: Partial<CoinAsset> = {}): CoinAsset => ({ protocolId, assetId, name: assetId, quantityAtomic: null, decimals: null, ...patch });
const coin = (verdict: CoinVerdict, value: number, assets: CoinAsset[] = [], height: number | null = 900_000): CheckedCoin =>
  ({ outpoint: `${'b'.repeat(64)}:${value}`, txid: 'b'.repeat(64), vout: value, value, height, verdict, assets });
const utxo = { txid: 'c'.repeat(64), vout: 0, value: 546, status: { confirmed: true, block_height: 900_000 } } as Utxo;

afterEach(() => vi.unstubAllGlobals());

describe('what the card shows', () => {
  it('leads with the art, counts the rest, and names each protocol once', () => {
    const view = present({
      coins: [coin('keep', 546, [held('rare_sats', 'uncommon'), held('runes', 'DOG', { quantityAtomic: '500', decimals: 2 }), held('ordinals', ART)]), coin('nothing-found', 900), coin('open', 700, [], null)],
      protocolIds: ['ordinals', 'runes', 'atomicals_nft', 'realms'], running: false,
    });
    expect(view.keep[0]).toMatchObject({ art: `/hub/ordinals/content/${ART}`, more: 2, amount: null });
    expect(view).toMatchObject({ empty: 1, emptySats: 900, open: 1, waiting: 1, protocols: 'Ordinals, Runes, Atomicals' });
  });

  it('shows the exact amount of a token', () => {
    const view = present({ coins: [coin('keep', 546, [held('runes', 'DOG•GO•TO•THE•MOON', { quantityAtomic: '500', decimals: 2 })])], protocolIds: [], running: false });
    expect(view.keep[0]).toMatchObject({ art: null, name: 'DOG•GO•TO•THE•MOON', amount: '5' });
  });
});

describe('the card', () => {
  const card = (results: unknown[] = []) => {
    const api = { getOutpoints$: vi.fn(() => of({ results })) };
    const component = new CoinCheckComponent(api as never, { markForCheck: vi.fn() } as unknown as ChangeDetectorRef);
    component.utxos = [utxo];
    return { api, component };
  };

  it('asks nothing until it is told to, and follows the coins after that', () => {
    const { api, component } = card();
    component.ngOnChanges();
    expect(api.getOutpoints$).not.toHaveBeenCalled();
    component.start();
    component.ngOnChanges();
    expect(api.getOutpoints$).toHaveBeenCalledTimes(2);
    component.ngOnDestroy();
  });

  it('says so when the browser does not copy', () => {
    vi.stubGlobal('navigator', {});
    const { component } = card();
    component.copyKeep(present({ coins: [], protocolIds: [], running: false }));
    expect(component.copied).toBe('failed');
  });
});
