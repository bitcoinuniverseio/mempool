import http from 'http';
import { AddressHttpReader, verifyAddressHttpSource } from '../api/bitcoin/address-http-reader';
import { verifyAddressSource } from '../api/bitcoin/address-source-checkpoint';
import { AddressReadPhase } from '../api/bitcoin/address-read-diagnostic';
import { AddressReadAdmission } from '../api/bitcoin/address-read-admission';
jest.mock('../logger', () => ({ __esModule: true, default: { warn: jest.fn() } }));
jest.mock('../config', () => ({ __esModule: true, default: { MEMPOOL: { NETWORK: 'signet' } } }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({ addressBitcoinClient: {} }));
const hash = (n: number) => n.toString(16).padStart(64, '0');
const stats = () => ({ funded_txo_count: 13500, funded_txo_sum: 1400000000000, spent_txo_count: 1100, spent_txo_sum: 190000000000, tx_count: 13500 });
const address = 'tb1pqualification';
const summary = () => ({ address, chain_stats: stats(), mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 } });
const transaction = (n: number) => ({ txid: hash(n), vin: [{ prevout: { value: 1000 } }], vout: [{ value: 900 }], fee: 100, weight: 400,
  status: { confirmed: true, block_height: 20, block_hash: hash(20), block_time: 1000 } });
