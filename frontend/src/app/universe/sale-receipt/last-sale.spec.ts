// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BehaviorSubject, firstValueFrom, filter, of, throwError, toArray, timeout, take } from 'rxjs';
import { LastSaleComponent, parsePlace, saleAmount } from './last-sale.component';

const real = JSON.parse(readFileSync(resolve(__dirname, 'sale-receipt.fixtures.json'), 'utf8'));
const place = `${real.art.txid}:1:0`;
const build = (getTransaction$: any) => new LastSaleComponent({ getTransaction$ } as any, { viewAmountMode$: new BehaviorSubject('sats') } as any);

describe('last sale of an inscription', () => {
  it('shows what the present owner paid', async () => {
    const getTransaction$ = vi.fn(() => of(real.art));
    const card = build(getTransaction$);
    card.satpoint = place;
    const sale = await firstValueFrom(card.sale$.pipe(filter(Boolean), timeout(4000)));
    expect(getTransaction$).toHaveBeenCalledWith(real.art.txid);
    expect(sale).toMatchObject({ txid: real.art.txid, price: '12,000 sats' });
  });

  it('shows nothing for another place, a failed read or no place', async () => {
    for (const [read, at] of [
      [() => of(real.art), `${real.art.txid}:1:330`],
      [() => throwError(() => new Error('down')), place],
    ] as const) {
      const card = build(read);
      card.satpoint = at;
      expect(await firstValueFrom(card.sale$.pipe(take(2), toArray(), timeout(4000)))).toEqual([null, null]);
    }
    const card = build(() => { throw new Error('must not read'); });
    card.satpoint = null;
    expect(await firstValueFrom(card.sale$)).toBeNull();
  });

  it('reads a place and an amount exactly', () => {
    expect(parsePlace(place)).toEqual({ txid: real.art.txid, vout: 1, offset: 0 });
    expect(parsePlace('unbound:0')).toBeNull();
    expect(saleAmount(114_000, 'btc')).toBe('0.00114 BTC');
    expect(saleAmount(2_970_000_000, null)).toBe('29.7 BTC');
  });
});
