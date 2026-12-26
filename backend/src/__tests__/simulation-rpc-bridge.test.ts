import { ChildProcess, spawn } from 'child_process';
import express from 'express';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import http from 'http';
import { AddressInfo, createServer } from 'net';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

/**
 * The route, the Explorer client and the real bridge process, in front of a
 * stand-in node that records every call it is sent.
 */
jest.mock('../api/bitcoin/bitcoin-client', () => ({ __esModule: true, default: { getMempoolInfo: jest.fn(async () => ({ incrementalrelayfee: 0.00001 })), decodeRawTransaction: jest.fn(), testMempoolAccept: jest.fn(), rpc: { call: jest.fn(async () => 'from the relay') } } }));
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: { $testMempoolAccept: jest.fn() } }));
jest.mock('../api/mempool', () => ({ __esModule: true, default: { getMempool: () => ({}), getSpendMap: () => new Map() } }));
jest.mock('../api/mempool-intelligence/mempool-intelligence', () => ({ __esModule: true, default: { getDiagram: () => ({ points: [] }) } }));
import ordinaryClient from '../api/bitcoin/bitcoin-client';
import ordinaryApi from '../api/bitcoin/bitcoin-api-factory';
import config from '../config';
import routes from '../api/mempool-intelligence/mempool-intelligence.routes';
import { MempoolSourceUnavailable } from '../api/mempool-intelligence/source-unavailable';
import { simulationNodeFrom } from '../api/mempool-intelligence/simulation-node';
import { ownedWorkbenchCore } from '../api/intelligence/workbench/workbench-core';

const BRIDGE = resolve(__dirname, '../../../production/indexers-1/simulation_rpc_bridge.py');
const COOKIE = '__cookie__:node-secret';
const CLIENT = 'explorer:client-secret';
const txid = (raw: string): string => raw.padEnd(64, '0');
const basic = (secret: string): string => 'Basic ' + Buffer.from(secret).toString('base64');

type NodeCall = { method: string; params: any[]; keys: string[]; authorization: string | undefined };
const node = { calls: [] as NodeCall[], held: [] as (() => void)[], hold: false, active: 0, peak: 0, status: 0 };
let directory: string, nodeServer: http.Server, routeServer: http.Server, bridge: ChildProcess, bridgePort: number, simulate: string;

const answer = (method: string, params: any[]): { result: unknown; error: unknown } => {
  if (method === 'decoderawtransaction') {
    return params[0] === 'bad0'
      ? { result: null, error: { code: -22, message: 'TX decode failed' } }
      : { result: { txid: txid(params[0]), vsize: 100, weight: 400, vin: [{ txid: '11'.repeat(32), vout: 0 }], vout: [{ value: 0 }] }, error: null };
  }
  return { result: params[0].map((raw: string) => ({ txid: txid(raw), allowed: false, 'reject-reason': 'missing-inputs' })), error: null };
};
const freePort = (): Promise<number> => new Promise(done => {
  const probe = createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address() as AddressInfo; probe.close(() => done(port)); });
});
const toBridge = (body: unknown, headers: Record<string, string> = {}, path = '/'): Promise<Response> =>
  fetch(`http://127.0.0.1:${bridgePort}${path}`, { method: 'POST', headers: { authorization: basic(CLIENT), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const toRoute = (rawTxs: unknown): Promise<Response> =>
  fetch(simulate, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rawTxs }) });

