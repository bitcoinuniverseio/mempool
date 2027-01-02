import http from 'http';
import logger from '../logger';
import { RpcStages, RUNTIME_WINDOW_MS, RuntimeTiming } from '../rpc-api/rpc-timing';
jest.mock('../logger', () => ({ __esModule: true, default: { info: jest.fn() } }));
const { JsonRPC } = require('../rpc-api/jsonrpc');

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
const stages = (part: Partial<RpcStages> = {}): RpcStages => ({ queue: 0, answer: 1, body: 1, decode: 0, ...part });

describe('the stages of a request to the node', () => {
  let server: http.Server, client: any, seen: { method: string; stages: RpcStages; bytes: number; failed: boolean }[];
  const serve = async (handler: http.RequestListener, options = {}): Promise<void> => {
    seen = []; server = http.createServer(handler); await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    client = new JsonRPC({ host: '127.0.0.1', port: (server.address() as any).port, timeout: 5_000, maxSockets: 1,
      observe: (method: string, value: RpcStages, bytes: number, failed: boolean) => seen.push({ method, stages: value, bytes, failed }), ...options });
  };
  const reply = (run: (res: http.ServerResponse, text: string) => Promise<void>): http.RequestListener => (req, res) => {
    let body = ''; req.on('data', chunk => body += chunk); req.on('end', () => {
      const asked = JSON.parse(body), one = (call: any): unknown => ({ id: call.id, result: 7, error: null });
      void run(res, JSON.stringify(Array.isArray(asked) ? asked.map(one) : one(asked)));
    });
  };
  afterEach(async () => { client.agent.destroy(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });

  it('separates waiting for a connection, the answer and its transfer', async () => {
    await serve(reply(async (res, text) => { await pause(400); res.write(text.slice(0, 1)); await pause(400); res.end(text.slice(1)); }));
    await Promise.all([client.call('getblockcount', []), client.call('getblockhash', [5])]);
    const [first, second] = seen;
    expect(first).toMatchObject({ method: 'getblockcount', failed: false }); expect(second).toMatchObject({ method: 'getblockhash', failed: false });
    // The second call waits for the whole first one. Comparing the two leaves out how slow the machine is.
    expect(second.stages.queue - first.stages.queue).toBeGreaterThanOrEqual(750);
    // The first byte can reach us late on a busy machine. That time then counts as answer, not as transfer.
    for (const { stages: value, bytes } of seen) { expect(value.answer).toBeGreaterThanOrEqual(375); expect(value.body).toBeGreaterThanOrEqual(100); expect(value.answer + value.body).toBeGreaterThanOrEqual(750); expect(value.decode).toBeGreaterThanOrEqual(0); expect(bytes).toBeGreaterThan(10); }
  });
  it('reports a failed call once, with the stage it ended in, and a batch by its method', async () => {
    let calls = 0; await serve(reply(async (res, text) => { if (calls++ === 0) { return; } res.end(text); }), { timeout: 1_000 });
    await expect(client.call('getblock', ['secret'])).rejects.toMatchObject({ code: 'ETIMEDOUT' });
    await client.call([{ method: 'gettxout', params: [] }, { method: 'gettxout', params: [] }], []);
    expect(seen).toHaveLength(2); expect(seen[0]).toMatchObject({ method: 'getblock', failed: true }); expect(seen[0].stages.answer).toBeGreaterThanOrEqual(500);
    expect(seen[1]).toMatchObject({ method: 'batch gettxout', failed: false }); expect(JSON.stringify(seen)).not.toContain('secret');
  });
  it('settles the call although the observer throws', async () => {
    let calls = 0; await serve(reply(async (res, text) => { if (calls++ === 0) { res.end(text); } }), { timeout: 200, observe: () => { throw new Error('fixture observer failure'); } });
    expect(await client.call('getblockcount', [])).toBe(7); await expect(client.call('getblockcount', [])).rejects.toMatchObject({ code: 'ETIMEDOUT' });
  });
  it('works without an observer', async () => {
    await serve(reply(async (res, text) => { res.end(text); }), { observe: undefined }); expect(await client.call('getblockcount', [])).toBe(7);
  });
});

describe('the runtime line', () => {
  const lines = (): any[] => (logger.info as jest.Mock).mock.calls.map(([line]) => JSON.parse(line.replace('[runtime] ', '')));
  let timing: RuntimeTiming;
  beforeEach(() => { jest.useFakeTimers({ doNotFake: ['performance'] }); (logger.info as jest.Mock).mockClear(); timing = new RuntimeTiming(); });
  afterEach(() => { timing.stop(); jest.useRealTimers(); });

  it('is written once a minute while all is quiet, and at once for a long stage', () => {
    timing.start(); jest.spyOn((timing as any).delay, 'max', 'get').mockReturnValue(20e6);
    timing.record('bulk getblockcount', stages(), 10, false); jest.advanceTimersByTime(3 * RUNTIME_WINDOW_MS); expect(lines()).toHaveLength(0);
    jest.advanceTimersByTime(RUNTIME_WINDOW_MS); expect(lines()).toHaveLength(1);
    timing.record('bulk getblock', stages({ queue: 4_000 }), 3_000_000, false); timing.record('bulk getblock', stages({ queue: 10 }), 1_000, true);
    jest.advanceTimersByTime(RUNTIME_WINDOW_MS);
    expect(lines()[1].rpc).toEqual([{ method: 'bulk getblock', calls: 2, failed: 1, kB: 3001, sumMs: [4010, 2, 2, 0], maxMs: [4000, 1, 1, 0] }]);
    jest.advanceTimersByTime(2 * RUNTIME_WINDOW_MS); expect(lines()).toHaveLength(2); // nothing is carried over
  });
  it('shows a held main thread although no request was slow', () => {
    timing.start(); jest.spyOn((timing as any).delay, 'max', 'get').mockReturnValue(5_900e6); jest.advanceTimersByTime(RUNTIME_WINDOW_MS);
    expect(lines()[0]).toMatchObject({ loopDelayMs: { longest: 5_900 }, rpc: [] }); expect(lines()[0].cpuMs).toBeGreaterThanOrEqual(0);
  });
  it('keeps a bounded number of methods, and none before the start or after the end', () => {
    timing.record('early', stages(), 1, false); timing.start();
    for (let n = 0; n < 500; n++) { timing.record('method' + n, stages({ answer: 2_000 }), 1, false); }
    expect((timing as any).methods.size).toBe(65); jest.advanceTimersByTime(RUNTIME_WINDOW_MS);
    expect(lines()[0].rpc).toHaveLength(6); expect(JSON.stringify(lines())).not.toContain('early');
    timing.stop(); timing.record('late', stages({ answer: 2_000 }), 1, false); jest.advanceTimersByTime(8 * RUNTIME_WINDOW_MS); expect(lines()).toHaveLength(1);
  });
});
