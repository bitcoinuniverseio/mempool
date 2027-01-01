jest.mock('../api/websocket-handler', () => ({}));
jest.mock('../api/fee-api', () => ({}));
jest.mock('../api/mempool-blocks', () => ({}));
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: { $getRawTransaction: jest.fn(), $getBlockHash: jest.fn(), $getOutspends: jest.fn() } }));
jest.mock('../api/common', () => ({ Common: { isLiquid: () => false } }));
jest.mock('../api/backend-info', () => ({}));
jest.mock('../api/transaction-utils', () => ({ __esModule: true, default: { $getTransactionExtended: jest.fn(), extendMempoolTransaction: (tx: object) => ({ ...tx, extended: true }) } }));
jest.mock('../api/loading-indicators', () => ({ setProgress: jest.fn() }));
jest.mock('../api/blocks', () => ({ __esModule: true, default: { getBlocks: jest.fn() } }));
jest.mock('../api/bitcoin/bitcoin-client', () => ({}));
jest.mock('../api/difficulty-adjustment', () => ({}));
jest.mock('../repositories/TransactionRepository', () => ({}));
jest.mock('../api/cpfp', () => ({}));
jest.mock('../tasks/pools-updater', () => ({}));
jest.mock('../api/chain-tips', () => ({}));

import { Transaction } from 'bitcoinjs-lib';
import { createHash } from 'crypto';
import express from 'express';
import http from 'http';
import { AddressInfo } from 'net';
import config from '../config';
import api from '../api/bitcoin/bitcoin-api-factory';
import blocks from '../api/blocks';
import transactionUtils from '../api/transaction-utils';
import routes from '../api/bitcoin/bitcoin.routes';
import { BlockHashReads } from '../api/bitcoin/block-hash-reads';
import { ConfirmedReads, LIVE_HEAD_START_MS, liveOrProven } from '../api/bitcoin/confirmed-reads';
import { HeldBlock, OperatedIndex } from '../api/bitcoin/operated-index';

const id = (text: string): string => createHash('sha256').update(text).digest('hex');
const GENESIS = '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f';

const payment = new Transaction();
payment.version = 2;
payment.addInput(Buffer.from(id('funding'), 'hex'), 1, 0xfffffffd);
payment.setWitness(0, [Buffer.alloc(71, 1), Buffer.alloc(33, 2)]);
payment.addOutput(Buffer.from('0014' + 'ab'.repeat(20), 'hex'), 900);
const coinbase = new Transaction();
coinbase.addInput(Buffer.alloc(32), 0xffffffff, 0xffffffff, Buffer.from('03a0860101', 'hex'));
coinbase.addOutput(Buffer.from('51', 'hex'), 5000);
const PAID = payment.getId(), MINED = coinbase.getId();
const describeTx = (tx: Transaction, fee: number) => ({
  txid: tx.getId(), version: tx.version, locktime: tx.locktime, size: tx.byteLength(), weight: tx.weight(), fee,
  vin: tx.ins.map(input => ({ txid: Buffer.from(input.hash).reverse().toString('hex'), vout: input.index, sequence: input.sequence, is_coinbase: tx.isCoinbase(),
    prevout: tx.isCoinbase() ? null : { value: 1000, scriptpubkey_address: 'bc1qpayer' } })),
  vout: tx.outs.map(output => ({ value: output.value, scriptpubkey: output.script.toString('hex') })),
});