async function startBridge(): Promise<void> {
  bridge = spawn('python3', ['-I', BRIDGE], {
    env: { PATH: process.env.PATH, CREDENTIALS_DIRECTORY: directory, SIMULATION_LISTEN_PORT: String(bridgePort), SIMULATION_NODE_PORT: String((nodeServer.address() as AddressInfo).port) },
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 200; attempt++) {
    try { await toBridge('{}'); return; } catch { await new Promise(done => setTimeout(done, 50)); }
  }
  throw new Error('The bridge did not start');
}

beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), 'simulation-bridge-'));
  writeFileSync(join(directory, 'node.cookie'), COOKIE + '\n', { mode: 0o600 });
  writeFileSync(join(directory, 'client.auth'), CLIENT + '\n', { mode: 0o600 });
  nodeServer = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString());
      node.calls.push({ method: body.method, params: body.params, keys: Object.keys(body).sort(), authorization: req.headers.authorization });
      node.peak = Math.max(node.peak, ++node.active);
      const send = (): void => {
        node.active--;
        const { result, error } = answer(body.method, body.params);
        res.writeHead(node.status || (error ? 500 : 200), { 'content-type': 'application/json' }).end(JSON.stringify({ result, error, id: body.id }));
      };
      if (node.hold) { node.held.push(send); } else { send(); }
    });
  }).listen(0, '127.0.0.1');
  await new Promise(done => nodeServer.once('listening', done));
  bridgePort = await freePort();
  await startBridge();
  process.env.UNIVERSE_SIMULATION_RPC_ORIGIN = `http://127.0.0.1:${bridgePort}`;
  process.env.UNIVERSE_SIMULATION_RPC_COOKIE_FILE = join(directory, 'client.auth');
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  routes.initRoutes(app);
  routeServer = app.listen(0, '127.0.0.1');
  await new Promise(done => routeServer.once('listening', done));
  simulate = `http://127.0.0.1:${(routeServer.address() as AddressInfo).port}${config.MEMPOOL.API_URL_PREFIX}mempool/simulate`;
});
afterAll(async () => {
  delete process.env.UNIVERSE_SIMULATION_RPC_ORIGIN;
  delete process.env.UNIVERSE_SIMULATION_RPC_COOKIE_FILE;
  bridge?.kill();
  for (const server of [routeServer, nodeServer]) {
    server?.closeAllConnections();
    await new Promise(done => server ? server.close(done) : done(undefined));
  }
  rmSync(directory, { recursive: true, force: true });
});
beforeEach(() => { Object.assign(node, { calls: [], held: [], hold: false, active: 0, peak: 0, status: 0 }); });

describe('package simulation through the scoped bridge', () => {
  it('returns the decoded transactions and the node\'s own rejection', async () => {
    const response = await toRoute(['aa', 'bb']);
    expect(response.status).toBe(200);
    const body: any = await response.json();
    expect(body.accepted).toBe(false);
    expect(body.transactions.map((tx: any) => [tx.txid, tx.rejectReason])).toEqual([[txid('aa'), 'missing-inputs'], [txid('bb'), 'missing-inputs']]);
    expect(node.calls.map(call => call.method).sort()).toEqual(['decoderawtransaction', 'decoderawtransaction', 'testmempoolaccept']);
    expect(node.calls.every(call => call.authorization === basic(COOKIE))).toBe(true);
    expect(ordinaryClient.decodeRawTransaction).not.toHaveBeenCalled();
    expect(ordinaryApi.$testMempoolAccept).not.toHaveBeenCalled();
  });

  it('reports a transaction the node cannot read as the caller\'s error', async () => {
    const response = await toRoute(['bad0']);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('could not read one of these transactions');
  });

  it('refuses an oversized package before the node is asked', async () => {
    const many = Array.from({ length: 26 }, (_, index) => index.toString(16).padStart(4, '0'));
    expect((await toRoute(many)).status).toBe(400);
    expect(node.calls).toHaveLength(0);
  });

  it('asks the node at most two things at once and turns away a third package', async () => {
    node.hold = true;
    const running = [toRoute(['a1', 'a2', 'a3']), toRoute(['b1', 'b2', 'b3'])];
    while (node.held.length < 2) { await new Promise(done => setTimeout(done, 10)); }
    const third = await toRoute(['c1']);
    expect(third.status).toBe(503);
    expect(await third.text()).toContain('Try again in a moment');
    node.hold = false;
    node.held.forEach(send => send());
    expect((await Promise.all(running)).map(response => response.status)).toEqual([200, 200]);
    expect(node.peak).toBe(2);
    expect((await toRoute(['c1'])).status).toBe(200);
  });

  it('says validity is unknown when the node fails, then recovers', async () => {
    node.status = 503;
    const down = await toRoute(['aa']);
    expect(down.status).toBe(503);
    expect(await down.text()).toContain('validity is unknown');
    node.status = 0;
    expect((await toRoute(['aa'])).status).toBe(200);
  });
});