let server: http.Server, origin: string, paths: string[], mode: string, summaries: number, histories: number;
let core: { rpc: { call: jest.Mock } };
beforeEach(async () => {
  process.env.UNIVERSE_SIGNET_CHALLENGE = '51'; paths = []; mode = ''; summaries = 0; histories = 0;
  core = { rpc: { call: jest.fn(async (method, params) => method === 'getblockchaininfo'
    ? { chain: 'signet', blocks: 20, bestblockhash: hash(20), signet_challenge: '51' } : hash(params[0])) } };
  server = http.createServer((req, res) => {
    const path = req.url!; paths.push(path);
    if (mode === 'timeout') return;
    if (mode === 'redirect') { res.writeHead(302, { Location: origin + '/other' }); res.end(); return; }
    if (path === '/blocks/tip/height') { res.end(mode === 'genesis' ? '0' : '20'); return; }
    if (path.startsWith('/block-height/')) { res.end(mode === 'wrongHash' ? hash(99) : hash(Number(path.split('/').pop()))); return; }
    if (path.includes('/txs')) {
      histories++; let rows = Array.from({ length: path.includes('/txs/chain') ? 25 : 10 }, (_, n) => transaction(n + (path.includes('after_txid') ? 11 : path.includes('/txs/chain/') ? 26 : 1)));
      if (path.includes('/txs/mempool') !== (mode === 'otherPart')) rows = rows.map(row => ({ ...row, status: { confirmed: false } as typeof row.status }));
      if (mode === 'oversized') rows.push(transaction(30));
      if (mode === 'duplicate') rows[1] = rows[0];
      if (mode === 'badRepeat' && histories === 2) rows[1] = rows[0];
      if (mode === 'nextBlock' && histories === 2) rows[0].status.block_height = 21;
      if (mode === 'aheadOnce' && histories === 1 || mode === 'aheadAlways') rows[0].status.block_height = 21;
      if (mode === 'order') rows[1].status.block_height = 21;
      if (mode === 'cursor') rows[0] = transaction(10);
      if (mode === 'inexact') rows[0].vout[0].value = Number.MAX_SAFE_INTEGER + 1;
      // It never settles, or it changed once: a new transaction arrived between the two reads.
      if (mode === 'changedHistory' && histories % 2 === 0) rows[0] = transaction(99);
      if (mode === 'movedHistory' && histories >= 2) rows[0] = transaction(99);
      res.end(JSON.stringify(rows)); return;
    }
    summaries++; const value = summary();
    if (mode === 'changedSummary' && summaries % 2 === 0 || mode === 'movedSummary' && summaries >= 2) value.chain_stats.tx_count++;
    if (mode === 'inexactSummary') value.chain_stats.funded_txo_sum = Number.MAX_SAFE_INTEGER + 1;
    if (mode === 'badRepeat' && summaries === 2) value.address = 'wrong';
    res.end(mode === 'largeBody' ? 'x'.repeat(4 * 1024 * 1024 + 1) : JSON.stringify(value));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
});
afterEach(async () => { delete process.env.UNIVERSE_SIGNET_CHALLENGE; server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
const reader = (budget = 15000) => new AddressHttpReader(origin, (height, readHash, signal) => verifyAddressHttpSource(height, readHash, core, signal), budget);
const balance = async () => ({ confirmed: 1210000000000, unconfirmed: 0 });

it('serves exact native high-turnover summary without loading capped TCP history', async () => {
  const readBalance = jest.fn(balance); const value = await reader().summary(address, readBalance);
  expect(value.chain_stats).toEqual(stats()); expect(value.electrum).toBe(true); expect(readBalance).toHaveBeenCalledTimes(2);
  expect(paths.filter(p => p === '/address/' + address)).toHaveLength(2);
  expect(core.rpc.call.mock.calls.every(call => call[2]?.signal instanceof AbortSignal)).toBe(true);
});
it('uses exactly10-row native cursor reads and excludes the previous cursor without scans', async () => {
  const r = reader(); const first = await r.history(address, ''); const second = await r.history(address, first[9].txid);
  expect(first).toHaveLength(10); expect(second).toHaveLength(10);
  expect(first.map(t => t.txid).some(id => second.some(t => t.txid === id))).toBe(false);
  expect(paths.filter(p => p.includes('/txs'))).toEqual([
    '/address/' + address + '/txs?max_txs=10', '/address/' + address + '/txs?max_txs=10',
    '/address/' + address + '/txs?max_txs=10&after_txid=' + hash(10), '/address/' + address + '/txs?max_txs=10&after_txid=' + hash(10),
  ]);
});
it('reads only confirmed or only waiting transactions, with the page sizes the documentation names', async () => {
  const r = reader(); const first = await r.history(address, '', undefined, undefined, 'chain');
  const second = await r.history(address, first[24].txid, undefined, undefined, 'chain'), waiting = await r.history(address, '', undefined, undefined, 'mempool');
  expect([first.length, second.length, waiting.length]).toEqual([25, 25, 10]);
  expect(first.concat(second).every(row => row.status.confirmed)).toBe(true); expect(waiting.some(row => row.status.confirmed)).toBe(false);
  expect([...new Set(paths.filter(p => p.includes('/txs')))]).toEqual(['/address/' + address + '/txs/chain?max_txs=25',
    '/address/' + address + '/txs/chain/' + hash(25) + '?max_txs=25', '/address/' + address + '/txs/mempool?max_txs=50']);
});
it.each(['chain', 'mempool'] as const)('refuses a %s page that holds the other kind', async part => {
  mode = 'otherPart'; await expect(reader().history(address, '', undefined, undefined, part)).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
});
it('has no further pages of waiting transactions', async () => {
  await expect(reader().history(address, hash(1), undefined, undefined, 'mempool')).rejects.toThrow('cursor'); expect(histories).toBe(0);
});
it.each(['wrongHash', 'genesis'])('rejects %s source proof before returning address data', async defect => {
  mode = defect; await expect(reader().summary(address, balance)).rejects.toThrow(); expect(summaries).toBe(0);
});
it.each(['main', 'wrongChallenge'])('rejects actual owned-node %s proof, independently of the configured label', async defect => {
  core.rpc.call.mockImplementation(async method => method === 'getblockchaininfo'
    ? { chain: defect === 'main' ? 'main' : 'signet', blocks: 20, bestblockhash: hash(20), signet_challenge: defect === 'wrongChallenge' ? '52' : '51' } : hash(20));
  await expect(reader().summary(address, balance)).rejects.toThrow(); expect(summaries).toBe(0);
});
it('rejects an independently owned but stale native checkpoint without another Core call or address payload', async () => {
  core.rpc.call.mockImplementation(async (method, params) => method === 'getblockchaininfo'
    ? { chain: 'signet', blocks: 30, bestblockhash: hash(30), signet_challenge: '51' } : hash(params[0]));
  await expect(reader().summary(address, balance)).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
  expect(core.rpc.call).toHaveBeenCalledTimes(1); expect(summaries).toBe(0);
});
it.each(['changedSummary', 'inexactSummary'])('rejects %s summary rather than emitting guessed holdings', async defect => {
  mode = defect; await expect(reader().summary(address, balance)).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
});
it('rejects HTTP/TCP balance disagreement', async () => {
  await expect(reader().summary(address, async () => ({ confirmed: 1, unconfirmed: 0 }))).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
});
it.each(['oversized', 'duplicate', 'cursor', 'inexact', 'changedHistory', 'order'])('rejects %s history without fetching further pages', async defect => {
  mode = defect; await expect(reader().history(address, hash(10))).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
  // Only a page that changed between its two reads is read again, once.
  expect(histories).toBe({ changedHistory: 4 }[defect] ?? 1);
});
it('rejects checkpoint movement after body acquisition', async () => {
  const r = new AddressHttpReader(origin, async (height, readHash, signal) => {
    const proof = await verifyAddressSource(height, readHash, core, 15000, signal);
    return { ...proof, blockHash: summaries ? hash(21) : hash(20) };
  });
  await expect(r.summary(address, balance)).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
});
describe('a block or a transaction that arrives during a read', () => {
  /** The chain grows by one block each time the address itself is asked for, up to `blocks` times. */
  const grow = (blocks: number): void => {
    let tip = 20; const [answer] = server.listeners('request') as http.RequestListener[]; server.removeAllListeners('request');
    server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      if (req.url === '/blocks/tip/height') { paths.push(req.url); res.end(String(tip)); return; }
      if (req.url!.startsWith('/address/') && tip < 20 + blocks) { tip++; }
      answer(req, res);
    });
    core.rpc.call.mockImplementation(async (method, params) => method === 'getblockchaininfo'
      ? { chain: 'signet', blocks: tip, bestblockhash: hash(tip), signet_challenge: '51' } : hash(params[0]));
  };
  const asked = (): number => paths.filter(p => p.startsWith('/address/')).length;
  // Both reads of the first round happen before the chain is checked again, so a round is two reads.
  it('is no disagreement: the address is read again with every check', async () => {
    grow(1); expect(await reader().history(address, '')).toHaveLength(10); expect(asked()).toBe(4);
  });
  it('and the same for the balance', async () => {
    grow(1); const readBalance = jest.fn(balance);
    expect((await reader().summary(address, readBalance)).chain_stats).toEqual(stats()); expect(asked()).toBe(4); expect(readBalance).toHaveBeenCalledTimes(4);
  });
  it('a chain that moves during the second round too is refused, without a third', async () => {
    grow(4); await expect(reader().history(address, '')).rejects.toMatchObject({ code: 'EADDRESSSOURCE' }); expect(asked()).toBe(4);
  });
  it('a page or balance that changed once is served as it is now', async () => {
    mode = 'movedHistory'; expect((await reader().history(address, ''))[0].txid).toBe(hash(99)); expect(histories).toBe(4);
    mode = 'movedSummary'; expect((await reader().summary(address, balance)).chain_stats.tx_count).toBe(13501); expect(summaries).toBe(4);
  });
  it('a chain that lost a block is refused at once', async () => {
    let checks = 0;
    const r = new AddressHttpReader(origin, async (height, readHash, signal) => {
      const proof = await verifyAddressSource(height, readHash, core, 15000, signal);
      return ++checks > 1 ? { ...proof, blockHeight: 19, blockHash: hash(19) } : proof;
    });
    await expect(r.history(address, '')).rejects.toMatchObject({ code: 'EADDRESSSOURCE' }); expect(asked()).toBe(2);
  });
  it('both rounds share one deadline', async () => {
    grow(1); const [answer] = server.listeners('request') as http.RequestListener[]; server.removeAllListeners('request');
    server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => { if (!req.url!.startsWith('/address/')) { answer(req, res); return; } setTimeout(() => answer(req, res), 120); });
    const begin = Date.now(); await expect(reader(350).history(address, '')).rejects.toMatchObject({ code: 'ETIMEDOUT' });
    expect(Date.now() - begin).toBeLessThan(800); expect(asked()).toBeGreaterThan(1);
    await new Promise(resolve => setTimeout(resolve, 300)); // Late answers of this test must not count in the next one.
  });
  it('a refusal for another reason is never repeated', async () => {
    mode = 'duplicate'; await expect(reader().history(address, '')).rejects.toMatchObject({ code: 'EADDRESSSOURCE' }); expect(histories).toBe(1);
    await expect(reader().summary(address, async () => ({ confirmed: 1, unconfirmed: 0 }))).rejects.toMatchObject({ code: 'EADDRESSSOURCE' }); expect(summaries).toBe(1);
  });
});
it('bounds redirects and oversized payloads without another origin or fallback', async () => {
  mode = 'redirect'; await expect(reader().history(address, '')).rejects.toThrow(); expect(paths).toEqual(['/blocks/tip/height']);
  mode = 'largeBody'; await expect(reader().summary(address, balance)).rejects.toThrow();
});
it('cancels queued and active work, cleans caller listeners and permits a fresh retry', async () => {
  const r = reader(1000); const controller = new AbortController(); mode = 'timeout';
  const remove = jest.spyOn(controller.signal, 'removeEventListener'); const pending = r.summary(address, balance, controller.signal);
  await new Promise(resolve => setTimeout(resolve, 30)); controller.abort(); await expect(pending).rejects.toMatchObject({ code: 'ETIMEDOUT' });
  expect(remove).toHaveBeenCalledWith('abort', expect.any(Function)); mode = '';
  expect((await r.summary(address, balance)).chain_stats.tx_count).toBe(13500);
  const aborted = new AbortController(); aborted.abort(); const before = paths.length;
  await expect(r.history(address, '', aborted.signal)).rejects.toThrow(); expect(paths).toHaveLength(before);
});
it('bounds the entire operation including a silent native response', async () => {
  mode = 'timeout'; await expect(reader(50).summary(address, balance)).rejects.toMatchObject({ code: 'ETIMEDOUT' });
});
it('cancels work queued behind the source check without starting a second native request', async () => {
  const r = reader(1000), first = new AbortController(), queued = new AbortController(); mode = 'timeout';
  const pending = r.summary(address, balance, first.signal);
  const pendingResult = pending.catch(error => error);
  await new Promise(resolve => setTimeout(resolve, 25));
  const waiting = r.history(address, '', queued.signal); const waitingResult = waiting.catch(error => error);
  await new Promise(resolve => setTimeout(resolve, 25)); queued.abort();
  expect((await waitingResult).code).toBe('ETIMEDOUT'); expect(paths).toEqual(['/blocks/tip/height']);
  first.abort(); expect((await pendingResult).code).toBe('ETIMEDOUT');
  mode = ''; expect(await r.history(address, '')).toHaveLength(10);
});
it('uses one connection for each kind of read, however many run', async () => {
  let connected = 0, maximum = 0;
  server.on('connection', socket => { connected++; maximum = Math.max(maximum, connected); socket.once('close', () => connected--); });
  const r = reader(); await Promise.all([r.summary(address, balance), r.summary(address, balance), r.history(address, '')]);
  expect(maximum).toBeLessThanOrEqual(3);
});
describe('history pages', () => {
  const asked = (): number => paths.filter(p => p.includes('/txs')).length;
  const slow = (ms: number): { finished: () => number; peak: () => number } => {
    let finished = 0, open = 0, peak = 0; const [answer] = server.listeners('request') as http.RequestListener[];
    server.removeAllListeners('request');
    // Like the index: the page is finished even when its client has gone.
    server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      if (!req.url!.includes('/txs')) { answer(req, res); return; }
      peak = Math.max(peak, ++open);
      setTimeout(() => { finished++; open--; answer(req, res); }, ms);
    });
    return { finished: () => finished, peak: () => peak };
  };
  it('asks the index two or three times for five readers of one page, not ten times', async () => {
    slow(30); const r = reader();
    const pages = await Promise.all(Array.from({ length: 5 }, () => r.history(address, '')));
    expect(pages.every(page => page.length === 10)).toBe(true);
    // A reader who arrives during the repeat starts with that one and needs one more.
    expect(asked()).toBeGreaterThanOrEqual(2); expect(asked()).toBeLessThanOrEqual(3);
  });
  it('keeps the read of a reader who gave up for the next one', async () => {
    slow(200); const r = reader(), gone = new AbortController();
    const first = r.history(address, '', gone.signal).catch(error => error);
    await new Promise(resolve => setTimeout(resolve, 100)); gone.abort();
    expect((await first).code).toBe('ETIMEDOUT');
    expect(await r.history(address, '')).toHaveLength(10);
    // The abandoned read, and the repeat asked for after its answer.
    expect(asked()).toBe(2);
  });
  it('never has two reads of one page open, so a repeat always follows its first answer', async () => {
    const { finished, peak } = slow(30), r = reader();
    await r.history(address, ''); expect(finished()).toBe(2);
    await Promise.all([r.history(address, ''), r.history(address, '')]);
    expect(finished()).toBeGreaterThanOrEqual(4); expect(peak()).toBe(1);
  });
  it('halves the reads of a list that two callers ask for at the same time, as measured live', async () => {
    // 2026-12-24, 09:35 to 09:45: 513 of 586 visits were two whole operations of two reads each, milliseconds apart.
    slow(60); const r = reader(), list = Array.from({ length: 40 }, (_, n) => 'tb1pwatched' + n);
    const caller = (): Promise<unknown[]> => Promise.all(list.map(value => r.history(value, '')));
    const first = caller(); await new Promise(resolve => setTimeout(resolve, 13));
    const pages = (await Promise.all([first, caller()])).flat() as unknown[][];
    expect(pages.every(page => page.length === 10)).toBe(true);
    const reads = list.map(value => paths.filter(p => p.includes(value + '/txs')).length);
    expect(Math.min(...reads)).toBe(2); expect(Math.max(...reads)).toBeLessThanOrEqual(3);
    expect(reads.reduce((sum, n) => sum + n, 0)).toBeLessThanOrEqual(list.length * 2 + 8);
    // Nothing is kept: the next visit reads both again.
    await r.history(list[0], ''); expect(paths.filter(p => p.includes(list[0] + '/txs')).length).toBe(reads[0] + 2);
  });
  it('asks once for the first answer and once for the repeat, however many readers have the same first answer', async () => {
    const { peak } = slow(30), r = reader();
    const pages = await Promise.all(Array.from({ length: 6 }, () => r.history(address, '')));
    expect(pages.every(page => page.length === 10)).toBe(true); expect(asked()).toBe(2); expect(peak()).toBe(1);
  });
  it('fails every reader of a shared page whose second read differs', async () => {
    slow(30); mode = 'changedHistory'; const r = reader();
    const results = await Promise.allSettled([r.history(address, ''), r.history(address, ''), r.history(address, '')]);
    for (const result of results) { expect(result).toMatchObject({ status: 'rejected', reason: { code: 'EADDRESSSOURCE' } }); }
    mode = ''; expect(await r.history(address, '')).toHaveLength(10);
  });
  it('does not share pages of different cursors or addresses', async () => {
    slow(10); const r = reader();
    await Promise.all([r.history(address, ''), r.history(address, hash(10)), r.history('tb1pother', '')]);
    expect(asked()).toBe(6);
  });
});
describe('checks of the chain around a read', () => {
  const heights = (): number => paths.filter(p => p.startsWith('/block-height/')).length;
  const other = (n: number): string => 'tb1preader' + n;
  /** Holds answers to `path` until released. */
  const hold = (path: (url: string) => boolean): { release: () => void; held: () => number } => {
    const [answer] = server.listeners('request') as http.RequestListener[]; let waiting: (() => void)[] = [], open = false, held = 0;
    server.removeAllListeners('request');
    server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      if (open || !path(req.url!)) { answer(req, res); return; }
      held++; waiting.push(() => answer(req, res));
    });
    return { held: () => held, release: () => { open = true; waiting.forEach(go => go()); waiting = []; } };
  };
  const until = async (ready: () => boolean): Promise<void> => { while (!ready()) { await new Promise(resolve => setTimeout(resolve, 2)); } };

  it('are shared by readers of different addresses', async () => {
    const r = reader(), all = Array.from({ length: 20 }, (_, n) => other(n));
    const pages = await Promise.all(all.map(value => r.history(value, '')));
    expect(pages.every(page => page.length === 10)).toBe(true);
    // Alone each reader needs four. Every page is still read twice.
    expect(paths.filter(p => p.includes('/txs'))).toHaveLength(40); expect(heights()).toBeLessThanOrEqual(44);
  });
  it('notice a block that was replaced during the read, for every reader', async () => {
    const pages = hold(url => url.includes('/txs')), r = reader();
    const results = Promise.allSettled([r.history(other(1), ''), r.history(other(2), '')]);
    await until(() => pages.held() === 2);
    // Same height, another block: core and index agree on the new one.
    core.rpc.call.mockImplementation(async (method, params) => method === 'getblockchaininfo'
      ? { chain: 'signet', blocks: 20, bestblockhash: hash(77), signet_challenge: '51' } : hash(params[0] === 20 ? 77 : params[0]));
    const [answer] = server.listeners('request') as http.RequestListener[]; server.removeAllListeners('request');
    server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => { if (req.url === '/block-height/20') { res.end(hash(77)); } else { answer(req, res); } });
    pages.release();
    for (const result of await results) { expect(result).toMatchObject({ status: 'rejected', reason: { code: 'EADDRESSSOURCE' } }); }
  });
  it('go on for the others when one reader leaves', async () => {
    const check = hold(url => url === '/blocks/tip/height'), r = reader(), gone = new AbortController();
    const first = r.history(other(1), '', gone.signal).catch(error => error), second = r.history(other(2), '');
    await until(() => check.held() === 1); gone.abort();
    expect((await first).code).toBe('ETIMEDOUT'); check.release();
    expect(await second).toHaveLength(10);
  });
  it('end when the last reader leaves, and do not fail the next one', async () => {
    const check = hold(url => url === '/blocks/tip/height'), r = reader(1000), gone = new AbortController();
    const first = r.history(other(1), '', gone.signal).catch(error => error);
    await until(() => check.held() === 1); gone.abort();
    // In the same turn, before the ended check has settled.
    const next = r.history(other(2), ''); expect((await first).code).toBe('ETIMEDOUT');
    check.release(); expect(await next).toHaveLength(10);
  });
  it('and slow histories nobody waits for leave room for another address', async () => {
    const slow = hold(url => /slow\d\/txs/.test(url)), r = reader(1000), gone = new AbortController();
    const left = Promise.allSettled([1, 2, 3].map(n => r.history('tb1pslow' + n, '', gone.signal)));
    await until(() => slow.held() === 3); gone.abort(); await left;
    expect(await r.history(other(1), '')).toHaveLength(10); slow.release();
  });
  it('do not pass one failure on to later readers', async () => {
    const r = reader(); mode = 'wrongHash';
    await expect(r.history(other(1), '')).rejects.toThrow('differs from the owned active chain');
    mode = ''; expect(await r.history(other(1), '')).toHaveLength(10);
  });
});
it.each(['https://127.0.0.1:3022', 'http://example.com', 'http://user:pass@127.0.0.1:3022', 'http://127.0.0.1:3022/path', 'http://127.0.0.1:3022?fallback=1', ''])('rejects unqualified origin %s', url => {
  expect(() => new AddressHttpReader(url, jest.fn())).toThrow();
});