/** An electrs whose node is gone: it answers from what it has written. */
const index = { tip: 98, genesis: GENESIS, hash: (height: number): string => id(`block${height}`), minedAt: 95 as number | null, hang: false, body: (value: any) => value, hex: (value: string) => value, afterStatus: (): void => undefined, noBodies: false, bodiesAsked: 0, asked: [] as string[] };
function answer(path: string): [number, unknown] {
  if (path === '/blocks/tip/height') { return [200, index.tip]; }
  const height = /^\/block-height\/(\d+)$/.exec(path);
  if (height) { return Number(height[1]) > index.tip ? [404, 'Block not found'] : [200, height[1] === '0' ? index.genesis : index.hash(Number(height[1]))]; }
  const [, txid, part] = /^\/tx\/([0-9a-f]{64})(?:\/(\w+))?$/.exec(path) ?? [];
  const tx = txid === PAID ? payment : txid === MINED ? coinbase : null;
  if (part === 'status') { index.afterStatus(); }
  if (part === 'status') { return [200, !tx || index.minedAt === null ? { confirmed: false } : { confirmed: true, block_height: index.minedAt, block_hash: index.hash(index.minedAt), block_time: 1_798_000_000 }]; }
  if (!tx) { return [404, 'Transaction not found']; }
  return [200, part === 'hex' ? index.hex(tx.toHex()) : index.body(describeTx(tx, tx === payment ? 100 : 0))];
}
const electrs = http.createServer((req, res) => {
  index.asked.push(req.url!);
  if (index.hang) { return; }
  // Light mode with a dead node: the block is known, the transaction itself never arrives.
  if (/^\/tx\/[0-9a-f]{64}(\/hex)?$/.test(req.url!)) { index.bodiesAsked++; if (index.noBodies) { return; } }
  const [status, body] = answer(req.url!); res.statusCode = status; res.end(typeof body === 'string' ? body : JSON.stringify(body));
});
const listen = (server: http.Server): Promise<string> => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
const previous = { backend: config.MEMPOOL.BACKEND, network: config.MEMPOOL.NETWORK };
let origin = '', base = '', app: http.Server, held: HeldBlock[];
beforeAll(async () => {
  origin = await listen(electrs);
  config.MEMPOOL.BACKEND = 'electrum'; config.MEMPOOL.NETWORK = 'mainnet'; config.ELECTRUM.INDEX_HTTP_URL = origin;
  const mounted = express(); routes.initRoutes(mounted); app = http.createServer(mounted);
  base = await listen(app) + config.MEMPOOL.API_URL_PREFIX;
});
afterAll(() => {
  config.MEMPOOL.BACKEND = previous.backend; config.MEMPOOL.NETWORK = previous.network; delete config.ELECTRUM.INDEX_HTTP_URL;
  for (const server of [electrs, app]) { server.closeAllConnections(); server.close(); }
});
const down = Object.assign(new Error('RPC transport failed'), { code: 'ECONNREFUSED' });
const live = (error: unknown): void => { for (const read of [api.$getRawTransaction, api.$getBlockHash, api.$getOutspends, transactionUtils.$getTransactionExtended]) { jest.mocked(read as any).mockReset().mockRejectedValue(error); } };
beforeEach(() => {
  Object.assign(index, { tip: 98, genesis: GENESIS, hash: (height: number) => id(`block${height}`), minedAt: 95, hang: false, body: (value: any) => value, hex: (value: string) => value, afterStatus: () => undefined, noBodies: false, bodiesAsked: 0 });
  held = Array.from({ length: 11 }, (_, position) => ({ height: 90 + position, id: id(`block${90 + position}`) }));
  jest.mocked(blocks.getBlocks).mockImplementation(() => held as any);
  live(down);
});
const reads = (budget = 2000, network = 'mainnet'): ConfirmedReads => new ConfirmedReads(new OperatedIndex(origin, network, () => held, budget));

describe('what it proves without the node', () => {
  it('gives the bytes, the block and the full description of a confirmed payment', async () => {
    expect(await reads().hex(PAID.toUpperCase())).toBe(payment.toHex());
    expect(await reads().status(PAID)).toEqual({ confirmed: true, block_height: 95, block_hash: id('block95'), block_time: 1_798_000_000 });
    expect(await reads().transaction(PAID)).toMatchObject({ txid: PAID, fee: 100, status: { block_height: 95 }, vout: [{ value: 900 }] });
  });
  it('describes a coinbase as the live read does', async () => {
    expect((await reads().transaction(MINED)).vin[0]).toMatchObject({ is_coinbase: true, txid: '', vout: 0, prevout: null });
  });
  it('names blocks up to our own tip, although the index is behind it', async () => {
    expect(await reads().blockHash(100)).toBe(id('block100'));
    expect(await reads().blockHash(40)).toBe(id('block40'));
    expect(await reads().blockHash(0)).toBe(GENESIS);
    await expect(reads().blockHash(101)).rejects.toThrow();
  });
  it('names no block the index has replaced since the shared comparison', async () => {
    const selected = reads();
    expect(await selected.blockHash(100)).toBe(id('block100')); // compared at 98, which lasts five seconds
    index.tip = 99; index.hash = height => id(height >= 99 ? `fork${height}` : `block${height}`);
    await expect(selected.blockHash(99)).rejects.toThrow();
    index.tip = 100;
    await expect(selected.blockHash(100)).rejects.toThrow();
    expect(await selected.blockHash(98)).toBe(id('block98'));
  });
});

