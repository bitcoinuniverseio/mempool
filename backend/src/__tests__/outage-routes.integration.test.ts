import { createHash } from 'crypto';
import http from 'http';
import net from 'net';
import { monitorEventLoopDelay } from 'perf_hooks';
import express from 'express';
import config from '../config';

// Everything from the route to the sockets is real. Only the three sources are stand-ins.
for (const path of ['websocket-handler', 'fee-api', 'mempool-blocks', 'rbf-cache', 'difficulty-adjustment', 'cpfp', 'chain-tips', 'blocks']) { jest.doMock('../api/' + path, () => ({ __esModule: true, default: { getBlocks: () => [] } })); }
jest.doMock('../api/mempool', () => ({ __esModule: true, default: { getMempool: () => ({}), getFirstSeenForTransactions: () => [], isInSync: () => true } }));
jest.doMock('../tasks/pools-updater', () => ({})); jest.doMock('../repositories/TransactionRepository', () => ({}));
jest.doMock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn(), notice: jest.fn() } }));
// Same rules, shorter waits.
jest.doMock('../api/bitcoin/electrum-silence', () => {
  const actual = jest.requireActual('../api/bitcoin/electrum-silence');
  return { ...actual, ElectrumSilence: class extends actual.ElectrumSilence { constructor(client: unknown, report: unknown) { super(client, report, 300, 2000); } } };
});

// 'frozen' answers what it was asked once it goes on; 'silent until restarted' closes those connections instead.
type Mode = 'ok' | 'status 503' | 'dropped' | 'frozen' | 'silent until restarted';
const FAILURES: Mode[] = ['status 503', 'dropped', 'frozen', 'silent until restarted'];
const id = (n: number): string => n.toString(16).padStart(64, '0');
// A chain whose hashes really follow from its headers, because the reader recomputes them.
const header = (height: number): string => height.toString(16).padStart(160, '0');
const sha = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest();
const hash = (height: number): string => sha(sha(Buffer.from(header(height), 'hex'))).reverse().toString('hex');
const address = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', txid = id(0xabc);
const stats = (sum: number): object => ({ funded_txo_count: sum ? 1 : 0, funded_txo_sum: sum, spent_txo_count: 0, spent_txo_sum: 0, tx_count: sum ? 1 : 0 });
const row = { txid, version: 2, locktime: 0, size: 100, vin: [{ txid: id(1), vout: 0, sequence: 1, is_coinbase: false, scriptsig: '', scriptsig_asm: '', witness: [], prevout: { value: 200, scriptpubkey: '51' } }],
  vout: [{ value: 100, scriptpubkey: '51', scriptpubkey_asm: '', scriptpubkey_type: 'unknown' }], fee: 100, weight: 400, status: { confirmed: true, block_height: 20, block_hash: hash(20), block_time: 1000 } };
const verbose = { txid, hash: txid, version: 2, size: 100, vsize: 100, weight: 400, locktime: 0, hex: '00', vin: [{ coinbase: '51', sequence: 1 }],
  vout: [{ value: 0.000001, n: 0, scriptPubKey: { hex: '51', asm: '1', type: 'nonstandard' } }], blockhash: hash(20), confirmations: 1, time: 1000, blocktime: 1000 };

const core = (method: string, params: any[]): unknown => ({ getblockchaininfo: { chain: 'main', blocks: 20, headers: 20, bestblockhash: hash(20), initialblockdownload: false }, getblockcount: 20,
  getblockhash: hash(params[0] ?? 0), validateaddress: { isvalid: true, scriptPubKey: '51' }, getrawtransaction: params[1] ? verbose : '00',
  getblock: params[1] === 3 ? { hash: hash(20), height: 20, time: 1000, confirmations: 1, tx: [verbose] } : { hash: hash(20), height: 20, time: 1000, tx: [txid] }, getblockheader: { hash: hash(20), height: 20, time: 1000, confirmations: 1 }, gettxout: { bestblock: hash(20), confirmations: 1, value: 0.000001, scriptPubKey: { hex: '51' } } } as Record<string, unknown>)[method] ?? null;