describe('the bridge itself', () => {
  const call = (method: string, params: unknown, extra = {}): object => ({ id: 1, method, params, ...extra });

  it.each([
    ['sendrawtransaction', ['aa']], ['submitpackage', [['aa']]], ['getblockchaininfo', []],
    ['signrawtransactionwithkey', ['aa', []]], ['help', ['help']],
  ])('refuses %s', async (method, params) => {
    expect((await toBridge(call(method, params))).status).toBe(403);
    expect(node.calls).toHaveLength(0);
  });

  it.each([
    ['a batch', [call('decoderawtransaction', ['aa'])]],
    ['an extra decode argument', call('decoderawtransaction', ['aa', true])],
    ['a fee argument', call('testmempoolaccept', [['aa'], 0])],
    ['named arguments', call('decoderawtransaction', { hexstring: 'aa' })],
    ['text that is not hex', call('decoderawtransaction', ['zz'])],
    ['half a byte', call('decoderawtransaction', ['abc'])],
    ['a trailing newline', call('decoderawtransaction', ['aa\n'])],
    ['an empty package', call('testmempoolaccept', [[]])],
    ['26 transactions', call('testmempoolaccept', [Array(26).fill('aa')])],
    ['a package over the size limit', call('testmempoolaccept', [['ab'.repeat(1_000_001), 'cd'.repeat(1_000_000)]])],
    ['an unknown field', call('decoderawtransaction', ['aa'], { wallet: 'x' })],
    ['an object id', call('decoderawtransaction', ['aa'], { id: {} })],
  ])('refuses %s', async (_name, body) => {
    expect((await toBridge(body)).status).toBe(403);
    expect(node.calls).toHaveLength(0);
  });

  it('refuses a missing or wrong credential, another path and a malformed body', async () => {
    expect((await toBridge(call('decoderawtransaction', ['aa']), { authorization: basic(COOKIE) })).status).toBe(401);
    expect((await toBridge(call('decoderawtransaction', ['aa']), { authorization: '' })).status).toBe(401);
    expect((await toBridge(call('decoderawtransaction', ['aa']), {}, '/wallet/main')).status).toBe(400);
    expect((await toBridge('{')).status).toBe(400);
    expect((await fetch(`http://127.0.0.1:${bridgePort}/`)).status).toBe(501);
    expect(node.calls).toHaveLength(0);
  });

  it('rebuilds the request, so only the id and the hex reach the node', async () => {
    const response = await toBridge(call('decoderawtransaction', ['AA'], { id: 'x', jsonrpc: '2.0' }));
    expect(await response.json()).toMatchObject({ id: 'x', error: null });
    expect(node.calls).toEqual([{ method: 'decoderawtransaction', params: ['AA'], keys: ['id', 'method', 'params'], authorization: basic(COOKIE) }]);
  });

  it('exits when the node rejects its cookie, so systemd can load the new one', async () => {
    node.status = 401;
    const exited = new Promise(done => bridge.once('exit', done));
    await toBridge(call('decoderawtransaction', ['aa'])).catch(() => undefined);
    expect(await exited).toBe(75);
    node.status = 0;
    await startBridge();
    expect((await toRoute(['aa'])).status).toBe(200);
  });
});

describe('the policy page and PayJoin, which read through the workbench', () => {
  const relay = (): jest.Mock => ordinaryClient.rpc.call as unknown as jest.Mock;
  beforeEach(() => { relay().mockClear(); });

  it('ask the bridge whether the node would accept a payment', async () => {
    await expect(ownedWorkbenchCore.call('testmempoolaccept', [['aa']])).resolves.toEqual([expect.objectContaining({ txid: txid('aa'), 'reject-reason': 'missing-inputs' })]);
    expect(node.calls.map(call => call.method)).toEqual(['testmempoolaccept']);
    expect(relay()).not.toHaveBeenCalled();
  });

  it.each([['getblockhash', [0]], ['sendrawtransaction', ['aa']], ['submitpackage', [['aa']]], ['testmempoolaccept', [['aa'], 0]]])('keep %s on the relay', async (method, params) => {
    await expect(ownedWorkbenchCore.call(method, params)).resolves.toBe('from the relay');
    expect(relay()).toHaveBeenCalledWith(method, params);
    expect(node.calls).toHaveLength(0);
  });

  it('get a failure, not a quiet second try on the relay, when the node is down', async () => {
    node.status = 503;
    await expect(ownedWorkbenchCore.call('testmempoolaccept', [['aa']])).rejects.toBeDefined();
    expect(relay()).not.toHaveBeenCalled();
  });
});

describe('the simulation setting', () => {
  it('uses the ordinary client when nothing is set', async () => {
    await simulationNodeFrom({}).decode('aa');
    await simulationNodeFrom({}).testAccept(['aa']);
    expect(ordinaryClient.decodeRawTransaction).toHaveBeenCalledWith('aa');
    expect(ordinaryApi.$testMempoolAccept).toHaveBeenCalledWith(['aa']);
  });

  it.each([
    ['http://127.0.0.1:28352', undefined], [undefined, '/run/x'], ['http://10.0.0.1:28352', '/run/x'],
    ['https://127.0.0.1:28352', '/run/x'], ['http://user:pass@127.0.0.1:28352', '/run/x'], ['http://127.0.0.1:70000', '/run/x'],
  ])('refuses %s with cookie %s instead of falling back', (origin, cookie) => {
    expect(() => simulationNodeFrom({ UNIVERSE_SIMULATION_RPC_ORIGIN: origin, UNIVERSE_SIMULATION_RPC_COOKIE_FILE: cookie })).toThrow(MempoolSourceUnavailable);
  });
});