describe('an index that knows the block but cannot deliver the transaction', () => {
  // As seen on 2026-12-23 for 50aeb772...: /status answered at once, /hex not within 45 seconds.
  beforeEach(() => { index.noBodies = true; });
  afterEach(() => electrs.closeAllConnections());
  it('still proves the confirmation, during and after the hanging read', async () => {
    const selected = reads(300), hanging = selected.hex(PAID).then(() => 'answered', () => 'unavailable');
    expect(await selected.status(PAID)).toMatchObject({ confirmed: true, block_height: 95 });
    expect(await hanging).toBe('unavailable');
    expect(await selected.status(PAID)).toMatchObject({ confirmed: true, block_height: 95 });
    expect(await selected.blockHash(95)).toBe(id('block95'));
  });
  it('asks once and then leaves the index alone, however many readers there are', async () => {
    let clock = Date.now();
    const selected = new ConfirmedReads(new OperatedIndex(origin, 'mainnet', () => held, 300, () => clock));
    await expect(selected.transaction(PAID)).rejects.toThrow();
    expect(index.bodiesAsked).toBe(1);
    const settled = await Promise.allSettled(Array.from({ length: 40 }, (_, position) => position % 2 ? selected.hex(PAID) : selected.transaction(PAID)));
    expect(settled.every(result => result.status === 'rejected')).toBe(true);
    expect(index.bodiesAsked).toBe(1);
    clock += 10 * 60_000 + 1;
    await Promise.allSettled(Array.from({ length: 40 }, () => selected.hex(PAID)));
    expect(index.bodiesAsked).toBe(2);
    index.noBodies = false; clock += 10 * 60_000 + 1;
    expect(await selected.hex(PAID)).toBe(payment.toHex());
    expect((await selected.transaction(PAID)).txid).toBe(PAID);
  });
  it('asks for nothing whole when the confirmation is not proven', async () => {
    index.minedAt = null;
    await expect(reads().transaction(PAID)).rejects.toThrow();
    expect(index.bodiesAsked).toBe(0);
  });
  it('a transaction the index does not have is no reason to stop asking', async () => {
    index.noBodies = false;
    const selected = reads();
    await expect(selected.hex(id('unseen'))).rejects.toThrow();
    expect(await selected.hex(PAID)).toBe(payment.toHex());
  });
});

describe('sources that disagree are not an outage', () => {
  const refused = async (): Promise<void> => { for (const read of [reads().status(PAID), reads().transaction(PAID), reads().blockHash(40)]) { await expect(read).rejects.toThrow(); } };
  it('refuses another chain', async () => { index.genesis = id('other'); await refused(); });
  it('refuses another branch', async () => { index.hash = height => id(`fork${height}`); await refused(); });
  it('refuses a network it cannot tell apart', async () => { await expect(reads(2000, 'signet').status(PAID)).rejects.toThrow(); });
  it('refuses an index too old to compare', async () => { index.tip = 80; index.minedAt = 70; await refused(); });
  it('refuses when we hold no chain', async () => { held = []; await refused(); });
  it('refuses a block newer than any we hold', async () => { index.tip = 103; index.minedAt = 102; await expect(reads().status(PAID)).rejects.toThrow(); });
  it('refuses when the index is reorganised during the read', async () => {
    index.afterStatus = () => { index.hash = height => height < 98 ? id(`block${height}`) : id(`fork${height}`); };
    await expect(reads().status(PAID)).rejects.toThrow();
  });
  it('refuses when our own chain moves during the read', async () => {
    index.afterStatus = () => { held = held.map(block => ({ ...block, id: id(`fork${block.height}`) })); };
    await expect(reads().status(PAID)).rejects.toThrow();
  });
  it.each<[string, (body: any) => any]>([
    ['another amount', body => ({ ...body, vout: [{ ...body.vout[0], value: 901 }] })],
    ['another recipient', body => ({ ...body, vout: [{ ...body.vout[0], scriptpubkey: '51' }] })],
    ['another coin spent', body => ({ ...body, vin: [{ ...body.vin[0], vout: 0 }] })],
    ['a fee its amounts do not give', body => ({ ...body, fee: 99 })],
    ['no amount for a coin spent', body => ({ ...body, vin: [{ ...body.vin[0], prevout: null }] })],
  ])('refuses a description with %s', async (_name, change) => {
    index.body = change;
    await expect(reads().transaction(PAID)).rejects.toThrow();
  });
  it('refuses bytes of another transaction', async () => { index.hex = () => coinbase.toHex(); await expect(reads().hex(PAID)).rejects.toThrow(); });
});

