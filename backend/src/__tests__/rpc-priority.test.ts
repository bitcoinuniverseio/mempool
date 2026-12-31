import http from 'http';
import { hasTipPriority, RpcSlots, withoutTipPriority, withTipPriority } from '../rpc-api/rpc-priority';
import { failuresLoseSync, MAIN_LOOP_FAILURE_LIMIT } from '../api/main-loop-failures';
import { FEE_ESTIMATE_MAX_AGE_MS } from '../api/fee-api';
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn(), warn: jest.fn(), err: jest.fn(), debug: jest.fn(), notice: jest.fn(), tags: {} } }));
const { JsonRPC } = require('../rpc-api/jsonrpc');

const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 30));
/** Waits for calls to arrive at the test server, however busy the machine is, and then for any call too many. */
const arrived = async (calls: unknown[], count: number): Promise<void> => {
  for (let i = 0; i < 40 && calls.length < count; i++) { await settle(); }
  await settle(); expect(calls).toHaveLength(count);
};
/** Holds the whole process, so that all deadlines pass together and no waiting call has a few milliseconds left. */
const stall = (ms: number): void => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

describe('connections of a node pool', () => {
  it('keeps one of four for marked calls and starts them first', () => {
    const slots = new RpcSlots(4, true), started: string[] = [];
    const ask = (name: string, priority = false): (() => void) => slots.acquire(priority, () => started.push(name));
    const slow = ['a', 'b', 'c', 'd', 'e'].map(name => ask(name));
    expect(started).toEqual(['a', 'b', 'c']);
    ask('tip-1', true); ask('tip-2', true);
    expect(started).toEqual(['a', 'b', 'c', 'tip-1']);
    slow[0]();
    expect(started.slice(4)).toEqual(['tip-2']);
    slow[1]();
    expect(started.slice(5)).toEqual(['d']);
  });

  it('keeps none in a pool the loop does not use', () => {
    const slots = new RpcSlots(4, false), started: string[] = [];
    for (const name of ['a', 'b', 'c', 'd', 'e']) { slots.acquire(false, () => started.push(name)); }
    expect(started).toEqual(['a', 'b', 'c', 'd']);
  });

  it('never opens more than the limit, frees a slot once, and forgets a call that left the queue', () => {
    const slots = new RpcSlots(2, true), started: string[] = [];
    const ask = (name: string): (() => void) => slots.acquire(false, () => started.push(name));
    const a = ask('a'); ask('b'); const c = ask('c'); ask('d');
    expect(started).toEqual(['a', 'b']);
    c(); c(); expect(started).toEqual(['a', 'b']);
    a(); a(); a(); expect(started).toEqual(['a', 'b', 'd']);
    ask('e'); expect(started).toHaveLength(3);
  });

  it('marks what the loop waits for, and not what it only starts', async () => {
    const seen: Record<string, boolean> = {};
    await withTipPriority(async () => {
      await settle(); seen.awaited = hasTipPriority();
      withoutTipPriority(() => { void settle().then(() => { seen.started = hasTipPriority(); }); });
      seen.after = hasTipPriority();
    });
    await settle(); await settle();
    expect(seen).toEqual({ awaited: true, started: false, after: true }); expect(hasTipPriority()).toBe(false);
  });
});

describe('the node client while page reads hold their connections', () => {
  let server: http.Server, client: any, held: (() => void)[], order: string[];
  beforeEach(async () => {
    held = []; order = [];
    server = http.createServer((req, res) => {
      let body = ''; req.on('data', chunk => body += chunk); req.on('end', () => {
        const call = JSON.parse(body); order.push(call.method);
        const answer = (): void => { res.end(JSON.stringify({ id: call.id, result: call.method, error: null })); };
        if (call.method === 'getrawtransaction') { held.push(answer); } else { answer(); }
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    client = new JsonRPC({ host: '127.0.0.1', port: (server.address() as any).port, timeout: 1_500, maxSockets: 8, keepOneForTip: true });
  });
  afterEach(async () => { client.agent.destroy(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });

  it('answers the steps of a new block at once, 29 December 2026', async () => {
    // Nothing here is about the deadline, so a busy machine may take its time.
    client.opts.timeout = 60_000;
    const pages = Array.from({ length: 40 }, () => client.call('getrawtransaction', ['x']).catch(error => error.code));
    await arrived(held, 7);
    const began = Date.now();
    const steps = await withTipPriority(async () => {
      const done: string[] = [];
      for (const method of ['getblockcount', 'getblockhash', 'getblock', 'getrawmempool']) { done.push(await client.call(method, [])); }
      return done;
    });
    expect(steps).toEqual(['getblockcount', 'getblockhash', 'getblock', 'getrawmempool']);
    expect(Date.now() - began).toBeLessThan(20_000); expect(held).toHaveLength(7);
    // Until every page has its answer: the queue is empty for a moment while the next calls are on their way.
    let waiting = pages.length; pages.forEach(page => void page.then(() => waiting--));
    while (waiting) { held.splice(0).forEach(answer => answer()); await settle(); }
    expect(await Promise.all(pages)).toEqual(Array(40).fill('getrawtransaction'));
  }, 60_000);

  it('ends a call that waited past its deadline without sending it, and stays usable', async () => {
    const pages = Array.from({ length: 9 }, () => client.call('getrawtransaction', ['x']).catch(error => error.code));
    await arrived(held, 7); stall(1_600);
    expect(await Promise.all(pages)).toEqual(Array(9).fill('ETIMEDOUT'));
    expect(order.filter(method => method === 'getrawtransaction')).toHaveLength(7);
    expect(await Promise.all(Array.from({ length: 12 }, () => client.call('getblockcount', [])))).toEqual(Array(12).fill('getblockcount'));
  });

  it('gives connections back after failures and cancelled calls', async () => {
    client.opts.port = 1;
    expect(await Promise.all(Array.from({ length: 20 }, () => client.call('getblock', []).catch(error => error.code)))).toEqual(Array(20).fill('ERPC_TRANSPORT'));
    client.opts.host = 'bad host\n'; client.opts.user = 'u'; client.opts.pass = 'p';
    await Promise.all(Array.from({ length: 20 }, () => client.call('getblock', []).catch(() => undefined)));
    expect(client.slots.active).toBe(0); expect(client.slots.activeRest).toBe(0);
  });
});

describe('failed runs of the main loop', () => {
  const now = 10_000_000;
  it('keep a mempool that was read a moment ago', () => {
    expect(failuresLoseSync(MAIN_LOOP_FAILURE_LIMIT, now - 10_000, now, FEE_ESTIMATE_MAX_AGE_MS)).toBe(false);
    expect(failuresLoseSync(100, now - FEE_ESTIMATE_MAX_AGE_MS + 1, now, FEE_ESTIMATE_MAX_AGE_MS)).toBe(false);
  });
  it('give it up once that read is too old, missing or dated ahead', () => {
    for (const at of [now - FEE_ESTIMATE_MAX_AGE_MS, null, now + 1]) { expect(failuresLoseSync(MAIN_LOOP_FAILURE_LIMIT, at, now, FEE_ESTIMATE_MAX_AGE_MS)).toBe(true); }
  });
  it('are a hiccup below the limit', () => { expect(failuresLoseSync(MAIN_LOOP_FAILURE_LIMIT - 1, null, now, FEE_ESTIMATE_MAX_AGE_MS)).toBe(false); });
});
