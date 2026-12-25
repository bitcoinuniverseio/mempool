import http from 'http';
import net from 'net';
import express from 'express';
import config from '../config';

jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn(), notice: jest.fn() } }));

type Relay = 'ok' | 'refuses' | 'hangs up' | 'silent' | 'is gone';
const ANSWERS = { getblockchaininfo: { chain: 'main', blocks: 20, headers: 20, bestblockhash: '0'.repeat(64) }, getindexinfo: {}, getmempoolinfo: { loaded: true, size: 5 },
  getnetworkinfo: { version: 310000, connections: 9 }, getpeerinfo: [], getblock: { tx: [] } } as Record<string, unknown>;
const STATUS_CALLS = ['getblockchaininfo', 'getindexinfo', 'getmempoolinfo', 'getnetworkinfo', 'getpeerinfo'];
const SECTIONS = ['chain', 'indexes', 'mempool', 'network', 'peers'];

/**
 * The page shares the connections of all bulk work. It can be late because this backend
 * has no connection free, or because the relay or the node fails. Real route, client and sockets.
 */
describe('why the node page has no answer', () => {
  const SOCKETS = 2;
  let relay: Relay = 'ok', holdBlocks = false, port: number, origin: string, client: any, server: http.Server, web: http.Server;
  const arrived: string[] = [], held: (() => void)[] = [], sockets = new Set<net.Socket>();
  const stages: { method: string; queue: number; answer: number }[] = [];

  const start = (at: number): Promise<number> => new Promise(resolve => {
    server = http.createServer((req, res) => {
      let body = ''; req.on('data', chunk => body += chunk);
      req.on('end', () => {
        const { method, id } = JSON.parse(body); arrived.push(method);
        const answer = (): void => { res.end(JSON.stringify({ id, result: ANSWERS[method], error: null })); };
        if (method === 'getblock' ? holdBlocks : relay === 'silent') { held.push(answer); return; }
        if (relay === 'refuses') { res.writeHead(503); res.end('{"error":"queue full"}'); return; }
        if (relay === 'hangs up') { req.socket.destroy(); return; }
        answer();
      });
    });
    server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => undefined); });
    server.listen(at, '127.0.0.1', () => resolve((server.address() as net.AddressInfo).port));
  });
  const stop = async (): Promise<void> => { sockets.forEach(socket => socket.destroy()); await new Promise(resolve => server.close(resolve)); };
  const page = async (): Promise<{ status: number; ms: number; body: any; text: string }> => {
    const from = Date.now(), response = await fetch(origin + 'node/overview'), text = await response.text();
    return { status: response.status, ms: Date.now() - from, body: JSON.parse(text), text };
  };
  const recovers = async (): Promise<void> => {
    const from = Date.now(); let last = await page();
    while (SECTIONS.some(name => last.body[name].state !== 'ready') && Date.now() - from < 4_000) { await new Promise(resolve => setTimeout(resolve, 50)); last = await page(); }
    expect(SECTIONS.map(name => last.body[name].state)).toEqual(SECTIONS.map(() => 'ready'));
  };

  beforeAll(async () => {
    port = await start(0);
    // The live timeout. A silent node holds a call for a minute.
    Object.assign(config.CORE_RPC, { HOST: '127.0.0.1', PORT: port, USERNAME: 'fixture', PASSWORD: 'fixture', COOKIE: false, TIMEOUT: 60_000, MAX_SOCKETS: SOCKETS });
    const { runtimeTiming } = require('../rpc-api/rpc-timing');
    jest.spyOn(runtimeTiming, 'record').mockImplementation((method: any, at: any) => { stages.push({ method, queue: at.queue, answer: at.answer }); });
    client = require('../api/bitcoin/bitcoin-client').default;
    const app = express(); require('../api/node-console/node-console.routes').default.initRoutes(app);
    web = app.listen(0, '127.0.0.1'); await new Promise(resolve => web.once('listening', resolve));
    origin = 'http://127.0.0.1:' + (web.address() as net.AddressInfo).port + config.MEMPOOL.API_URL_PREFIX;
    await recovers();
  });
  beforeEach(() => { arrived.length = 0; stages.length = 0; });
  afterAll(async () => { client.rpc.agent.destroy(); await stop(); await new Promise(resolve => web.close(resolve)); });

  it('backend: with every connection taken, the node is never asked and the wait counts as queue', async () => {
    holdBlocks = true;
    const blocks = Array.from({ length: SOCKETS }, () => client.getBlock('0'.repeat(64), 2));
    while (held.length < SOCKETS) { await new Promise(resolve => setTimeout(resolve, 5)); }
    const { status, ms, body } = await page();
    expect({ status, late: ms > 10_000 }).toEqual({ status: 200, late: false });
    expect(SECTIONS.map(name => body[name].state)).toEqual(SECTIONS.map(() => 'unavailable'));
    expect(arrived.filter(method => STATUS_CALLS.includes(method))).toEqual([]);
    holdBlocks = false; held.splice(0).forEach(answer => answer()); await Promise.all(blocks);
    await recovers();
    const chain = stages.find(stage => stage.method === 'bulk getblockchaininfo')!;
    expect(chain.queue).toBeGreaterThan(7_000); expect(chain.answer).toBeLessThan(1_000);
  }, 20_000);

  it('node: when it is silent, it was asked once and the wait counts as answer', async () => {
    relay = 'silent';
    const { status, ms, body } = await page();
    expect({ status, late: ms > 10_000 }).toEqual({ status: 200, late: false });
    expect(SECTIONS.map(name => body[name].state)).toEqual(SECTIONS.map(() => 'unavailable'));
    expect(arrived).toEqual(['getblockchaininfo']);
    relay = 'ok'; held.splice(0).forEach(answer => answer());
    await recovers();
    const chain = stages.find(stage => stage.method === 'bulk getblockchaininfo')!;
    expect(chain.answer).toBeGreaterThan(7_000); expect(chain.queue).toBeLessThan(1_000);
  }, 20_000);

  it.each(['refuses', 'hangs up', 'is gone'] as Relay[])('relay: when it %s, the page says so at once and names no internal address', async how => {
    relay = how; if (how === 'is gone') { await stop(); }
    const { status, ms, body, text } = await page();
    expect({ status, slow: ms > 3_000 }).toEqual({ status: 200, slow: false });
    expect(SECTIONS.map(name => body[name].state)).toEqual(SECTIONS.map(() => 'unavailable'));
    expect(text).not.toMatch(/127\.0\.0\.1|localhost|:\d{4,5}\b(?!Z)/);
    relay = 'ok'; if (how === 'is gone') { await start(port); }
    await recovers();
  }, 20_000);
});