describe('the routes while the node is down', () => {
  const get = async (path: string): Promise<{ status: number; source: string | null; text: string }> => {
    const response = await fetch(base + path);
    return { status: response.status, source: response.headers.get('x-universe-source'), text: await response.text() };
  };
  it('answers everything a confirmation check reads', async () => {
    expect(JSON.parse((await get(`tx/${PAID}/status`)).text)).toMatchObject({ confirmed: true, block_height: 95 });
    expect(await get(`tx/${PAID}/hex`)).toEqual({ status: 200, source: 'confirmed-index', text: payment.toHex() });
    expect(JSON.parse((await get(`tx/${PAID}`)).text)).toMatchObject({ txid: PAID, extended: true, status: { confirmed: true } });
    expect((await get('block-height/95')).text).toBe(id('block95'));
    expect((await get('block-height/100')).text).toBe(id('block100'));
  });
  it.each<[string, () => void]>([
    ['has it only as unconfirmed', () => { index.minedAt = null; }],
    ['is on another branch', () => { index.hash = height => id(`fork${height}`); }],
    ['is down too', () => { index.hang = true; electrs.closeAllConnections(); }],
  ])('says unavailable, never missing or unconfirmed, when the index %s', async (_name, arrange) => {
    arrange();
    const { status, source, text } = await get(`tx/${PAID}/status`);
    expect(status).toBe(503); expect(source).toBeNull(); expect(text).not.toContain('confirmed"');
  });
  it('says unavailable for a transaction the index does not have', async () => {
    for (const path of ['', '/status', '/hex']) { expect((await get(`tx/${id('unseen')}${path}`)).status).toBe(503); }
  });
  it('never says from the index whether a coin is spent', async () => {
    expect((await get(`tx/${PAID}/outspends`)).status).toBeGreaterThanOrEqual(500);
  });
  it('leaves live answers alone, "not found" included', async () => {
    jest.mocked(transactionUtils.$getTransactionExtended as any).mockResolvedValue({ txid: PAID, status: { confirmed: false } });
    expect(await get(`tx/${PAID}/status`)).toEqual({ status: 200, source: null, text: '{"confirmed":false}' });
    live(Object.assign(new Error('No such mempool or blockchain transaction'), { code: -5 }));
    expect(await get(`tx/${PAID}/status`)).toMatchObject({ status: 404, source: null });
  });
});

describe('the routes when only the bytes are out of reach', () => {
  it('keeps the confirmation, and says unavailable for the transaction and its bytes', async () => {
    index.noBodies = true;
    const get = (path: string): Promise<globalThis.Response> => fetch(`${base}tx/${PAID}${path}`);
    for (const path of ['/hex', '']) {
      const response = await get(path);
      expect([response.status, response.headers.get('x-universe-source')]).toEqual([503, null]);
    }
    const status = await get('/status');
    expect([status.status, status.headers.get('x-universe-source')]).toEqual([200, 'confirmed-index']);
    expect(await status.json()).toEqual({ confirmed: true, block_height: 95, block_hash: id('block95'), block_time: 1_798_000_000 });
    electrs.closeAllConnections();
  });
});

describe('live first', () => {
  const never = (): Promise<string> => new Promise(() => undefined);
  const later = (value: string, ms: number) => (): Promise<string> => new Promise(resolve => setTimeout(() => resolve(value), ms));
  const missing = (error: unknown): boolean => error === 'missing';
  it('does not ask the index while the live read answers in time', async () => {
    const proven = jest.fn();
    expect(await liveOrProven(later('live', 5), proven, missing, 200)).toEqual({ value: 'live', proven: false });
    expect(proven).not.toHaveBeenCalled();
  });
  it('does not wait for a live read that hangs', async () => {
    expect(await liveOrProven(never, later('proven', 5), missing, 10)).toEqual({ value: 'proven', proven: true });
  });
  it('still takes a slow live answer when the index cannot help', async () => {
    expect(await liveOrProven(later('live', 60), async () => { throw new Error('unknown'); }, missing, 10)).toEqual({ value: 'live', proven: false });
    expect(await liveOrProven(later('live', 60), never, missing, 10)).toEqual({ value: 'live', proven: false });
  });
  it('gives the live error when neither can answer', async () => {
    await expect(liveOrProven(async () => { throw 'down'; }, async () => { throw new Error('unknown'); }, missing, 10)).rejects.toBe('down');
    await expect(liveOrProven(async () => { throw 'down'; }, null, missing, 10)).rejects.toBe('down');
  });
});

