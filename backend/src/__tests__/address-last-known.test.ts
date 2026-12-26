jest.mock('../api/websocket-handler', () => ({}));
jest.mock('../api/fee-api', () => ({}));
jest.mock('../api/mempool-blocks', () => ({}));
jest.mock('../api/bitcoin/bitcoin-api-factory', () => {
  const refused = jest.fn(async () => { throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:50011'), { code: 'ECONNREFUSED' }); });
  return { __esModule: true, default: { $getAddress: refused, $getAddressTransactions: refused, $getAddressUtxos: refused } };
});
jest.mock('../api/common', () => ({ Common: {} }));
jest.mock('../api/backend-info', () => ({ getBackendInfo: jest.fn() }));
jest.mock('../api/transaction-utils', () => ({}));
jest.mock('../api/loading-indicators', () => ({}));
jest.mock('../api/blocks', () => ({ __esModule: true, default: { getBlocks: jest.fn() } }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({}));
jest.mock('../api/difficulty-adjustment', () => ({}));
jest.mock('../repositories/TransactionRepository', () => ({}));
jest.mock('../api/cpfp', () => ({}));
jest.mock('../tasks/pools-updater', () => ({}));
jest.mock('../api/chain-tips', () => ({}));

import { createHash } from 'crypto';
import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import config from '../config';
import blocks from '../api/blocks';
import bitcoinRoutes from '../api/bitcoin/bitcoin.routes';
import { classifyAddressError } from '../api/bitcoin/address-errors';
import { KnownBlock, LastKnownAddressReader } from '../api/bitcoin/address-last-known';
import { OperatedIndex } from '../api/bitcoin/operated-index';

const id = (text: string): string => createHash('sha256').update(text).digest('hex');
const GENESIS = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';
const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const PAID = id('paid'), EARLIER = id('earlier');
const minutesAgo = (minutes: number): number => Math.floor(Date.now() / 1000) - minutes * 60;
const held = (from: number, to: number, age = 0): KnownBlock[] => Array.from({ length: to - from + 1 }, (_, index) => ({
  height: from + index, id: id(`block${from + index}`), timestamp: minutesAgo(age + (to - from - index) * 10),
  extras: { coinbaseAddress: `miner${from + index}`, coinbaseAddresses: [`miner${from + index}`] },
}));

/** An electrs with headers up to `tip` and address history written up to `written`. */
const index = { tip: 0, written: 0, genesis: GENESIS, hash: (height: number): string => id(`block${height}`), hang: false, slow: 0, afterRead: (): void => undefined, asked: [] as string[] };
const stats = (funded: number, spent: number) => ({ funded_txo_count: funded ? 1 : 0, funded_txo_sum: funded, spent_txo_count: spent ? 1 : 0, spent_txo_sum: spent, tx_count: 1 });
const row = (txid: string, height: number, tx_position = 7) => ({ txid, value: -800, height, time: 1_798_000_000, tx_position });
function answer(url: string): [number, unknown] {
  const { pathname } = new URL(url, 'http://index');
  if (pathname === '/blocks/tip/height') { return [200, index.tip]; }
  let match = /^\/block-height\/(\d+)$/.exec(pathname);
  if (match) { return Number(match[1]) > index.tip ? [404, 'Block not found'] : [200, match[1] === '0' ? index.genesis : index.hash(Number(match[1]))]; }
  match = /^\/address\/miner(\d+)\/txs\/summary$/.exec(pathname);
  if (match) { const height = Number(match[1]); return [200, height <= index.written ? [row(id(`payout${height}`), height), row(id(`coinbase${height}`), height, 0)] : [row(id('older payout'), 60)]]; }
  if (pathname === `/address/${ADDRESS}`) { index.afterRead(); return [200, { address: ADDRESS, chain_stats: stats(1000, 200), mempool_stats: stats(50, 0) }]; }
  match = new RegExp(`^/address/${ADDRESS}/txs/summary(?:/([0-9a-f]{64}))?$`).exec(pathname);
  if (match) { return match[1] === PAID ? [200, []] : match[1] ? [422, 'after_txid not found'] : [200, [row(PAID, 97), row(EARLIER, 60)]]; }
  return [400, 'invalid address'];
}
const listen = (server: http.Server): Promise<string> => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
const electrs = http.createServer((req, res) => {
  index.asked.push(req.url!);
  // Light mode with a dead node: whole transactions never arrive, so nothing may ask for one.
  if (index.hang || /\/txs(\/chain)?(\?|$)|^\/tx\//.test(req.url!)) { return; }
  const [status, body] = answer(req.url!);
  const send = (): void => { res.statusCode = status; res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  if (index.slow && req.url!.startsWith('/address/')) { setTimeout(send, index.slow); } else { send(); }
});
let origin = '', api: http.Server, base = '';
const previous = { backend: config.MEMPOOL.BACKEND, network: config.MEMPOOL.NETWORK };
beforeAll(async () => {
  origin = await listen(electrs);
  config.MEMPOOL.BACKEND = 'electrum'; config.MEMPOOL.NETWORK = 'mainnet'; config.ELECTRUM.INDEX_HTTP_URL = origin;
  const app = express(); bitcoinRoutes.initRoutes(app); api = http.createServer(app);
  base = await listen(api) + config.MEMPOOL.API_URL_PREFIX;
});
afterAll(() => {
  config.MEMPOOL.BACKEND = previous.backend; config.MEMPOOL.NETWORK = previous.network; delete config.ELECTRUM.INDEX_HTTP_URL;
  for (const server of [electrs, api]) { server.closeAllConnections(); server.close(); }
});
let known: KnownBlock[];
beforeEach(() => {
  Object.assign(index, { tip: 100, written: 100, genesis: GENESIS, hash: (height: number) => id(`block${height}`), hang: false, slow: 0, afterRead: () => undefined, asked: [] });
  known = held(90, 100);
  jest.mocked(blocks.getBlocks).mockImplementation(() => known as any);
});
const reader = (budget = 3000, network = 'mainnet'): LastKnownAddressReader => new LastKnownAddressReader(new OperatedIndex(origin, network, () => known, budget), budget);
const reason = (read: Promise<unknown>): Promise<string> => read.then(() => 'answered', classifyAddressError);

describe('what a last known address answer says about itself', () => {
  it('names the block it is complete to, how far behind that is, and its limits', async () => {
    index.tip = index.written = 98;
    const result = await reader().summary(ADDRESS);
    expect(result).toMatchObject({
      address: ADDRESS, asOf: { heightAtomic: '98', blockHash: id('block98'), blockTime: known[8].timestamp },
      knownTip: { heightAtomic: '100', blockHash: id('block100') }, behindKnownTip: 2,
      unconfirmed: 'partial', spendable: false, chain_stats: stats(1000, 200), mempool_stats: stats(50, 0),
    });
  });
  it('names the last written block, not the newer header tip', async () => {
    index.written = 99;
    expect((await reader().summary(ADDRESS)).asOf.heightAtomic).toBe('99');
  });
  it('pages through history with the same labels', async () => {
    const first = await reader().history(ADDRESS, '');
    expect(first.transactions.map(tx => tx.txid)).toEqual([PAID, EARLIER]);
    expect(first.transactions[0]).toEqual({ txid: PAID, value: -800, height: 97, time: 1_798_000_000 });
    expect(first).toMatchObject({ unconfirmed: 'partial', spendable: false, asOf: { heightAtomic: '100' } });
    expect((await reader().history(ADDRESS, PAID)).transactions).toEqual([]);
  });
});

describe('history reads as slow as on the live index', () => {
  // Measured on 2026-12-23: 2.3 seconds for one miner's history, 1 ms for a block hash.
  it('waits longer for history than for a block hash', async () => {
    index.slow = 400;
    const selected = new LastKnownAddressReader(new OperatedIndex(origin, 'mainnet', () => known, 200));
    expect(await reason(selected.summary(ADDRESS))).toBe('answered');
  });
  it('proves a block once, but compares its hash every time', async () => {
    let clock = Date.now();
    const selected = new LastKnownAddressReader(new OperatedIndex(origin, 'mainnet', () => known, 3000, () => clock), 3000, () => clock);
    const proofs = (): number => index.asked.filter(path => path.startsWith('/address/miner')).length;
    await selected.summary(ADDRESS);
    clock += 6000;
    await selected.history(ADDRESS, '');
    expect(proofs()).toBe(1);
    clock += 10 * 60_000;
    await selected.summary(ADDRESS);
    expect(proofs()).toBe(2);
    clock += 6000; index.hash = height => id(`fork${height}`);
    expect(await reason(selected.summary(ADDRESS))).toBe('address-source-disagreement');
  });
});

describe('when it refuses to answer', () => {
  it.each<[string, () => void, string]>([
    ['another chain', () => { index.genesis = id('other chain'); }, 'address-source-disagreement'],
    ['another branch', () => { index.hash = height => id(`fork${height}`); }, 'address-source-disagreement'],
    ['a reorganisation during the read', () => { index.afterRead = () => { index.hash = height => id(`fork${height}`); }; }, 'address-source-disagreement'],
    ['our own chain moving off that block', () => { index.afterRead = () => { known = known.slice(0, -1); }; }, 'address-source-disagreement'],
    ['history that is not written near the tip', () => { index.written = 90; }, 'address-backend-syncing'],
    ['an index older than every block we hold', () => { index.tip = index.written = 80; }, 'address-backend-syncing'],
    ['a block that is too old', () => { known = held(90, 100, 13 * 60); }, 'address-backend-syncing'],
    ['no chain of our own yet', () => { known = []; }, 'address-backend-syncing'],
  ])('refuses %s', async (_name, arrange, code) => {
    arrange();
    expect(await reason(reader().summary(ADDRESS))).toBe(code);
  });
  it('refuses a network it cannot tell apart', async () => {
    expect(await reason(reader(3000, 'signet').summary(ADDRESS))).toBe('address-backend-syncing');
  });
  it('stops at its deadline, and works again afterwards', async () => {
    const selected = reader(300);
    index.hang = true;
    expect(await reason(selected.summary(ADDRESS))).toBe('address-query-timeout');
    electrs.closeAllConnections(); index.hang = false;
    expect(await reason(selected.summary(ADDRESS))).toBe('answered');
  });
  it('one caller leaving does not fail the others', async () => {
    const selected = reader(), leaving = new AbortController();
    const [left, stayed] = [reason(selected.summary(ADDRESS, leaving.signal)), reason(selected.summary(ADDRESS))];
    leaving.abort();
    expect([await left, await stayed]).toEqual(['address-query-timeout', 'answered']);
    expect(index.asked.filter(path => path === '/blocks/tip/height')).toHaveLength(1);
  });
  it.each(['https://127.0.0.1:3001', 'http://index.example.invalid', 'http://user:pass@127.0.0.1:3001', 'http://127.0.0.1:3001/api'])('accepts only an operated loopback index, not %s', url => {
    expect(() => new OperatedIndex(url, 'mainnet', () => known)).toThrow();
  });
});

describe('the routes while the live address index is refused', () => {
  const get = async (path: string): Promise<{ status: number; body: any; cache: string | null }> => {
    const response = await fetch(`${base}address/${path}`), text = await response.text();
    let body: any = text; try { body = JSON.parse(text); } catch { /* A plain text error. */ }
    return { status: response.status, body, cache: response.headers.get('cache-control') };
  };
  it('keeps every live route failing, so no reader takes old data for current', async () => {
    for (const path of [ADDRESS, `${ADDRESS}/txs`, `${ADDRESS}/utxo`]) {
      expect(await get(path)).toMatchObject({ status: 502, body: { code: 'upstream-unavailable' } });
    }
  });
  it('answers the labelled routes, uncached, and has none for spendable outputs', async () => {
    expect(await get(`${ADDRESS}/last-known`)).toMatchObject({ status: 200, cache: 'no-store', body: { spendable: false, asOf: { heightAtomic: '100' } } });
    expect((await get(`${ADDRESS}/last-known/txs`)).body.transactions).toHaveLength(2);
    expect((await get(`${ADDRESS}/last-known/utxo`)).status).toBe(404);
  });
  it('reports a disagreement as one, and an outage as an outage, with no balance in either', async () => {
    index.hash = height => id(`fork${height}`);
    for (const path of ['last-known', 'last-known/txs']) {
      const { status, body } = await get(`${ADDRESS}/${path}`);
      expect([status, body.code]).toEqual([409, 'address-source-disagreement']);
      expect(Object.keys(body).sort()).toEqual(['code', 'error']);
    }
  });
  it('reports an index that is down too as an outage', async () => {
    index.hang = true;
    const { status, body } = await get(`${ADDRESS}/last-known`);
    electrs.closeAllConnections();
    expect([status, body.code]).toEqual([504, 'address-query-timeout']);
    expect(Object.keys(body).sort()).toEqual(['code', 'error']);
  });
  it('labels every answer unspendable, however stale, and names no output to spend', async () => {
    for (const behind of [0, 1, 5]) {
      index.tip = index.written = 100 - behind;
      jest.mocked(blocks.getBlocks).mockImplementation(() => known as any);
      const bodies = [await reader().summary(ADDRESS), await reader().history(ADDRESS, ''), await reader().history(ADDRESS, PAID)];
      for (const body of bodies) {
        expect(body).toMatchObject({ spendable: false, unconfirmed: 'partial', behindKnownTip: behind, asOf: { heightAtomic: String(100 - behind) } });
        expect(JSON.stringify(body)).not.toMatch(/"(utxos?|balance|available|confirmed_balance)"/i);
      }
    }
  });
  it('tells a wrong address and an unknown cursor from a failing index', async () => {
    expect(await get(`1BoatSLRHtKNngkdXEeobR76b53LETtpyX/last-known`)).toMatchObject({ status: 400, body: { code: 'invalid-address' } });
    expect((await get(`${ADDRESS}/last-known/txs?after_txid=${id('elsewhere')}`)).status).toBe(404);
    expect((await get(`${ADDRESS}/last-known/txs?after_txid=x`)).status).toBe(404);
  });
});
