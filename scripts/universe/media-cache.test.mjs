import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createMediaCache, createQueue, firstOf, mediaWidthFor, requestedWidth } from './media-cache.mjs';

const png = (size, fill = 1) => ({ type: 'image/png', body: Buffer.alloc(size, fill) });
const fakeShrinker = { calls: 0, async shrink(body, width) { this.calls++; return Buffer.alloc(width, 2); } };

test('a requested width maps to the copy that covers it', () => {
  assert.equal(mediaWidthFor(48), 240);
  assert.equal(mediaWidthFor(241), 480);
  assert.equal(mediaWidthFor(5000), null);
  assert.equal(requestedWidth('/hub/x?rev=aa&w=480'), 480);
  assert.equal(requestedWidth('/hub/x?w=abc'), null);
});

test('forty people asking for one picture cause one read, and it survives a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'media-'));
  try {
    let reads = 0;
    const load = async () => { reads++; await new Promise((r) => setTimeout(r, 5)); return png(100); };
    const first = createMediaCache({ dir });
    const all = await Promise.all(Array.from({ length: 40 }, () => first.get('ord:a', load)));
    assert.equal(reads, 1);
    assert.ok(all.every((entry) => entry.body.length === 100));
    const again = createMediaCache({ dir });
    const found = await again.get('ord:a', () => { throw new Error('must not read'); });
    assert.equal(found.type, 'image/png');
    assert.deepEqual(found.body, png(100).body);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('small copies are made once, tiny art and drawings stay as they are', async () => {
  const cache = createMediaCache({ shrinker: fakeShrinker });
  const small = await cache.get('big', async () => png(50_000), { width: 240 });
  assert.equal(small.type, 'image/webp');
  assert.equal(small.body.length, 240);
  await cache.get('big', async () => png(50_000), { width: 240 });
  assert.equal(fakeShrinker.calls, 1);
  assert.equal((await cache.get('big', async () => null)).body.length, 50_000);
  assert.equal((await cache.get('tiny', async () => png(900), { width: 240 })).type, 'image/png');
  const svg = await cache.get('svg', async () => ({ type: 'image/svg+xml', body: Buffer.alloc(40_000, 3) }), { width: 240 });
  assert.equal(svg.type, 'image/svg+xml');
});

test('a shrinker that fails leaves the original in place', async () => {
  const cache = createMediaCache({ shrinker: { shrink: async () => { throw new Error('bad file'); } } });
  assert.equal((await cache.get('x', async () => png(50_000), { width: 240 })).type, 'image/png');
});

test('absent art is remembered, a busy source is asked again', async () => {
  let clock = 0;
  const cache = createMediaCache({ now: () => clock });
  let reads = 0;
  const absent = async () => { reads++; throw Object.assign(new Error('gone'), { status: 404 }); };
  await assert.rejects(cache.get('a', absent), { status: 404 });
  clock = 60_000;
  await assert.rejects(cache.get('a', absent), { status: 404 });
  assert.equal(reads, 1);
  await assert.rejects(cache.get('b', async () => { throw Object.assign(new Error('busy'), { status: 503 }); }));
  clock += 1_500;
  assert.equal((await cache.get('b', async () => png(10))).body.length, 10);
});

test('warm-up waits longer after every failure, and never holds a person back', async () => {
  let clock = 0;
  let reads = 0;
  const cache = createMediaCache({ now: () => clock });
  const busy = async () => { reads++; throw Object.assign(new Error('busy'), { status: 503 }); };
  // One warm-up pass every 45 seconds for a day.
  for (; clock < 86_400_000; clock += 45_000) await cache.get('a', busy, { background: true }).catch(() => {});
  assert.ok(reads <= 13, `asked ${reads} times in a day`);
  assert.equal((await cache.get('a', async () => png(10))).body.length, 10);

  reads = 0;
  const absent = async () => { reads++; throw Object.assign(new Error('gone'), { status: 404 }); };
  for (clock = 0; clock < 86_400_000; clock += 45_000) await cache.get('b', absent, { background: true }).catch(() => {});
  assert.ok(reads <= 9, `asked ${reads} times in a day`);
});

test('a person does not wait for a queued warm-up read of the same picture', async () => {
  const cache = createMediaCache({ readsAtOnce: 3 });
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  const slow = [cache.get('x', () => gate, { background: true }), cache.get('y', () => gate, { background: true }), cache.get('z', () => gate, { background: true })];
  const seen = await Promise.race([
    cache.get('z', async () => png(10)),
    new Promise((resolve) => setTimeout(() => resolve('still waiting'), 200)),
  ]);
  open(png(20));
  await Promise.all(slow);
  assert.notEqual(seen, 'still waiting');
});

test('warm-up reads leave places free for people', async () => {
  const queue = createQueue(5);
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  let warm = 0;
  const jobs = Array.from({ length: 8 }, () => queue.add(() => { warm++; return gate; }, true));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(warm, 3);
  assert.equal(await queue.add(async () => 'served'), 'served');
  open();
  await Promise.all(jobs);
  assert.equal(warm, 8);
});

test('people go before warm-up reads', async () => {
  const queue = createQueue(1);
  const order = [];
  let open;
  const gate = new Promise((resolve) => { open = resolve; });
  const jobs = [queue.add(() => gate), queue.add(async () => order.push('warm'), true), queue.add(async () => order.push('person'))];
  open();
  await Promise.all(jobs);
  assert.deepEqual(order, ['person', 'warm']);
});

test('the first source to answer wins; missing everywhere is missing', async () => {
  assert.equal(await firstOf([async () => { throw new Error('x'); }, async () => 2]), 2);
  assert.equal(await firstOf([() => new Promise((r) => setTimeout(() => r('slow'), 80).unref?.()), async () => 'backup'], 10), 'backup');
  const missing = async () => { throw Object.assign(new Error('no'), { status: 404 }); };
  await assert.rejects(firstOf([missing, missing]), { status: 404 });
  await assert.rejects(firstOf([missing, async () => { throw Object.assign(new Error('busy'), { status: 503 }); }]), { status: 503 });
});

test('a source that knows there is nothing ends the search', async () => {
  const proven = async () => { throw Object.assign(new Error('no'), { status: 404, final: true }); };
  let asked = false;
  await assert.rejects(firstOf([proven, async () => { asked = true; return 1; }]), { status: 404 });
  assert.equal(asked, false);
});

test('the folder is kept under its limit, oldest first', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'media-'));
  try {
    const cache = createMediaCache({ dir, diskBytes: 2500 });
    for (const key of ['a', 'b', 'c', 'd']) { await cache.get(key, async () => png(1000)); await new Promise((r) => setTimeout(r, 5)); }
    assert.ok(await cache.trim() <= 2500);
    const files = readdirSync(dir).flatMap((shard) => readdirSync(join(dir, shard)));
    assert.equal(files.length, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
