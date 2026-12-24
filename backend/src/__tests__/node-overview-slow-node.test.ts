const waiting: (() => void)[] = [];
const calls: string[] = [];
let busyFrom = Infinity;

jest.mock('../api/bitcoin/bitcoin-client', () => {
  const answer = (method: string, value: unknown) => (): Promise<unknown> => {
    calls.push(method);
    return calls.length <= busyFrom ? Promise.resolve(value) : new Promise((resolve) => waiting.push(() => resolve(value)));
  };
  return { __esModule: true, default: {
    getBlockchainInfo: answer('chain', { chain: 'main', blocks: 981404, headers: 981404 }),
    getIndexInfo: answer('indexes', {}),
    getMempoolInfo: answer('mempool', { loaded: false, size: 541 }),
    getNetworkInfo: answer('network', { version: 310000 }),
    getPeerInfo: answer('peers', []),
  } };
});

import { $nodeOverview, OVERVIEW_DEADLINE_MS } from '../api/node-console/node-console';

const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
/** Answers every read that waits, and those that follow, until the shared round has ended. */
const release = async () => { busyFrom = Infinity; waiting.splice(0).forEach((go) => go()); await settle(); };

beforeEach(() => { jest.useFakeTimers(); calls.length = 0; busyFrom = Infinity; });
afterEach(async () => { await release(); jest.useRealTimers(); });

test('a node that stops answering still gives a page with what it said, before the gateway gives up', async () => {
  busyFrom = 1;
  const page = $nodeOverview();
  await settle();
  jest.advanceTimersByTime(OVERVIEW_DEADLINE_MS);
  const overview = await page;
  expect(OVERVIEW_DEADLINE_MS).toBeLessThan(15_000);
  expect(overview.chain).toMatchObject({ state: 'ready', data: { blocks: 981404 } });
  for (const missing of [overview.indexes, overview.mempool, overview.network, overview.peers]) {
    expect(missing).toEqual({ state: 'unavailable', data: null, reason: 'The node is busy and has not answered this yet.' });
  }
});

test('many visitors of a slow node cause one read, and their page carries the time of that read', async () => {
  busyFrom = 1;
  const first = $nodeOverview();
  await settle();
  jest.advanceTimersByTime(OVERVIEW_DEADLINE_MS);
  const { observedAt } = await first;
  const others = Promise.all(Array.from({ length: 20 }, () => $nodeOverview()));
  await settle();
  jest.advanceTimersByTime(OVERVIEW_DEADLINE_MS);
  expect((await others).map((page) => page.observedAt)).toEqual(Array(20).fill(observedAt));
  expect(calls).toEqual(['chain', 'indexes']);
});

test('once the node answers again, a new visit reads everything anew', async () => {
  busyFrom = 0;
  const slow = $nodeOverview();
  await settle();
  jest.advanceTimersByTime(OVERVIEW_DEADLINE_MS);
  expect((await slow).chain.state).toBe('unavailable');
  await release();
  calls.length = 0;
  jest.advanceTimersByTime(60_000);
  const overview = await $nodeOverview();
  expect(calls).toEqual(['chain', 'indexes', 'mempool', 'network', 'peers']);
  expect([overview.chain, overview.indexes, overview.mempool, overview.network, overview.peers].map((s) => s.state)).toEqual(Array(5).fill('ready'));
  expect(Date.parse(overview.observedAt)).toBe(Date.now());
});
