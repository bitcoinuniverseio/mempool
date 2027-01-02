import { defaultMock, isolatedBackend, quietLogger } from '../../test-support/isolated-backend-helper';
import { MempoolIndex } from '../api/mempool-index';
import { MainThreadTurn } from '../api/main-thread-turn';

const MINUTES = 60_000;
const ids = (count: number, prefix = 't') => Array.from({ length: count }, (_, n) => `${prefix}${n}`);

function fixture(secondNode = false) {
  const node = { info: async (): Promise<unknown> => ({ loaded: true }), second: async (): Promise<unknown> => ({}) };
  const config = { MEMPOOL: { BACKEND: 'electrum', CLEAR_PROTECTION_MINUTES: 20, USE_SECOND_NODE_FOR_MINFEE: secondNode },
    ESPLORA: { BATCH_QUERY_BASE_SIZE: 1000 }, REDIS: { ENABLED: false }, STATISTICS: { TX_PER_SECOND_SAMPLE_PERIOD: 150 } };
  const mempool = isolatedBackend('api/mempool.ts', {
    './mempool-index': { MempoolIndex }, './main-thread-turn': { MainThreadTurn },
    '../config': defaultMock(config), '../logger': quietLogger,
    './common': { Common: { stripTransaction: (tx: unknown) => tx } },
    './transaction-utils': defaultMock({ $getMempoolTransactionsExtended: async (txids: string[]) => txids.map(txid => ({ txid, vsize: 100 })),
      extendMempoolTransaction: (tx: unknown) => tx }),
    './loading-indicators': defaultMock({ setProgress: () => {} }),
    './bitcoin/bitcoin-api-factory': defaultMock({ $getMempoolTransactionsBatched: async (txids: string[]) =>
      ({ transactions: txids.map(txid => ({ txid, vsize: 100 })), departed: [], failedBatches: 0, slowestMs: 0 }) }),
    './bitcoin/bitcoin-client': defaultMock({ getMempoolInfo: () => node.info() }),
    './bitcoin/bitcoin-second-client': defaultMock({ getMempoolInfo: () => node.second() }),
    './rbf-cache': defaultMock({ freezeLiveBody: () => {}, saveInBackground: () => {} }),
  }).default;
  const polls: boolean[] = [];
  mempool.setObservedPollCallback((_added: unknown, _deleted: unknown, complete: boolean) => polls.push(complete));
  /** One turn of the main loop: the node's statement first, then its snapshot. A failed statement does not stop the loop. */
  const poll = async (txids: string[], loaded: boolean | 'no answer' = true) => {
    node.info = async () => { if (loaded === 'no answer') throw new Error('RPC transport failed'); return { loaded }; };
    await mempool.$updateMemPoolInfo().catch(() => {});
    await mempool.$updateMempool(txids, null, [], -1, 2000);
    return polls[polls.length - 1];
  };
  const size = () => Object.keys(mempool.getMempool()).length;
  return { mempool, node, poll, size };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a backend that starts while the node loads its mempool is not in sync until the node is done', async () => {
  const { mempool, poll } = fixture();
  expect(await poll(ids(541), false)).toBe(false);
  expect(mempool.isInSync()).toBe(false);
  expect(await poll(ids(3000))).toBe(true);
  expect(mempool.isInSync()).toBe(true);
});

test('fees come back with the first whole snapshot after a node restart, not when the timer ends', async () => {
  const { mempool, poll, size } = fixture();
  const before = ids(21_000);
  expect(await poll(before)).toBe(true);

  expect(await poll(before.slice(0, 38), false)).toBe(false);
  expect(await poll(before.slice(0, 20_000), false)).toBe(false);
  expect(size()).toBe(21_000);
  expect(mempool.isInSync()).toBe(false);

  jest.advanceTimersByTime(5 * MINUTES);
  expect(await poll([...before.slice(5), 'new'])).toBe(true);
  expect(mempool.isInSync()).toBe(true);
  expect(size()).toBe(20_996);
});

test('the timer of an ended protection does not end the next one', async () => {
  const { poll, size } = fixture();
  const before = ids(21_000);
  await poll(before);
  await poll(before.slice(0, 38), false);
  await poll(before);
  jest.advanceTimersByTime(15 * MINUTES);
  await poll(before.slice(0, 38)); // the node came back without its mempool
  jest.advanceTimersByTime(10 * MINUTES);
  expect(await poll(before.slice(0, 40))).toBe(false);
  expect(size()).toBe(21_000);
  jest.advanceTimersByTime(11 * MINUTES);
  expect(await poll(before.slice(0, 40))).toBe(true);
  expect(size()).toBe(40);
});

test('a node that loads for longer than the timer still removes nothing', async () => {
  const { poll, size } = fixture();
  const before = ids(21_000);
  await poll(before);
  await poll(before.slice(0, 38), false);
  jest.advanceTimersByTime(25 * MINUTES);
  expect(await poll(before.slice(0, 5_000), false)).toBe(false);
  expect(size()).toBe(21_000);
  expect(await poll(before.slice(0, 20_990))).toBe(true);
  expect(size()).toBe(20_990);
});

test('a small mempool is kept too, and one unanswered statement only skips that poll', async () => {
  const { mempool, poll, size } = fixture();
  await poll(ids(3_000));
  expect(await poll(ids(10), 'no answer')).toBe(false);
  expect(size()).toBe(3_000);
  expect(mempool.isInSync()).toBe(true); // the last complete poll keeps its own age limit
  expect(await poll(ids(2_999))).toBe(true);
  expect(size()).toBe(2_999);
});

test('the second node, used only for the minimum fee, does not decide whether the snapshot is whole', async () => {
  const { mempool, node, poll } = fixture(true);
  node.second = () => new Promise((_, reject) => setImmediate(() => reject(new Error('second node down'))));
  jest.useRealTimers();
  expect(await poll(ids(3_000))).toBe(true);
  expect(mempool.isInSync()).toBe(true);
});