it.each<AddressReadPhase>(['checkpoint-before', 'address-validation', 'balance-first', 'http-summary-first',
  'http-summary-repeat', 'balance-repeat', 'checkpoint-after'])('reports actual failure phase %s without changing the error or read guards', async phase => {
  const report = jest.fn(), failure = Object.assign(Error('private origin/address/body/auth must not be copied'), { code: 'EOOPS' });
  let checkpoints = 0, balances = 0, httpSummaries = 0;
  const r = new AddressHttpReader(origin, async (height, readHash, signal) => {
    checkpoints++;
    if (phase === 'checkpoint-before' && checkpoints === 1 || phase === 'checkpoint-after' && checkpoints === 2) { throw failure; }
    return verifyAddressHttpSource(height, readHash, core, signal);
  }, 15000, { report });
  const connection = (r as unknown as { connection: { get: (url: string, options: unknown) => Promise<unknown> } }).connection;
  const get = connection.get.bind(connection);
  jest.spyOn(connection, 'get').mockImplementation((url, options) => {
    if (url.includes('/address/')) {
      httpSummaries++;
      if (phase === 'http-summary-first' && httpSummaries === 1 || phase === 'http-summary-repeat' && httpSummaries === 2) { return Promise.reject(failure); }
    }
    return get(url, options);
  });
  await expect(r.summary(address, async () => {
    balances++;
    if (phase === 'balance-first' && balances === 1 || phase === 'balance-repeat' && balances === 2) { throw failure; }
    return balance();
  }, undefined, async () => { if (phase === 'address-validation') { throw failure; } })).rejects.toBe(failure);
  expect(report).toHaveBeenCalledTimes(1);
  expect(report.mock.calls[0][0]).toMatchObject({ phase, category: 'upstream-failure', consumerDeadlineMs: 15000 });
  expect(JSON.stringify(report.mock.calls)).not.toContain('private origin/address/body/auth');
  expect(report.mock.calls[0][0].elapsedMs).toBeGreaterThanOrEqual(report.mock.calls[0][0].phaseElapsedMs);
});