describe('a proof that fails while the live read is silent', () => {
  const isMissing = (): boolean => false;
  const silent = (): Promise<string> => new Promise(() => undefined);
  it('is tried once more, so one stall does not leave the reader waiting for the node', async () => {
    const proven = jest.fn().mockRejectedValueOnce(new Error('stalled')).mockResolvedValue('proven');
    expect(await liveOrProven(silent, proven, isMissing, 1)).toEqual({ value: 'proven', proven: true });
    expect(proven).toHaveBeenCalledTimes(2);
  });
  it('is not tried a third time, and the live answer still counts', async () => {
    let answer: (value: string) => void = () => undefined;
    const proven = jest.fn().mockRejectedValue(new Error('not provable'));
    const read = liveOrProven(() => new Promise<string>(resolve => { answer = resolve; }), proven, isMissing, 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(proven).toHaveBeenCalledTimes(2);
    answer('live');
    expect(await read).toEqual({ value: 'live', proven: false });
  });
  it('is not repeated once the live read has failed', async () => {
    const proven = jest.fn().mockRejectedValue(new Error('not provable'));
    await expect(liveOrProven(async () => { throw new Error('node down'); }, proven, isMissing, 1)).rejects.toThrow('node down');
    expect(proven).toHaveBeenCalledTimes(1);
  });
  it('does not inherit a comparison that was running out', async () => {
    index.hang = true;
    // Long enough for a busy machine: with 300 ms the second proof ran out too, and nothing was left to answer.
    const shared = new ConfirmedReads(new OperatedIndex(origin, 'mainnet', () => held, 3_000));
    const early = shared.blockHash(100).catch(() => 'failed');
    await new Promise(resolve => setTimeout(resolve, 1_500));
    index.hang = false;
    expect(await liveOrProven(silent, () => shared.blockHash(100), isMissing, 1)).toEqual({ value: id('block100'), proven: true });
    expect(await early).toBe('failed');
  });
});

describe('how long readers of a height wait for a silent node', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });
  const silent = (): Promise<string> => new Promise(() => undefined);
  const reader = (reads: BlockHashReads, source: object): { answer: unknown } => {
    const seen: { answer: unknown } = { answer: null };
    void reads.read(40, source as ConfirmedReads).then(answer => { seen.answer = answer; });
    return seen;
  };
  it('is one head start for the first, and nothing for those who come when it is over', async () => {
    const reads = new BlockHashReads(silent, () => false), source = { blockHash: async (): Promise<string> => 'proven' };
    const first = reader(reads, source);
    await jest.advanceTimersByTimeAsync(LIVE_HEAD_START_MS - 1);
    expect(first.answer).toBeNull();
    await jest.advanceTimersByTimeAsync(1);
    expect(first.answer).toEqual({ value: 'proven', proven: true });
    const next = reader(reads, source);
    await jest.advanceTimersByTimeAsync(0);
    expect(next.answer).toEqual({ value: 'proven', proven: true });
  });
  it('shares a proof only while it runs, and tries once more together when it fails', async () => {
    const outcomes: { resolve: (hash: string) => void; reject: (error: Error) => void }[] = [];
    const source = { blockHash: jest.fn(() => new Promise<string>((resolve, reject) => { outcomes.push({ resolve, reject }); })) };
    const reads = new BlockHashReads(silent, () => false), crowd = Array.from({ length: 50 }, () => reader(reads, source));
    await jest.advanceTimersByTimeAsync(LIVE_HEAD_START_MS);
    expect(source.blockHash).toHaveBeenCalledTimes(1);
    outcomes[0].reject(new Error('stalled')); await jest.advanceTimersByTimeAsync(0);
    expect(source.blockHash).toHaveBeenCalledTimes(2);
    outcomes[1].resolve('before'); await jest.advanceTimersByTimeAsync(0);
    expect(crowd.map(one => one.answer)).toEqual(Array(50).fill({ value: 'before', proven: true }));
    const later = reader(reads, source); await jest.advanceTimersByTimeAsync(0);
    expect(source.blockHash).toHaveBeenCalledTimes(3);
    outcomes[2].resolve('after'); await jest.advanceTimersByTimeAsync(0);
    expect(later.answer).toEqual({ value: 'after', proven: true });
  });
});

