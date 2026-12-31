import { feeHistogram, FeeHistogramCache } from '../api/fee-histogram';
const tx = (feePerVsize: number, vsize: number): { feePerVsize: number; vsize: number } => ({ feePerVsize, vsize });

test('groups waiting vbytes from the highest rate down and names the lowest rate of each group', () => {
  expect(feeHistogram([tx(1, 30_000), tx(20, 40_000), tx(5, 20_000), tx(3, 10_000), tx(20, 5_000)])).toEqual([[5, 65_000], [1, 40_000]]);
});
test('keeps every vbyte, also below 1 sat/vB, and splits no rate', () => {
  const pool = Array.from({ length: 5000 }, (_, n) => tx(0.1 + (n % 700) / 100, 140.25));
  const groups = feeHistogram(pool);
  expect(Math.abs(groups.reduce((sum, [, vsize]) => sum + vsize, 0) - 5000 * 140.25)).toBeLessThan(groups.length);
  expect(groups.map(([rate]) => rate)).toEqual([...new Set(groups.map(([rate]) => rate))].sort((a, b) => b - a));
  expect(groups[groups.length - 1][0]).toBe(0.1);
});
test('leaves out broken entries and has nothing to say about an empty mempool', () => {
  expect(feeHistogram([tx(NaN, 100), tx(2, 0), tx(-1, 100), tx(2, 100)])).toEqual([[2, 100]]);
  expect(feeHistogram([])).toEqual([]);
});
test('counts once per update, and not before the mempool is loaded', () => {
  let synced = false, at: number | null = 1; const pool = { a: tx(2, 100) };
  const source = { isInSync: () => synced, getLastMempoolUpdateAt: () => at, getMempool: jest.fn(() => pool) };
  const cache = new FeeHistogramCache();
  expect(cache.get(source)).toEqual([]); expect(source.getMempool).not.toHaveBeenCalled();
  synced = true; expect(cache.get(source)).toEqual([[2, 100]]); cache.get(source); expect(source.getMempool).toHaveBeenCalledTimes(1);
  pool.a = tx(3, 200); at = 2; expect(cache.get(source)).toEqual([[3, 200]]);
});
test('reads each of 150,000 transactions once and sorts only the different rates', () => {
  // Work, not time: a time limit failed on a busy machine however it was measured.
  const COUNT = 150_000, RATES = 700; let reads = 0, sorted = 0;
  const pool = Array.from({ length: COUNT }, (_, n) => ({ get feePerVsize(): number { reads++; return 0.1 + (n % RATES) / 100; }, get vsize(): number { reads++; return 141; } }));
  const lists = [Array.prototype, Object.getPrototypeOf(Float64Array.prototype)], own = lists.map(list => list.sort);
  lists.forEach((list, n) => { list.sort = function(...args: unknown[]): unknown { sorted += this.length; return own[n].apply(this, args); }; });
  try { feeHistogram(pool); } finally { lists.forEach((list, n) => { list.sort = own[n]; }); }
  expect(reads).toBe(2 * COUNT);
  expect(sorted).toBeGreaterThan(0); expect(sorted).toBeLessThanOrEqual(RATES);
});
