import http from 'http';
import { isolatedBackend, defaultMock, quietLogger } from '../../test-support/isolated-backend-helper';
import * as prevoutReads from '../api/bitcoin/prevout-reads';
import pLimit from '../utils/p-limit';
import { rpcPoolLimits } from '../rpc-api/pool-limits';
const { JsonRPC } = require('../rpc-api/jsonrpc');

type Call = { method: string; params: unknown[] };
type Answer = { result?: unknown; code?: number };

const raw = (txid: string) => ({ txid, version: 2, locktime: 0, size: 100, weight: 400, vin: [], vout: [] });
const ids = (count: number) => Array.from({ length: count }, (_, n) => `t${n}`);
const good = ({ method, params }: Call): Answer =>
  ({ result: method === 'getrawtransaction' ? raw(String(params[0])) : { fees: { base: 0.00000321 } } });

function fixture(call: (calls: Call[]) => Promise<Answer[]>) {
  const Api = isolatedBackend('api/bitcoin/bitcoin-api.ts', {
    './prevout-reads': prevoutReads,
    '../mempool': defaultMock({ isInSync: () => true }), '../../logger': quietLogger,
    '../../rpc-api/pool-limits': { rpcPoolLimits }, '../../utils/p-limit': defaultMock(pLimit),
    '../../config': defaultMock({ CORE_RPC: {}, ESPLORA: {} }),
  }).default;
  const client = { rpc: { call: jest.fn(call) }, getMempoolEntry: jest.fn() };
  return { api: new Api(client), client };
}
const txids = (read: { transactions: { txid: string }[] }) => read.transactions.map(tx => tx.txid);

test('one request carries each transaction and its fee entry', async () => {
  const { api, client } = fixture(async calls => calls.map(good));
  const read = await api.$getMempoolTransactionsBatched(ids(30));
  expect(txids(read)).toEqual(ids(30));
  expect(read.transactions.every((tx: { fee: number }) => tx.fee === 321)).toBe(true);
  expect(read).toMatchObject({ departed: [], failedBatches: 0 });
  expect(client.rpc.call).toHaveBeenCalledTimes(2);
  expect(client.getMempoolEntry).not.toHaveBeenCalled();
});

test('a transaction that has left the mempool is departed and costs its batch nothing', async () => {
  const { api } = fixture(async calls => calls.map(call => call.params[0] === 't3' ? { code: -5 } : good(call)));
  const read = await api.$getMempoolTransactionsBatched(ids(30));
  expect(txids(read)).toEqual(ids(30).filter(txid => txid !== 't3'));
  expect(read.departed).toEqual(['t3']);
});

test('a transaction mined since the snapshot is departed, not a mempool transaction without a fee', async () => {
  const { api } = fixture(async calls => calls.map(call => call.params[0] !== 't1' ? good(call)
    : call.method === 'getmempoolentry' ? { code: -5 } : { result: { ...raw('t1'), confirmations: 1, blockhash: 'b' } }));
  const read = await api.$getMempoolTransactionsBatched(ids(8));
  expect(txids(read)).not.toContain('t1');
  expect(read.departed).toEqual(['t1']);
});

test('no other node answer counts as departed', async () => {
  const { api } = fixture(async calls => calls.map(call => call.params[0] === 't3' ? { code: -28 }
    : call.params[0] === 't4' && call.method === 'getrawtransaction' ? { code: -5 } : good(call)));
  const read = await api.$getMempoolTransactionsBatched(ids(8));
  expect(txids(read)).toEqual(['t0', 't1', 't2', 't5', 't6', 't7']);
  expect(read.departed).toEqual([]);
});

test('a batch that fails is read again in small groups, not one by one', async () => {
  const { api, client } = fixture(async calls => {
    if (calls[0].params[0] === 't0') throw Object.assign(new Error('deadline'), { code: 'ETIMEDOUT' });
    return calls.map(good);
  });
  const read = await api.$getMempoolTransactionsBatched(ids(30));
  expect(txids(read).sort()).toEqual(ids(30).slice(5).sort());
  expect(read).toMatchObject({ departed: [], failedBatches: 1 });
  expect(client.rpc.call).toHaveBeenCalledTimes(2 + 5);
});

test('a node that answers no batch is not asked again for each transaction', async () => {
  const { api, client } = fixture(async () => { throw Object.assign(new Error('deadline'), { code: 'ETIMEDOUT' }); });
  await expect(api.$getMempoolTransactionsBatched(ids(500))).rejects.toMatchObject({ code: 'ETIMEDOUT' });
  expect(client.rpc.call).toHaveBeenCalledTimes(20);
});

test('a slow batch does not hold back the batches after it', async () => {
  let release: () => void = () => undefined;
  const slow = new Promise<void>(resolve => { release = resolve; });
  const { api, client } = fixture(async calls => {
    if (calls[0].params[0] === 't0') await slow;
    return calls.map(good);
  });
  const reading = api.$getMempoolTransactionsBatched(ids(25 * 30));
  for (let i = 0; i < 50 && client.rpc.call.mock.calls.length < 30; i++) await new Promise(resolve => setImmediate(resolve));
  expect(client.rpc.call).toHaveBeenCalledTimes(30);
  release();
  expect(txids(await reading)).toHaveLength(750);
});

test('the transport hands over a batch in part only when asked to', async () => {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => res.end(JSON.stringify(JSON.parse(body).map((call: { id: string }, i: number) =>
      i === 1 ? { id: call.id, result: null, error: { code: -5, message: 'private detail' } } : { id: call.id, result: i }).reverse())));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const client = new JsonRPC({ host: '127.0.0.1', port: (server.address() as { port: number }).port, timeout: 1000 });
  const calls = ['a', 'b', 'c'].map(method => ({ method, params: [] }));
  try {
    await expect(client.call(calls, [], { settled: true })).resolves.toEqual([{ result: 0 }, { code: -5 }, { result: 2 }]);
    await expect(client.call(calls, [])).rejects.toMatchObject({ code: -5 });
  } finally {
    client.agent.destroy();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test('out of sync, a fee costs one small read, never the whole mempool with details', async () => {
  const Api = isolatedBackend('api/bitcoin/bitcoin-api.ts', {
    './prevout-reads': prevoutReads,
    '../mempool': defaultMock({ isInSync: () => false, getMempool: () => ({}) }), '../../logger': quietLogger,
    '../../rpc-api/pool-limits': { rpcPoolLimits }, '../../utils/p-limit': defaultMock(pLimit),
    '../../config': defaultMock({ CORE_RPC: {}, ESPLORA: {} }),
  }).default;
  const client = {
    getRawTransaction: jest.fn(async (txid: string) => raw(txid)),
    getMempoolEntry: jest.fn(async () => ({ fees: { base: 0.00000321 } })),
    getRawMemPool: jest.fn(async () => ({ a: { fees: { base: 0.00000321 } }, b: { fees: { base: 0.00000321 } } })),
  };
  const api = new Api(client);
  const read = await Promise.all(['a', 'b'].map(txid => api.$getRawTransaction(txid)));
  expect(read.map((tx: { fee: number }) => tx.fee)).toEqual([321, 321]);
  expect(client.getRawMemPool).not.toHaveBeenCalled();
  expect(client.getMempoolEntry.mock.calls).toEqual([['a'], ['b']]);
});
