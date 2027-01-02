import { defaultMock, isolatedBackend, quietLogger } from '../../test-support/isolated-backend-helper';
import { MempoolIndex } from '../api/mempool-index';
import { MainThreadTurn } from '../api/main-thread-turn';

function fixture(entry: (txid: string) => Promise<unknown>, fetched: string[], secondRead: string[] = [], batched?: (txids: string[]) => Promise<unknown>, redis = false) {
  const reads = new Map<string, number>();
  const config = { MEMPOOL: { BACKEND: 'electrum', CLEAR_PROTECTION_MINUTES: 20 }, ESPLORA: { BATCH_QUERY_BASE_SIZE: 1000 }, REDIS: { ENABLED: redis } };
  const saveInBackground = jest.fn();
  const mempool = isolatedBackend('api/mempool.ts', {
    './mempool-index': { MempoolIndex }, './main-thread-turn': { MainThreadTurn },
    '../config': defaultMock(config), '../logger': quietLogger,
    './common': { Common: { stripTransaction: (tx: unknown) => tx } },
    './transaction-utils': defaultMock({ $getMempoolTransactionsExtended: async (txids: string[]) =>
      txids.filter(txid => {
        reads.set(txid, (reads.get(txid) ?? 0) + 1);
        return fetched.includes(txid) || (secondRead.includes(txid) && reads.get(txid) === 2);
      }).map(txid => ({ txid, vsize: 100 })), extendMempoolTransaction: (tx: unknown) => tx }),
    './loading-indicators': defaultMock({ setProgress: () => {} }),
    './bitcoin/bitcoin-api-factory': defaultMock(batched ? { $getMempoolTransactionsBatched: batched } : {}),
    './bitcoin/bitcoin-client': defaultMock({ getMempoolEntry: entry }),
    './rbf-cache': defaultMock({ freezeLiveBody: () => {}, updateCache: () => redis ? Promise.reject(new Error('controlled refusal')) : new Promise(() => {}), saveDue: async () => {}, saveInBackground }),
    './redis-cache': defaultMock({ $addTransaction: async () => {}, $flushTransactions: async () => {}, $removeTransactions: async () => {} }),
  }).default;
  const polls: boolean[] = [];
  mempool.setObservedPollCallback((_added: unknown, _deleted: unknown, complete: boolean) => polls.push(complete));
  return { mempool, polls, reads, saveInBackground };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const batch = (read: string[], departed: string[] = []) =>
  ({ transactions: read.map(txid => ({ txid, vsize: 100 })), departed, failedBatches: 0, slowestMs: 0 });

const gone = () => Promise.reject(Object.assign(new Error('Transaction not in mempool'), { code: -5 }));

test('a snapshot txid the node no longer holds does not make the poll incomplete', async () => {
  const { mempool, polls } = fixture(gone, ['a', 'b']);
  await mempool.$updateMempool(['a', 'b', 'replaced'], null, [], -1, 2000);
  expect(polls).toEqual([true]);
  expect(mempool.isInSync()).toBe(true);
});

test('a txid the node still holds is read once more in the same poll', async () => {
  const { mempool, polls, reads } = fixture(async () => ({ fees: {} }), ['a', 'b'], ['flaky']);
  await mempool.$updateMempool(['a', 'b', 'flaky'], null, [], -1, 2000);
  expect(polls).toEqual([true]);
  expect(Object.keys(mempool.getMempool()).sort()).toEqual(['a', 'b', 'flaky']);
  expect(reads.get('flaky')).toBe(2);
});

test('a txid that stays unreadable, or that the node cannot answer for, keeps the poll incomplete', async () => {
  for (const entry of [async () => ({ fees: {} }), () => Promise.reject(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))]) {
    const { mempool, polls, reads } = fixture(entry, ['a', 'b']);
    await mempool.$updateMempool(['a', 'b', 'held'], null, [], -1, 2000);
    expect(polls).toEqual([false]);
    expect(mempool.isInSync()).toBe(false);
    expect(reads.get('held')).toBeLessThanOrEqual(2);
  }
});

test('new snapshot transactions are read in batches and only the remainder one by one', async () => {
  const ids = Array.from({ length: 10 }, (_, n) => `t${n}`);
  const batched = jest.fn(async (txids: string[]) => batch(txids.filter(txid => txid !== 't9')));
  const { mempool, polls, reads } = fixture(gone, ['t9'], [], batched);
  await mempool.$updateMempool(ids, null, [], -1, 2000);
  expect(batched).toHaveBeenCalledWith(ids);
  expect([...reads.keys()]).toEqual(['t9']);
  expect(Object.keys(mempool.getMempool()).sort()).toEqual(ids);
  expect(polls).toEqual([true]);
});

test('a departed transaction in a batch is not asked for again and the poll is complete', async () => {
  const ids = Array.from({ length: 10 }, (_, n) => `t${n}`);
  const entry = jest.fn(gone);
  const { mempool, polls, reads } = fixture(entry, [], [], async txids => batch(txids.filter(txid => txid !== 't9'), ['t9']));
  await mempool.$updateMempool(ids, null, [], -1, 2000);
  expect(polls).toEqual([true]);
  expect(reads.size).toBe(0);
  expect(entry).not.toHaveBeenCalled();
  expect(Object.keys(mempool.getMempool())).not.toContain('t9');
});

test('a slow first read still gets its second reads, so the poll is complete', async () => {
  const { mempool, polls, reads } = fixture(async () => { jest.setSystemTime(Date.now() + 400_000); return { fees: {} }; }, ['a', 'b'], ['flaky']);
  await mempool.$updateMempool(['a'], null, [], -1, 2000);
  expect(mempool.isInSync()).toBe(true);
  await mempool.$updateMempool(['a', 'b', 'flaky'], null, [], -1, 2000);
  expect(reads.get('flaky')).toBe(2);
  expect(polls).toEqual([true, true]);
});

test('a poll reports when its snapshot was taken apart from when it finished', async () => {
  const { mempool } = fixture(async () => { jest.setSystemTime(Date.now() + 400_000); return { fees: {} }; }, ['a'], ['flaky']);
  const observed = jest.fn();
  mempool.setObservedPollCallback(observed);
  const snapshotAt = Date.now() - 5_000;
  await mempool.$updateMempool(['a', 'flaky'], null, [], -1, 2000, snapshotAt);
  expect(observed).toHaveBeenCalledWith(expect.anything(), expect.anything(), true, { snapshotAt, completedAt: snapshotAt + 405_000 });
});

test('a disk that never finishes writing replacement history does not hold the poll', async () => {
  const { mempool, polls, saveInBackground } = fixture(gone, ['a']); // its updateCache never settles
  await mempool.$updateMempool(['a'], null, [], -1, 2000);
  expect(polls).toEqual([true]);
  expect(saveInBackground).toHaveBeenCalledTimes(1);
  expect(mempool.getLastMempoolUpdateAt()).not.toBeNull();
});

test('history that cannot be saved does not cost a poll its observation with Redis either', async () => {
  const { mempool, polls } = fixture(gone, ['a'], [], undefined, true);
  await mempool.$updateMempool(['a'], null, [], -1, 2000);
  await mempool.$updateMempool(['a'], null, [], -1, 2000);
  expect(polls).toEqual([true, true]);
});
