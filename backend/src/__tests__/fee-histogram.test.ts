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
test('a mempool of 150,000 transactions takes a small part of a second', () => {
  const pool = Array.from({ length: 150_000 }, (_, n) => tx(0.1 + (n * 7919 % 100_003) / 1000, 141));
  // The best of five: one run also measures how busy the machine is and how warm the compiler.
  const times = Array.from({ length: 5 }, () => { const started = process.hrtime.bigint(); feeHistogram(pool); return Number(process.hrtime.bigint() - started) / 1e6; });
  expect(Math.min(...times)).toBeLessThan(500);
});