it('keeps exact validation/balance/body/proof order and emits no diagnostic on success', async () => {
  const order: string[] = [], report = jest.fn();
  const r = new AddressHttpReader(origin, async (height, readHash, signal) => {
    order.push(order.length ? 'checkpoint-after' : 'checkpoint-before');
    return verifyAddressHttpSource(height, readHash, core, signal);
  }, 15000, { report });
  const connection = (r as unknown as { connection: { get: (url: string, options: unknown) => Promise<unknown> } }).connection;
  const get = connection.get.bind(connection);
  jest.spyOn(connection, 'get').mockImplementation((url, options) => { if (url.includes('/address/')) { order.push('http-summary'); } return get(url, options); });
  await r.summary(address, async () => { order.push('balance'); return balance(); }, undefined, async () => { order.push('validation'); });
  expect(order).toEqual(['checkpoint-before', 'validation', 'balance', 'http-summary', 'http-summary', 'balance', 'checkpoint-after']);
  expect(report).not.toHaveBeenCalled();
});

it.each(['changedSummary', 'wrongHash'])('diagnostic preserves %s source-disagreement rejection', async defect => {
  mode = defect; const report = jest.fn();
  const r = new AddressHttpReader(origin, (height, readHash, signal) => verifyAddressHttpSource(height, readHash, core, signal), 15000, { report });
  if (defect === 'wrongHash') { await expect(r.summary(address, balance)).rejects.toThrow('Address source differs'); }
  else { await expect(r.summary(address, balance)).rejects.toMatchObject({ code: 'EADDRESSSOURCE' }); }
  expect(report).toHaveBeenCalledTimes(1);
  expect(report.mock.calls[0][0].category).toBe(defect === 'changedSummary' ? 'source-disagreement' : 'upstream-failure');
});

