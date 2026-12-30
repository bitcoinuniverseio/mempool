// @vitest-environment jsdom
import 'zone.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Subject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { saleReceiptOf } from '../sale-receipt/sale-receipt';
import { rateOf, tradeRow, tradesCsv, yearTotals } from './address-trades';
import { AddressTradesComponent } from './address-trades.component';

const real = JSON.parse(readFileSync(resolve(__dirname, '../sale-receipt/sale-receipt.fixtures.json'), 'utf8'));
const sale = saleReceiptOf(real.art).sales[0];
const receipt = saleReceiptOf(real.art);
const at = (tx: any, block_time: number, txid = tx.txid): any => ({ ...tx, txid, status: { confirmed: true, block_height: 900_000, block_time } });
const other = (n: number): any => ({ txid: 'plain' + n, vin: [{ prevout: { scriptpubkey_address: 'x', value: 900 } }], vout: [{ scriptpubkey_address: sale.seller, value: 800 }], status: { confirmed: true, block_time: 1_700_000_000 - n } });
const DEC_31_2025 = Date.UTC(2025, 11, 31, 23, 30) / 1000, JAN_1_2026 = Date.UTC(2026, 0, 1, 0, 30) / 1000;

describe('trades read from payments', () => {
  it('reads the same sale for the seller and the buyer, and gives the network fee to the buyer', () => {
    const tx = at(real.art, JAN_1_2026);
    expect(tradeRow(tx, sale.seller)).toMatchObject({ kind: 'sold', networkFee: null, time: JAN_1_2026 });
    expect(tradeRow(tx, receipt.buyer)).toMatchObject({ kind: 'bought', sats: receipt.totalSats, items: receipt.sales.length, networkFee: real.art.fee });
    expect(tradeRow(other(1), sale.seller)).toBeNull();
  });

  it('splits years at midnight UTC and never shows half a value as the whole', () => {
    const rows = [tradeRow(at(real.art, JAN_1_2026), sale.seller), tradeRow(at(real.art, DEC_31_2025), sale.seller)];
    const totals = yearTotals(rows, new Map([[JAN_1_2026, 100_000], [DEC_31_2025, null]]));
    expect(totals.map(t => t.year)).toEqual([2026, 2025]);
    expect(totals[0].sold).toBe(rows[0].sats);
    expect(totals[0].soldValue).toBeCloseTo(rows[0].sats / 1000);
    expect(totals[1].soldValue).toBeNull();
  });

  it('writes confirmed trades oldest first, with an empty value where no price is known', () => {
    const sold = tradeRow(at(real.art, JAN_1_2026, 'b'), sale.seller), bought = tradeRow(at(real.art, DEC_31_2025, 'a'), receipt.buyer);
    const waiting = tradeRow({ ...real.art, txid: 'c', status: { confirmed: false } }, sale.seller);
    const [head, first, second, end, ...rest] = tradesCsv([waiting, sold, bought], new Map([[JAN_1_2026, 100_000]]), 'EUR', 'https://e/tx/').split('\r\n');
    expect(head).toBe('Date (UTC),Type,Items,Price (BTC),Value (EUR),Network fee (BTC),Block,Transaction,Link');
    expect(first).toBe(`2025-12-31 23:30:00,bought,${bought.items},${(bought.sats / 1e8).toFixed(8)},,${(real.art.fee / 1e8).toFixed(8)},900000,a,https://e/tx/a`);
    expect(second).toBe(`2026-01-01 00:30:00,sold,${sold.items},${(sold.sats / 1e8).toFixed(8)},${(sold.sats / 1000).toFixed(2)},,900000,b,https://e/tx/b`);
    expect([end, rest.length]).toEqual(['', 0]);
  });

  it('takes the stored price, then a converted one, then the live one for a new block only', () => {
    const price = { price: { USD: 100, EUR: 90 }, exchangeRates: { USDGBP: 0.8 } } as any;
    expect([rateOf(price, null, 'EUR'), rateOf(price, null, 'GBP'), rateOf(price, { CHF: 5 }, 'CHF')]).toEqual([90, 80, null]);
    expect([rateOf(undefined, { USD: 7 }, 'USD'), rateOf(undefined, null, 'USD')]).toEqual([7, null]);
  });
});

describe('reading older payments', () => {
  const open = (pages: any[], first: any[], total: number): { card: AddressTradesComponent; asked: any } => {
    const asked = vi.fn((_: string, _after?: string) => pages.shift() ?? of([]));
    const card = new AddressTradesComponent({ getAddressTransactions$: asked } as any,
      { getPriceByBulk$: (times: number[]) => of(times.map(() => ({ price: { USD: 50_000 }, exchangeRates: {} }))) } as any,
      { fiatCurrency$: of('USD'), conversions$: of({ USD: 60_000 }) } as any, { markForCheck: vi.fn() } as any);
    Object.assign(card, { address: sale.seller, transactions: first, total });
    card.ngOnChanges({ address: {} as any });
    return { card, asked };
  };

  it('goes on from the last loaded payment until all are read', () => {
    const { card, asked } = open([of([at(real.art, JAN_1_2026, 'old')]), of([other(3)])], [other(1), other(2)], 4);
    expect([card.read, card.rows.length, card.finished]).toEqual([2, 0, false]);
    card.start();
    expect(asked.mock.calls.map(call => call[1])).toEqual(['plain2', 'old']);
    expect([card.read, card.rows.length, card.finished, card.reading]).toEqual([4, 1, true, false]);
    expect(card.years[0].soldValue).toBeCloseTo(card.rows[0].sats / 1e8 * 50_000);
    expect(card.priced).toBe(true);
  });

  it('keeps what it read when a page fails, and goes on from there', () => {
    const { card, asked } = open([of([other(2)]), throwError(() => ({ status: 400 })), of([other(3)])], [other(1)], 3);
    card.start();
    expect([card.read, card.failed, card.finished, card.reading]).toEqual([2, true, false, false]);
    card.start();
    expect(asked).toHaveBeenLastCalledWith(sale.seller, 'plain2');
    expect([card.read, card.failed, card.finished]).toEqual([3, false, true]);
  });

  it('is not finished by payments the page loaded meanwhile, and stops when asked', () => {
    const slow = new Subject<any>();
    const { card } = open([of([other(2)]), slow], [other(1)], 9);
    card.transactions = [other(1), other(2)];
    card.ngOnChanges({});
    card.start();
    expect([card.read, card.finished, card.reading]).toEqual([2, false, true]);
    card.stop();
    slow.next([other(3)]);
    expect([card.read, card.reading]).toEqual([2, false]);
  });

  it('starts again for another address, and dates a waiting trade once it confirms', () => {
    const { card } = open([], [{ ...real.art, status: { confirmed: false } }], 5);
    expect([card.rows[0].time, card.saved, card.years.length]).toEqual([null, 0, 0]);
    card.transactions = [at(real.art, JAN_1_2026)];
    card.ngOnChanges({});
    expect([card.rows[0].time, card.saved]).toEqual([JAN_1_2026, 1]);
    Object.assign(card, { address: 'somebody', transactions: [other(1)] });
    card.ngOnChanges({ address: {} as any });
    expect([card.rows.length, card.years.length, card.read]).toEqual([0, 0, 1]);
  });
});
