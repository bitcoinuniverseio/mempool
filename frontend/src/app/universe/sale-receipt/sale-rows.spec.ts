// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { SaleReceipt } from './sale-receipt';
import { saleRows } from './sale-receipt.component';

const sold = (...rows: [string, number][]): SaleReceipt => ({
  buyer: 'b', totalSats: rows.reduce((sum, [, price]) => sum + price, 0),
  sales: rows.map(([seller, priceSats], index) => ({ index, seller, paidTo: seller, priceSats, moved: null })),
});

describe('saleRows', () => {
  it('groups coins one seller sold at one price', () => {
    expect(saleRows(sold(['a', 5], ['c', 7], ['a', 5]))).toEqual([
      { seller: 'a', priceSats: 5, count: 2 }, { seller: 'c', priceSats: 7, count: 1 },
    ]);
  });

  it('lists nothing when the total already says it', () => {
    expect(saleRows(sold(['a', 5]))).toEqual([]);
    expect(saleRows(sold(['a', 5], ['a', 5]))).toEqual([]);
    expect(saleRows(null)).toEqual([]);
  });
});