it.each([5000, 15000])('caller cancellation %sms or existing operation deadline keeps raw ownership and discards late response', async budget => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'performance'] });
  try {
    const controller = new AbortController(), admission = new AddressReadAdmission(1), report = jest.fn();
    let entered: () => void = jest.fn(), finish: (value: { confirmed: number; unconfirmed: number }) => void = jest.fn();
    const started = new Promise<void>(resolve => { entered = resolve; });
    const raw = new Promise<{ confirmed: number; unconfirmed: number }>(resolve => { finish = resolve; });
    const r = new AddressHttpReader(origin, (height, readHash, signal) => verifyAddressHttpSource(height, readHash, core, signal), 15000, { report, now: (): number => Date.now() });
    const result = admission.run(() => r.summary(address, () => admission.track(() => { entered(); return raw; }), controller.signal));
    const ended = result.catch(error => error); await started;
    jest.advanceTimersByTime(budget); if (budget === 5000) { controller.abort(); }
    expect(await ended).toMatchObject({ code: 'ETIMEDOUT' });
    expect(report.mock.calls[0][0]).toMatchObject({ phase: 'balance-first', category: budget === 5000 ? 'caller-cancelled' : 'operation-deadline', elapsedMs: budget });
    await expect(admission.run(async () => 'another address')).rejects.toMatchObject({ code: 'EADDRESSBUSY' });
    const priorPaths = paths.length;
    finish({ confirmed: 1210000000000, unconfirmed: 0 });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(paths).toHaveLength(priorPaths); expect(report).toHaveBeenCalledTimes(1);
    await expect(admission.run(async () => 'fresh observation')).resolves.toBe('fresh observation');
  } finally { jest.useRealTimers(); }
});

