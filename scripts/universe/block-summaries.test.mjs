import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { backendReader, blockSummaryHashFor, createBlockSummaries } from './block-summaries.mjs';

const HASH = '00000000000000000000a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6';
const DAY = 24 * 3600_000;
const NOW = 1_800_000_000_000;
const rows = (count, time) => Array.from({ length: count }, (_, n) => ({
  txid: String(n).padStart(64, '0'), fee: n, vsize: 140.25, value: 1000 + n, rate: 2, ...(time ? { time } : {}), flags: 1,
}));

/** A backend with one block; `answer` may replace the summary answer. */
function backend({ summary = rows(3), count = summary.length, age = DAY, answer = null, block = true } = {}) {
  const seen = { summary: 0, block: 0 };
  const read = async (path) => {
    const type = 'application/json; charset=utf-8';
    if (path === `/api/v1/block/${HASH}`) {
      seen.block++;
      if (!block) throw new Error('timed out');
      if (block === 'late') await new Promise((done) => setTimeout(done, 3_000));
      return { status: 200, type, body: Buffer.from(JSON.stringify({ tx_count: count, timestamp: (NOW - age) / 1000 })) };
    }
    assert.equal(path, `/api/v1/block/${HASH}/summary`);
    seen.summary++;
    await new Promise((done) => setTimeout(done, 5));
    const special = answer?.(seen.summary);
    if (special instanceof Error) throw special;
    return special || { status: 200, type, body: Buffer.from(JSON.stringify(summary)) };
  };
  return { read, seen };
}

async function ask(store, headers = {}, method = 'GET') {
  const out = { headersSent: false, destroyed: false, writeHead(status, head) { this.status = status; this.headers = head; this.headersSent = true; }, end(body) { this.body = body; } };
  await store.serve({ method, headers }, out, HASH);
  return out;
}

test('only the summary of a block named by its hash is kept', () => {
  assert.equal(blockSummaryHashFor(`/api/v1/block/${HASH}/summary`), HASH);
  assert.equal(blockSummaryHashFor(`/api/v1/block/${HASH}/summary`, '?x=1'), null);
  assert.equal(blockSummaryHashFor(`/signet/api/v1/block/${HASH}/summary`), null);
  assert.equal(blockSummaryHashFor('/api/v1/block/951540/summary'), null);
  assert.equal(blockSummaryHashFor(`/api/v1/block/${HASH}/audit-summary`), null);
  assert.equal(blockSummaryHashFor(`/api/v1/block/${HASH}/tx/${HASH}/summary`), null);
});