describe('the block at a height while the node hangs', () => {
  // As seen on 2026-12-24: Core read its mempool back after a restart and answered no height within 8 seconds.
  let release: ((outcome: (height: number) => Promise<string>) => void)[] = [];
  const asked = (): number[] => jest.mocked(api.$getBlockHash).mock.calls.map(([height]) => height as number);
  const hang = (): void => {
    jest.mocked(api.$getBlockHash).mockReset().mockImplementation(height => new Promise((resolve, reject) => {
      release.push(outcome => { outcome(height).then(resolve, reject); });
    }));
  };
  const get = async (height: number): Promise<{ status: number; source: string | null; text: string }> => {
    const response = await fetch(`${base}block-height/${height}`);
    return { status: response.status, source: response.headers.get('x-universe-source'), text: await response.text() };
  };
  const proven = (text: string): object => ({ status: 200, source: 'confirmed-index', text });
  const recover = async (): Promise<void> => {
    release.splice(0).forEach(go => go(async height => id(`block${height}`)));
    await new Promise(resolve => setTimeout(resolve, 20));
    jest.mocked(api.$getBlockHash).mockReset().mockImplementation(async height => id(`live${height}`));
  };
  beforeEach(hang);
  afterEach(recover);

  it('gives the proven hash without the node, and asks the node and the index once per height', async () => {
    const before = index.asked.length;
    // The node is released only after this test, so every answer here came without it.
    const answers = await Promise.all(Array.from({ length: 100 }, (_, n) => get(n % 2 ? 40 : 100)));
    expect(answers).toEqual(Array.from({ length: 100 }, (_, n) => proven(id(n % 2 ? 'block40' : 'block100'))));
    expect(asked().sort()).toEqual([100, 40]);
    // Work, not time: a machine that is busy enough answers a hundred readers late, however little it has to do.
    // One proof takes at most six requests. Each reader with their own made about 200.
    expect(index.asked.length - before).toBeLessThan(40);
  });
  it('does not send a hanging node one read for every height a crawler visits', async () => {
    const heights = Array.from({ length: 60 }, (_, n) => n + 1);
    expect(await Promise.all(heights.map(get))).toEqual(heights.map(height => proven(id(`block${height}`))));
    expect(asked()).toHaveLength(8);
    // What the index cannot prove still goes to the node, which alone can say "not found".
    const beyond = get(101);
    while (!asked().includes(101)) { await new Promise(resolve => setTimeout(resolve, 5)); }
    release.splice(0).forEach(go => go(async () => { throw Object.assign(new Error('Block height out of range'), { code: -8 }); }));
    expect(await beyond).toMatchObject({ status: 404, source: null });
  });
  it.each<[string, () => void]>([
    ['the index has replaced it', () => { index.tip = 100; index.hash = height => id(height >= 99 ? `fork${height}` : `block${height}`); }],
    ['our own chain has moved and the index has not', () => { index.tip = 100; held = held.map(block => block.height >= 99 ? { ...block, id: id(`fork${block.height}`) } : block); }],
    ['the index is down as well', () => { index.hang = true; electrs.closeAllConnections(); }],
  ])('names no block when %s, until the node answers', async (_name, arrange) => {
    arrange();
    const waiting = [get(100), get(99)];
    const early = await Promise.race([...waiting, new Promise(resolve => setTimeout(() => resolve('nothing'), 3_500))]);
    expect(early).toBe('nothing');
    release.splice(0).forEach(go => go(async height => id(`canonical${height}`)));
    expect(await Promise.all(waiting)).toEqual([100, 99].map(height => ({ status: 200, source: null, text: id(`canonical${height}`) })));
  }, 10_000);
  it('gives the new block once both chains have moved to it, and the live answer after recovery', async () => {
    expect(await get(100)).toEqual(proven(id('block100')));
    const moved = (height: number): string => id(height >= 99 ? `fork${height}` : `block${height}`);
    index.tip = 100; index.hash = moved; held = held.map(block => ({ ...block, id: moved(block.height) }));
    await new Promise(resolve => setTimeout(resolve, 5_100)); // the shared comparison of both chains lasts five seconds
    expect(await get(100)).toEqual(proven(id('fork100')));
    await recover();
    expect(await get(100)).toEqual({ status: 200, source: null, text: id('live100') });
  }, 15_000);
});