it.each(['throws', 'rejects'])('reporter %s does not replace source failure', async behavior => {
  const failure = Object.assign(Error('original source failure'), { code: 'EOOPS' });
  const r = new AddressHttpReader(origin, async () => { throw failure; }, 15000, {
    report: (): Promise<void> => { if (behavior === 'throws') { throw Error('logger failure'); } return Promise.reject(Error('logger failure')); },
  });
  await expect(r.summary(address, balance)).rejects.toBe(failure);
  await Promise.resolve();
});
describe('slow summaries', () => {
  const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
  const wide = (name: string, reads: AddressHttpReader): Promise<unknown> => reads.summary(name, balance).then(value => value.chain_stats.tx_count, error => error.code);
  let slow: Map<string, number>, asked: Map<string, number>, busy: number, most: number;
  beforeEach(() => {
    slow = new Map(); asked = new Map(); busy = 0; most = 0;
    server.removeAllListeners('request');
    server.on('request', (req, res) => {
      const path = req.url!, name = path.split('/').pop()!;
      if (path === '/blocks/tip/height') { res.end('20'); return; }
      if (path.startsWith('/block-height/')) { res.end(hash(Number(name))); return; }
      asked.set(name, (asked.get(name) ?? 0) + 1); busy++; most = Math.max(most, busy);
      // Like the real index: works on after a disconnect, and is quick once it has finished.
      setTimeout(() => { busy--; slow.delete(name); res.end(JSON.stringify({ ...summary(), address: name })); }, slow.get(name) ?? 0);
    });
  });

  it('answers other addresses while one is slow', async () => {
    slow.set('large', 4000); const r = reader(3000);
    const large = wide('large', r); await pause(50);
    expect(await Promise.all(Array.from({ length: 10 }, (_, n) => wide('small' + n, r)))).toEqual(Array(10).fill(13500));
    expect(await large).toBe('ETIMEDOUT');
  });
  it('lets a retry join the read that is still running, so a large address finishes', async () => {
    slow.set('large', 1500);
    const hurried = reader(500), patient = reader(10000);
    expect(await Promise.all([wide('large', hurried), wide('large', hurried)])).toEqual(['ETIMEDOUT', 'ETIMEDOUT']);
    expect(await wide('large', patient)).toBe(13500);
    // One shared slow read, then the fresh repeat that every answer needs.
    expect(asked.get('large')).toBe(2);
  });
  it('never repeats a reading with an answer asked for before it', async () => {
    const r = reader(), readBalance = jest.fn(balance);
    await Promise.all(Array.from({ length: 5 }, () => r.summary(address, readBalance)));
    expect(asked.get(address)).toBeGreaterThanOrEqual(2);
    expect(asked.get(address)).toBeLessThan(10);
    expect(readBalance).toHaveBeenCalledTimes(10);
  });
  it('bounds the work on the index and drops reads nobody waits for', async () => {
    for (let n = 0; n < 20; n++) { slow.set('large' + n, 700); }
    const r = reader(300);
    expect(await Promise.all(Array.from({ length: 20 }, (_, n) => wide('large' + n, r)))).toEqual(Array(20).fill('ETIMEDOUT'));
    await pause(900);
    expect(most).toBe(4); expect(asked.size).toBe(4); expect(busy).toBe(0);
    expect(await wide('small', r)).toBe(13500);
  });
});

it('refuses a duplicate in the second history response immediately', async () => {
  mode = 'badRepeat';
  await expect(reader().history(address, '')).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
  expect(histories).toBe(2);
});
it('refuses a different address in the second summary immediately', async () => {
  mode = 'badRepeat';
  await expect(reader().summary(address, balance)).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
  expect(summaries).toBe(2);
});
it('rechecks from scratch if the first answer is already one block newer than the check', async () => {
  mode = 'aheadOnce';
  await expect(reader().history(address, '')).resolves.toHaveLength(10);
  expect(histories).toBe(3);
});
it('never serves a block that no check of the chain has seen', async () => {
  mode = 'aheadAlways';
  await expect(reader().history(address, '')).rejects.toMatchObject({ code: 'EADDRESSSOURCE' });
  expect(histories).toBe(2);
});
it('rechecks from scratch if a new block appears on the repeat', async () => {
  mode = 'nextBlock';
  await expect(reader().history(address, '')).resolves.toHaveLength(10);
  expect(histories).toBe(4);
});