const electrum = (method: string, params: any[]): unknown => ({ 'blockchain.block.header': header(Number(params[0]) || 0), 'server.version': ['Fake', '1.4'], 'blockchain.scripthash.get_balance': { confirmed: 100, unconfirmed: 0 }, 'blockchain.headers.subscribe': { height: 20, hex: header(20) },
  'blockchain.scripthash.listunspent': [{ tx_hash: txid, tx_pos: 0, height: 20, value: 100 }], 'blockchain.scripthash.get_history': [{ tx_hash: txid, height: 20 }] } as Record<string, unknown>)[method] ?? null;

describe('routes a payment is decided on, while a source fails', () => {
  const mode: Record<'core' | 'electrs' | 'fulcrum', Mode> = { core: 'ok', electrs: 'ok', fulcrum: 'ok' };
  const asked: string[] = [];
  // Fulcrum above its limit: an empty list, and no error.
  let overLimit = false;
  const held: { answer: () => void; close: () => void }[] = [];
  const servers: net.Server[] = [], sockets = new Set<net.Socket>(); let origin: string, api: any, clients: any[];
  const listen = async (server: net.Server): Promise<number> => {
    servers.push(server); server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => undefined); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); return (server.address() as net.AddressInfo).port;
  };
  const requests = { core: 0, electrs: 0 };
  // What the node was asked, also when it does not answer.
  let nodeAsked: string[] = [];
  const failing = (name: 'core' | 'electrs', answer: (req: http.IncomingMessage, res: http.ServerResponse, body: string) => void): http.Server => http.createServer(async (req, res) => {
    let body = ''; try { for await (const chunk of req) { body += chunk; } } catch { return; }
    if (name === 'core') { nodeAsked.push(...[JSON.parse(body)].flat().map((call: any) => call.method + ' ' + JSON.stringify(call.params))); }
    requests[name]++;
    if (mode[name] === 'frozen' || mode[name] === 'silent until restarted') { held.push({ answer: () => answer(req, res, body), close: () => req.socket.destroy() }); return; }
    if (mode[name] === 'dropped') { req.socket.destroy(); return; }
    if (mode[name] === 'status 503') { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"busy"}'); return; }
    answer(req, res, body);
  });
  const PAYMENT_ROUTES = ['address/' + address, 'address/' + address + '/txs', 'address/' + address + '/utxo', 'tx/' + txid, 'tx/' + txid + '/status', 'tx/' + txid + '/hex', 'tx/' + txid + '/outspend/0', 'tx/' + txid + '/outspends', 'txs/outspends?txids=' + txid, 'block-height/20'];
  const NEEDS = { core: PAYMENT_ROUTES, electrs: ['address/' + address, 'address/' + address + '/txs'], fulcrum: ['address/' + address, 'address/' + address + '/utxo'] };
  const ask = async (path: string): Promise<{ path: string; status: number; body: string }> => {
    const response = await fetch(origin + path); return { path, status: response.status, body: await response.text() };
  };
  const askAll = (): Promise<{ path: string; status: number; body: string }[]> => Promise.all(PAYMENT_ROUTES.map(ask));

  beforeAll(async () => {
    const corePort = await listen(failing('core', (_, res, body) => {
      const asked = JSON.parse(body), one = (call: any): object => ({ id: call.id, result: core(call.method, call.params ?? []), error: null });
      res.end(JSON.stringify(Array.isArray(asked) ? asked.map(one) : one(asked))); }));
    const electrsPort = await listen(failing('electrs', (req, res) => { const url = req.url!;
      res.end(url === '/blocks/tip/height' ? '20' : url.startsWith('/block-height/') ? hash(Number(url.split('/').pop())) : url.includes('/txs') ? JSON.stringify([row]) : JSON.stringify({ address, chain_stats: stats(100), mempool_stats: stats(0) })); }));
    const fulcrumPort = await listen(net.createServer(socket => { let buffer = ''; socket.on('data', chunk => {
      buffer += chunk; const lines = buffer.split('\n'); buffer = lines.pop() ?? '';
      for (const line of lines) {
        const { id, method, params } = JSON.parse(line); asked.push(method); if (mode.fulcrum === 'dropped') { socket.destroy(); return; }
        const answer = (): void => { if (!socket.destroyed) { socket.write(JSON.stringify({ jsonrpc: '2.0', id, ...(mode.fulcrum === 'ok' ? { result: overLimit && method === 'blockchain.scripthash.listunspent' ? [] : electrum(method, params ?? []) } : { error: { code: -101, message: 'excessive resource usage' } }) }) + '\n'); } };
        if (mode.fulcrum === 'frozen' || mode.fulcrum === 'silent until restarted') { held.push({ answer, close: () => socket.destroy() }); } else { answer(); }
      } }); }));
    Object.assign(config.MEMPOOL, { BACKEND: 'electrum', NETWORK: 'mainnet' }); Object.assign(config.CORE_RPC, { HOST: '127.0.0.1', PORT: corePort, USERNAME: 'fixture', PASSWORD: 'fixture', COOKIE: false, TIMEOUT: 1_500 });
    Object.assign(config.ELECTRUM, { HOST: '127.0.0.1', PORT: fulcrumPort, TLS_ENABLED: false, ADDRESS_HTTP_URL: 'http://127.0.0.1:' + electrsPort });
    const routes = require('../api/bitcoin/bitcoin.routes').default, client = require('../api/bitcoin/bitcoin-client'); api = require('../api/bitcoin/bitcoin-api-factory').default; clients = [client.default, client.addressBitcoinClient];
    const app = express(); app.use(express.json()); routes.initRoutes(app); origin = 'http://127.0.0.1:' + await listen(http.createServer(app)) + config.MEMPOOL.API_URL_PREFIX;
    await healthy();
  }, 60_000);
  afterAll(async () => { api.closeTransport(); clients.forEach(client => client.rpc.agent.destroy()); sockets.forEach(socket => socket.destroy()); await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve)))); });

  /** All sources answer, and so does every route, with the facts of the fixture. */
  const healthy = async (): Promise<void> => {
    const restarted = Object.values(mode).includes('silent until restarted');
    Object.assign(mode, { core: 'ok', electrs: 'ok', fulcrum: 'ok' }); held.splice(0).forEach(request => restarted ? request.close() : request.answer());
    const begin = Date.now(), pauses = monitorEventLoopDelay({ resolution: 20 }); pauses.enable();
    const rounds: string[] = [];
    const round = async (): Promise<{ path: string; status: number; body: string }[]> => {
      const asked = Date.now(), result = await askAll();
      rounds.push(`${asked - begin} ms, took ${Date.now() - asked} ms: ${result.map(answer => answer.status).join(' ')}`); return result;
    };
    let answers = await round();
    while (answers.some(answer => answer.status !== 200) && Date.now() < begin + 40_000) { await new Promise(resolve => setTimeout(resolve, 250)); answers = await round(); }
    pauses.disable();
    const failed = answers.filter(answer => answer.status !== 200);
    // Seen once on a busy runner and not repeatable: say what the next one needs to be explained.
    const count = (sockets: object): number => Object.values(sockets).flat().length;
    const pools = clients.map(({ rpc: { agent, slots } }) => ({ open: count(agent.sockets), free: count(agent.freeSockets), waiting: count(agent.requests), active: slots.active, queued: slots.first.length + slots.rest.length }));
    expect({ failed, ...(failed.length ? { rounds, longestPauseMs: Math.round(pauses.max / 1e6), pools } : {}) }).toEqual({ failed: [] });
    const [balance, history, unspent, , status] = answers.map(answer => { try { return JSON.parse(answer.body); } catch { return answer.body; } });
    expect(balance.chain_stats.funded_txo_sum).toBe(100); expect(history).toHaveLength(1); expect(unspent).toHaveLength(1); expect(status.confirmed).toBe(true); expect(answers[9].body).toBe(hash(20));
  };

  it.each((['core', 'electrs', 'fulcrum'] as const).flatMap(source => FAILURES.map(failure => [source, failure] as const)))('never calls it empty, missing or unspent, and recovers, when %s is %s', async (source, failure) => {
    await healthy(); const known = new Map((await askAll()).map(answer => [answer.path, answer.body]));
    mode[source] = failure;
    const answers = await askAll();
    for (const { path, status, body } of answers) {
      // A route that does not need this source may go on, but only with the same facts.
      if (status === 200) { expect({ path, body }).toEqual({ path, body: known.get(path) }); continue; }
      // 503 says "unknown". Address routes may also say which source failed (502) or was too slow (504).
      expect({ path, status, unknown: (path.startsWith('address/') ? [502, 503, 504] : [503]).includes(status) }).toEqual({ path, status, unknown: true });
      expect({ path, body }).not.toMatchObject({ body: expect.stringMatching(/not found|no such|^\[|"spent":false/i) });
    }
    // Exactly the routes that need this source fail. The others stay available.
    expect(answers.filter(answer => answer.status !== 200).map(answer => answer.path)).toEqual(NEEDS[source]);
    await healthy();
  }, 90_000);

  it('16 visitors asking for the same unspent outputs cause one question to the index and get the same answer', async () => {
    await healthy(); asked.length = 0;
    const answers = await Promise.all(Array.from({ length: 16 }, () => ask('address/' + address + '/utxo')));
    expect(answers.map(answer => answer.status)).toEqual(Array(16).fill(200));
    expect(new Set(answers.map(answer => answer.body)).size).toBe(1); expect(JSON.parse(answers[0].body)).toHaveLength(1);
    const questions = asked.filter(method => method === 'blockchain.scripthash.listunspent').length;
    // Usually one. A request that arrives after the question was sent shares the next.
    expect(questions).toBeGreaterThan(0); expect(questions).toBeLessThanOrEqual(3);
  }, 60_000);

  it('visitors who give up on an address and ask again do not add a balance question each time', async () => {
    await healthy(); const questions = (): number => asked.filter(method => method === 'blockchain.scripthash.get_balance').length;
    asked.length = 0; const answers = await Promise.all(Array.from({ length: 16 }, () => ask('address/' + address)));
    expect(answers.map(answer => answer.status)).toEqual(Array(16).fill(200));
    // Each visitor still has a first balance and one asked after the summary: never a single question for both.
    expect(questions()).toBeGreaterThan(1); expect(questions()).toBeLessThanOrEqual(8);

    // The index is stuck. Ten visitors come one after another, and each leaves before there is an answer.
    mode.fulcrum = 'frozen'; asked.length = 0; const visitors: Promise<unknown>[] = [];
    for (let visitor = 0; visitor < 10; visitor++) {
      visitors.push(fetch(origin + 'address/' + address, { signal: AbortSignal.timeout(100) }).catch(() => undefined));
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    await Promise.all(visitors); expect(questions()).toBe(1);
    await healthy();
  }, 60_000);

  it.each(FAILURES)('a page of a block asks a node once, says 503 and works again afterwards, when the node is %s', async failure => {
    await healthy(); const { bitcoinCoreApi } = require('../api/bitcoin/bitcoin-api-factory'), page = 'block/' + hash(20) + '/txs/0';
    const forget = (): void => bitcoinCoreApi.verboseBlocks.clear();
    forget(); mode.core = failure; nodeAsked = [];
    const answer = await ask(page);
    // Only the page asks for a block. Questions of the step before may still arrive on a busy machine.
    const forBlock = nodeAsked.filter(question => question.startsWith('getblock '));
    expect({ status: answer.status, unknown: /unavailable/.test(answer.body), forBlock }).toEqual({ status: 503, unknown: true, forBlock: [`getblock ["${hash(20)}",3]`] });
    await healthy(); const again = await ask(page);
    expect(again.status).toBe(200); expect(JSON.parse(again.body)).toMatchObject([{ txid, status: { confirmed: true, block_height: 20 } }]);
  }, 60_000);

  it('an address with more outputs than the index lists is too large, never empty', async () => {
    await healthy(); overLimit = true;
    const { status, body } = await ask('address/' + address + '/utxo'); overLimit = false;
    expect({ status, code: JSON.parse(body).code }).toEqual({ status: 413, code: 'address-history-too-large' });
    await healthy();
  }, 60_000);
});
