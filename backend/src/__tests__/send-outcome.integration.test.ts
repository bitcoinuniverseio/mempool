import http from 'http';
import net from 'net';
import express from 'express';
import { Transaction } from 'bitcoinjs-lib';
import config from '../config';

// Everything from the route to the node's socket is real. Only the node is a stand-in, and nothing leaves this machine.
for (const path of ['websocket-handler', 'fee-api', 'mempool-blocks', 'rbf-cache', 'difficulty-adjustment', 'cpfp', 'chain-tips', 'blocks']) { jest.doMock('../api/' + path, () => ({ __esModule: true, default: {} })); }
jest.doMock('../api/mempool', () => ({ __esModule: true, default: { getMempool: () => ({}) } }));
jest.doMock('../tasks/pools-updater', () => ({})); jest.doMock('../repositories/TransactionRepository', () => ({}));
jest.doMock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn(), notice: jest.fn() } }));

const transaction = new Transaction();
transaction.addInput(Buffer.alloc(32, 7), 0); transaction.addOutput(Buffer.from('51', 'hex'), 1000);
const hex = transaction.toHex(), txid = transaction.getId();
type Answer = { result: unknown } | { code: number } | { http: number } | 'dropped' | 'silent';

describe('what someone is told after sending a transaction', () => {
  let answer: Answer = { result: txid }, origin: string, client: any;
  const asked: string[] = [], servers: net.Server[] = [], sockets = new Set<net.Socket>();
  const listen = async (server: net.Server): Promise<number> => {
    servers.push(server); server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => undefined); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); return (server.address() as net.AddressInfo).port;
  };
  beforeAll(async () => {
    const port = await listen(http.createServer(async (req, res) => {
      let body = ''; for await (const chunk of req) { body += chunk; }
      const { id, method } = JSON.parse(body); asked.push(method);
      if (answer === 'silent') { return; }
      if (answer === 'dropped') { req.socket.destroy(); return; }
      if ('http' in answer) { res.writeHead(answer.http).end('Owned node temporarily unavailable\n'); return; }
      if ('code' in answer) { res.writeHead(500).end(JSON.stringify({ id, result: null, error: { code: answer.code, message: 'private words of the node' } })); return; }
      res.end(JSON.stringify({ id, result: answer.result, error: null }));
    }));
    Object.assign(config.MEMPOOL, { BACKEND: 'none', NETWORK: 'mainnet' }); // No address index is needed here.
    Object.assign(config.CORE_RPC, { HOST: '127.0.0.1', PORT: port, USERNAME: 'fixture', PASSWORD: 'fixture', COOKIE: false, TIMEOUT: 400 });
    const routes = require('../api/bitcoin/bitcoin.routes').default; client = require('../api/bitcoin/bitcoin-client').default;
    const app = express(); app.use(express.urlencoded({ extended: true })); app.use(express.text({ type: 'text/plain' })); app.use(express.json()); routes.initRoutes(app);
    origin = 'http://127.0.0.1:' + await listen(http.createServer(app)) + config.MEMPOOL.API_URL_PREFIX;
  }, 60_000);
  afterAll(async () => { client.rpc.agent.destroy(); sockets.forEach(socket => socket.destroy()); await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve)))); });
  beforeEach(() => { asked.length = 0; });

  const post = async (path: string, body: string, type: string, accept = 'application/json'): Promise<{ status: number; body: any; cache: string | null }> => {
    const response = await fetch(origin + path, { method: 'POST', body, headers: { 'content-type': type, accept } }), text = await response.text();
    let parsed: unknown = text; try { parsed = JSON.parse(text); } catch { /* Plain text. */ }
    return { status: response.status, body: parsed, cache: response.headers.get('cache-control') };
  };
  const ways = {
    'tx': (raw = hex) => post('tx', raw, 'text/plain'),
    'txs/package': (raw = hex) => post('txs/package', JSON.stringify([raw]), 'application/json'),
  };
  const unclear: [string, Answer][] = [['answers 503', { http: 503 }], ['drops the connection', 'dropped'], ['never answers', 'silent'], ['has a fault of its own', { code: -32603 }], ['is starting up', { code: -28 }]];

  it('passes on the transaction ID of a payment the node took', async () => {
    answer = { result: txid }; expect(await ways.tx()).toMatchObject({ status: 200, body: txid });
  });
  it.each(Object.keys(ways).flatMap(way => unclear.map(([name, given]) => [way, name, given] as const)))('%s: never says refused, and asks the node once, when it %s', async (way, _, given) => {
    answer = given; const told = await ways[way as keyof typeof ways]();
    expect(told).toMatchObject({ status: 503, cache: 'no-store', body: { outcome: 'unclear', txids: [txid], error: expect.stringContaining('may have been sent') } });
    expect(asked).toHaveLength(1);
    // Released callers search this text for these words and would take a match as "already sent".
    expect(JSON.stringify(told.body)).not.toMatch(/known|already/i);
  });
  it.each([-22, -25, -26, -27])('says refused only for the verdict %s of the node, without its private words', async code => {
    answer = { code };
    for (const way of Object.values(ways)) { const told = await way(); expect(told.status).toBe(400); expect(told.body.error).toContain(`{"code":${code}`); expect(JSON.stringify(told.body)).not.toContain('private'); }
  });
  it('says a transaction that is already in a block is already known, and says so of no other refusal', async () => {
    // The pattern Core's mempool provider uses to tell this from a failed payment.
    const alreadyKnown = /already (?:known|in mempool)|txn-already-known|already exists/i;
    answer = { code: -27 }; const { status, body } = await ways.tx();
    expect(status).toBe(400); expect(body.error).toMatch(alreadyKnown);
    for (const code of [-22, -25, -26]) { answer = { code }; expect((await ways.tx()).body.error).not.toMatch(alreadyKnown); }
  });
  it('refuses unreadable bytes without asking the node', async () => {
    answer = 'silent'; for (const way of Object.values(ways)) { expect((await way('zz')).status).toBe(400); expect((await way('0011')).status).toBe(400); }
    expect(asked).toEqual([]);
  });
  it.each([401, 403])('says nothing was sent when the relay turns the call away with %s', async status => {
    answer = { http: status }; for (const way of Object.values(ways)) { expect(await way()).toMatchObject({ status: 503, body: { outcome: 'not-sent' } }); }
  });
  it('tells a reader of plain text the same', async () => {
    answer = 'dropped'; expect(await post('tx', hex, 'text/plain', 'text/plain')).toMatchObject({ status: 503, body: expect.stringContaining('Look up the transaction ID') });
  });
  it('does not call a test failed when the node could not run it', async () => {
    answer = 'dropped'; expect(await post('txs/test', JSON.stringify([hex]), 'application/json')).toMatchObject({ status: 503, body: { outcome: 'not-sent' } });
    answer = { code: -26 }; expect((await post('txs/test', JSON.stringify([hex]), 'application/json')).status).toBe(400);
  });
});
