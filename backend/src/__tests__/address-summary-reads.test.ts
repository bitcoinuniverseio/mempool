import { AddressSummaryReads, HISTORY_READS_AT_ONCE, OVERDUE_READS, SUMMARY_READS_AT_ONCE } from '../api/bitcoin/address-summary-reads';
import logger from '../logger';
jest.mock('../logger', () => ({ __esModule: true, default: { warn: jest.fn() } }));

/**
 * Stands in for the index: work on `/slow…` ends only when the test says so,
 * whether or not anyone still waits, and everything else is answered at once.
 */
function index() {
  const work = new Map<string, (() => void)[]>();
  const asked: string[] = [];
  const fetch = (path: string): Promise<string> => {
    asked.push(path);
    if (!path.startsWith('/slow')) { return Promise.resolve('answer ' + path); }
    return new Promise(resolve => work.set(path, [...(work.get(path) ?? []), () => resolve('answer ' + path)]));
  };
  return { fetch, asked, count: (path: string) => asked.filter(value => value === path).length,
    open: () => [...work.values()].flat().length,
    finish: async (path: string) => { work.get(path)?.forEach(end => end()); work.delete(path); await jest.advanceTimersByTimeAsync(0); } };
}
/** A reader with the 15 second deadline every address request has. */
function attempt(reads: AddressSummaryReads, path: string): Promise<string> {
  const deadline = new AbortController(), timer = setTimeout(() => deadline.abort(), 15_000);
  return reads.read(path, deadline.signal).then(answer => answer.text).catch(error => error.code as string).finally(() => clearTimeout(timer));
}
const events = (): Record<string, unknown>[] => (logger.warn as jest.Mock).mock.calls.map(([line]) => JSON.parse(line.replace('[index-read] ', '')));

beforeEach(() => { jest.useFakeTimers(); (logger.warn as jest.Mock).mockClear(); });
afterEach(() => jest.useRealTimers());

it('asks once for an address that takes ten minutes, however often it is tried', async () => {
  const source = index(), reads = new AddressSummaryReads(source.fetch);
  for (let second = 0; second < 600; second += 20) {
    const answer = attempt(reads, '/slow');
    await jest.advanceTimersByTimeAsync(20_000);
    expect(await answer).toBe('ETIMEDOUT');
  }
  expect(source.count('/slow')).toBe(1);
  const last = attempt(reads, '/slow');
  await source.finish('/slow');
  expect(await last).toBe('answer /slow');
  expect(source.count('/slow')).toBe(1);
});

it('lets other addresses through once slow ones have had their turn', async () => {
  const source = index(), reads = new AddressSummaryReads(source.fetch);
  for (let n = 0; n < SUMMARY_READS_AT_ONCE; n++) { void attempt(reads, '/slow' + n); }
  const early = attempt(reads, '/small');
  await jest.advanceTimersByTimeAsync(15_000);
  expect(await early).toBe('ETIMEDOUT');
  await jest.advanceTimersByTimeAsync(106_000);
  expect(await attempt(reads, '/small')).toBe('answer /small');
});

it('never has more work open at the index than its places and the overdue ones', async () => {
  const source = index(), reads = new AddressSummaryReads(source.fetch);
  for (let round = 0; round < 60; round++) {
    for (let n = 0; n < 5; n++) { void attempt(reads, '/slow' + round + '-' + n); }
    await jest.advanceTimersByTimeAsync(20_000);
    expect(source.open()).toBeLessThanOrEqual(SUMMARY_READS_AT_ONCE + OVERDUE_READS);
  }
  expect(source.open()).toBe(SUMMARY_READS_AT_ONCE + OVERDUE_READS);
});

it('gives the room of an overdue read that ended to the next one, and then to new addresses', async () => {
  const source = index(), reads = new AddressSummaryReads(source.fetch, 1, 1000, 'history', 1);
  void attempt(reads, '/slow1'); await jest.advanceTimersByTimeAsync(1000);
  void attempt(reads, '/slow2'); await jest.advanceTimersByTimeAsync(2000);
  // One is overdue, the other has no room beside it and keeps the only place.
  const waiting = attempt(reads, '/small'); await jest.advanceTimersByTimeAsync(0);
  expect(source.count('/small')).toBe(0);
  await source.finish('/slow1');
  expect(await waiting).toBe('answer /small');
  await source.finish('/slow2');
  expect(source.open()).toBe(0); expect(await attempt(reads, '/small')).toBe('answer /small');
});

it('starts again after the index dropped the connection', async () => {
  let drop: (error: Error) => void = () => undefined;
  const fetch = jest.fn(() => new Promise<string>((_, reject) => { drop = reject; })), reads = new AddressSummaryReads(fetch);
  void attempt(reads, '/slow'); await jest.advanceTimersByTimeAsync(200_000);
  drop(new Error('ECONNRESET')); await jest.advanceTimersByTimeAsync(0);
  fetch.mockImplementation(() => Promise.resolve('back'));
  expect(await attempt(reads, '/slow')).toBe('back'); expect(fetch).toHaveBeenCalledTimes(2);
});

it('gives up a read for good only at its limit', async () => {
  const signals: AbortSignal[] = [];
  const reads = new AddressSummaryReads((_, signal) => new Promise((resolve, reject) => {
    signals.push(signal); signal.addEventListener('abort', () => reject(new Error('ended')));
  }), 1, 1000, 'summary', 1, 60_000);
  void attempt(reads, '/slow'); await jest.advanceTimersByTimeAsync(59_000);
  expect(signals[0].aborted).toBe(false);
  await jest.advanceTimersByTimeAsync(1000);
  expect(signals[0].aborted).toBe(true);
  void attempt(reads, '/slow'); await jest.advanceTimersByTimeAsync(0);
  expect(signals).toHaveLength(2);
});

it('states long work and how much is open, and never the address', async () => {
  const source = index(), reads = new AddressSummaryReads(source.fetch, HISTORY_READS_AT_ONCE, 30_000, 'history');
  void attempt(reads, '/slow-bc1qsecret'); await jest.advanceTimersByTimeAsync(45_000); await source.finish('/slow-bc1qsecret');
  expect(events()).toEqual([
    { kind: 'history', event: 'overdue', elapsedMs: 30_000, readers: 0, running: 0, overdue: 1, waiting: 0 },
    { kind: 'history', event: 'ended', elapsedMs: 45_000, readers: 0, running: 0, overdue: 0, waiting: 0 },
  ]);
  expect(JSON.stringify((logger.warn as jest.Mock).mock.calls)).not.toContain('bc1q');
});