test('twenty visitors cause one read, and the answer is the same bytes, also after a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'summaries-'));
  try {
    const source = backend();
    const store = createBlockSummaries({ read: source.read, dir, now: () => NOW });
    const all = await Promise.all(Array.from({ length: 20 }, () => ask(store)));
    assert.equal(source.seen.summary, 1);
    const exact = JSON.stringify(rows(3));
    assert.ok(all.every((one) => one.status === 200 && String(one.body) === exact));

    const again = createBlockSummaries({ read: async () => { throw new Error('backend is down'); }, dir, now: () => NOW });
    const zipped = await ask(again, { 'accept-encoding': 'gzip, br' });
    assert.equal(zipped.headers['x-api-cache'], 'hit');
    assert.equal(zipped.headers['content-encoding'], 'gzip');
    assert.equal(zipped.headers['content-length'], String(zipped.body.length));
    assert.equal(gunzipSync(zipped.body).toString(), exact);
    assert.equal(String((await ask(again, { 'accept-encoding': 'gzip;q=0' })).body), exact);
    assert.equal((await ask(again, {}, 'HEAD')).body, undefined);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a kept summary is used for 30 days, and says how long it has left', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'summaries-'));
  try {
    let clock = NOW;
    const source = backend();
    const store = createBlockSummaries({ read: source.read, dir, now: () => clock });
    await ask(store);
    clock = NOW + 29 * DAY;
    assert.equal((await ask(store)).headers['cache-control'], `public, max-age=${24 * 3600}`);
    assert.equal(source.seen.summary, 1);
    clock = NOW + 30 * DAY;
    assert.equal((await ask(store)).headers['x-api-cache'], 'miss');
    assert.equal(source.seen.summary, 2);
    clock = NOW + 61 * DAY;
    const restarted = createBlockSummaries({ read: source.read, dir, now: () => clock });
    await ask(restarted);
    assert.equal(source.seen.summary, 3);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('errors, cut answers and doubtful blocks are never kept', async () => {
  let clock = NOW;
  const json = 'application/json';
  const cases = {
    'a failed read': { answer: (n) => n === 1 && { status: 500, type: json, body: Buffer.from('{"error":"x"}') } },
    'an unreachable backend': { answer: (n) => n === 1 && new Error('refused') },
    'a missing block': { answer: (n) => n === 1 && { status: 404, type: json, body: Buffer.from('no') } },
    'an empty list': { summary: [] },
    'not JSON': { answer: () => ({ status: 200, type: json, body: Buffer.from('[{"txid"') }) },
    'too few rows': { count: 4 },
    'an unknown block': { block: false },
    'a young block without its times': { age: 3600_000 },
  };
  for (const [name, options] of Object.entries(cases)) {
    const source = backend(options);
    const store = createBlockSummaries({ read: source.read, now: () => clock });
    const first = await ask(store);
    if (first.status !== 200) {
      assert.ok(first.status >= 500, name);
      assert.equal(first.headers['cache-control'], 'no-store', name);
      clock += 1_001;
      assert.equal((await ask(store)).status, 200, name);
    } else {
      assert.equal(first.headers['cache-control'], 'public, max-age=60', name);
      await ask(store);
    }
    assert.equal(source.seen.summary, 2, name);
  }
  const young = backend({ age: 60_000, summary: rows(3, 1_799_999_000) });
  const store = createBlockSummaries({ read: young.read, now: () => clock });
  await store.warm(HASH);
  assert.equal((await ask(store)).headers['x-api-cache'], 'hit');
  assert.equal(young.seen.summary, 1);
});

test('a late answer about the block does not hold the summary up for long', async () => {
  const source = backend({ block: 'late' });
  const started = Date.now();
  const first = await ask(createBlockSummaries({ read: source.read, now: () => NOW }));
  assert.equal(first.status, 200);
  assert.ok(Date.now() - started < 2_500);
  assert.equal(first.headers['cache-control'], 'public, max-age=60');
});

test('a backend that is restarting is asked again, a broken answer is not', async () => {
  const free = createServer(); await new Promise((done) => free.listen(0, '127.0.0.1', done));
  const port = free.address().port; await new Promise((done) => free.close(done));
  const read = backendReader(new URL(`http://127.0.0.1:${port}`), 5_000, (attempt) => (attempt < 20 ? 50 : null));
  const waiting = read('/x');
  await new Promise((done) => setTimeout(done, 120));
  let asked = 0;
  const up = createServer((req, res) => {
    asked++;
    if (req.url === '/x') { res.end('[]'); return; }
    res.writeHead(200, { 'content-length': 50 }); res.write('[1'); setTimeout(() => res.destroy(), 10);
  });
  await new Promise((done) => up.listen(port, '127.0.0.1', done));
  try {
    const found = await waiting;
    assert.equal(found.status, 200);
    assert.equal(String(found.body), '[]');
    await assert.rejects(read('/cut'));
    assert.equal(asked, 2);
  } finally { up.closeAllConnections(); up.close(); }
  await assert.rejects(backendReader(new URL(`http://127.0.0.1:${port}`), 5_000)('/x'));
});

test('a damaged file is read again from the backend', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'summaries-'));
  try {
    const source = backend();
    await ask(createBlockSummaries({ read: source.read, dir, now: () => NOW }));
    const [shard] = readdirSync(dir);
    const [file] = readdirSync(join(dir, shard));
    writeFileSync(join(dir, shard, file), `{"type":"application/json","length":500,"at":${NOW}}\nshort`);
    const after = await ask(createBlockSummaries({ read: source.read, dir, now: () => NOW }));
    assert.equal(String(after.body), JSON.stringify(rows(3)));
    assert.equal(source.seen.summary, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the gateway reads the newest block ahead and answers from its copy when the backend is gone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'summaries-'));
  const seconds = Math.floor(Date.now() / 1000);
  let summaries = 0;
  const up = createServer((req, res) => {
    const send = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(body); };
    if (req.url === '/api/v1/blocks/tip/hash') return send(HASH);
    if (req.url === `/api/v1/block/${HASH}`) return send(JSON.stringify({ tx_count: 2, timestamp: seconds }));
    if (req.url === `/api/v1/block/${HASH}/summary`) { summaries++; return send(JSON.stringify(rows(2, seconds))); }
    res.writeHead(404); res.end('{}');
  });
  await new Promise((done) => up.listen(0, '127.0.0.1', done));
  const free = createServer(); await new Promise((done) => free.listen(0, '127.0.0.1', done));
  const port = free.address().port; await new Promise((done) => free.close(done));
  const gateway = spawn(process.execPath, [fileURLToPath(new URL('./gateway.mjs', import.meta.url))], {
    stdio: 'ignore',
    env: { PATH: process.env.PATH, HOME: dir, STATE_DIRECTORY: dir, UNIVERSE_GATEWAY_PORT: String(port), UNIVERSE_GATEWAY_WARM_HUB: '0', UNIVERSE_GATEWAY_WARM_ART: '0', UNIVERSE_GATEWAY_WARM_SHOWCASE: '0', UNIVERSE_GATEWAY_BACKEND: `http://127.0.0.1:${up.address().port}`, UNIVERSE_GATEWAY_OVERLAY: 'http://127.0.0.1:9', UNIVERSE_GATEWAY_HUB: 'http://127.0.0.1:9' },
  });
  const get = (path) => new Promise((done) => {
    httpRequest({ host: '127.0.0.1', port, path }, (res) => { let text = ''; res.on('data', (part) => { text += part; }); res.on('end', () => done({ status: res.statusCode, headers: res.headers, text })); })
      .on('error', () => done({ status: 0 })).end();
  });
  try {
    const kept = () => { try { return readdirSync(join(dir, 'block-summaries')).length; } catch { return 0; } };
    for (let n = 0; n < 200 && !kept(); n++) await new Promise((done) => setTimeout(done, 50));
    assert.equal(summaries, 1, 'read before anyone asked');
    await new Promise((done) => setTimeout(done, 100));
    up.closeAllConnections(); await new Promise((done) => up.close(done));
    const answer = await get(`/api/v1/block/${HASH}/summary`);
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['x-api-cache'], 'hit');
    assert.deepEqual(JSON.parse(answer.text), rows(2, seconds));
  } finally {
    gateway.kill('SIGKILL');
    up.closeAllConnections(); up.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
