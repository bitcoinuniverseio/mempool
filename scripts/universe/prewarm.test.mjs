import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, symlink, readFile, stat, truncate } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listFiles, prewarm, readPressure } from './prewarm.mjs';

const folder = async count => {
  const root = await mkdtemp(join(tmpdir(), 'prewarm-'));
  for (let i = 0; i < count; i++) await writeFile(join(root, `f${i}`), 'x'.repeat(10));
  return root;
};
const noWait = async () => {};

test('reads every regular file, also in folders below, and follows no link', async () => {
  const root = await folder(3); await mkdir(join(root, 'sub')); await writeFile(join(root, 'sub', 'g'), 'y'.repeat(5)); await symlink('/etc/hostname', join(root, 'link'));
  const files = await listFiles([root]); assert.equal(files.length, 4);
  const result = await prewarm(files, { filesPerSecond: 1e6, maxRise: 3, pressure: async () => 5, wait: noWait });
  assert.deepEqual([result.status, result.files, result.bytes], ['done', 4, 35]);
});

test('stops when the pressure rises by more than allowed, or cannot be read', async () => {
  const files = await listFiles([await folder(10)]); const series = [5, 8, 8.1];
  const risen = await prewarm(files, { filesPerSecond: 1e6, maxRise: 3, checkEvery: 2, wait: noWait, pressure: async () => series.shift() });
  assert.deepEqual([risen.status, risen.files, risen.start, risen.now], ['stopped', 4, 5, 8.1]);
  assert.equal((await prewarm(files, { filesPerSecond: 1, maxRise: 3, pressure: async () => null })).files, 0);
  const lost = [5, null]; assert.equal((await prewarm(files, { filesPerSecond: 1e6, maxRise: 3, checkEvery: 2, wait: noWait, pressure: async () => lost.shift() })).status, 'stopped');
});

test('keeps to the rate', async t => {
  // Its own clock: on a busy machine the reads themselves took 220 ms, and the wait was rightly shorter.
  let clock = 0; const waits = []; t.mock.method(Date, 'now', () => clock);
  const files = await listFiles([await folder(5)]); const options = { filesPerSecond: 10, maxRise: 3, pressure: async () => 5 };
  await prewarm(files, { ...options, wait: async ms => { waits.push(ms); clock += ms; } });
  assert.deepEqual(waits, [100, 100, 100, 100, 100]);
  // Time that passes anyway counts: 60 ms more after each wait leave 40 to wait, and a late start is made up for.
  waits.length = 0; await prewarm(files, { ...options, wait: async ms => { waits.push(ms); clock += ms + 60; } });
  assert.deepEqual(waits, [100, 40, 40, 40, 40]);
});

test('a file that has gone meanwhile is counted, not an error', async () => {
  const files = [...await listFiles([await folder(1)]), { path: '/nonexistent/file', ino: 1, size: 1 }];
  const result = await prewarm(files, { filesPerSecond: 1e6, maxRise: 3, pressure: async () => 5, wait: noWait });
  assert.deepEqual([result.status, result.gone], ['done', 1]);
});

test('reads the full pressure over 300 seconds and changes nothing', async () => {
  const root = await folder(1); const path = join(root, 'io');
  await writeFile(path, 'some avg10=1.00 avg60=2.00 avg300=33.00 total=1\nfull avg10=4.00 avg60=5.00 avg300=6.50 total=2\n');
  assert.equal(await readPressure(path), 6.5); assert.equal(await readPressure(join(root, 'none')), null);
  const before = await stat(join(root, 'f0'));
  const out = execFileSync(process.execPath, [new URL('./prewarm.mjs', import.meta.url).pathname, '--files-per-second=1000', '--max-rise=100', root], { encoding: 'utf8' });
  // A machine short of memory may drop a file right after it was read, so the share is not fixed.
  assert.match(out, /2 files, 0\.0 MB, in memory: \d+\.\d%/); assert.equal(await readFile(join(root, 'f0'), 'utf8'), 'x'.repeat(10));
  assert.equal((await stat(join(root, 'f0'))).mtimeMs, before.mtimeMs);
});

test('small files in memory do not hide a large one that is missing', async () => {
  const root = await folder(50); const large = join(root, 'large'); await writeFile(large, '');
  await truncate(large, 400 * 4096); // Never written and never read, so no memory holds it, also where the folder is a memory disk.
  const out = execFileSync(process.execPath, [new URL('./prewarm.mjs', import.meta.url).pathname, '--check', root], { encoding: 'utf8' });
  const share = Number(/in memory: ([\d.]+)%/.exec(out)[1]); assert.ok(share < 50, out);
});

test('without fincore the reading still counts, and the check says it cannot tell', async () => {
  const root = await folder(3); const tool = new URL('./prewarm.mjs', import.meta.url).pathname;
  const start = args => spawnSync(process.execPath, [tool, ...args, root], { encoding: 'utf8', env: { PATH: root } });
  const check = start(['--check']);
  assert.equal(check.status, 4, check.stderr); assert.match(check.stdout, /in memory: unknown/);
  // A machine under pressure right now stops the reading for its own reason.
  const read = start(['--files-per-second=1000', '--max-rise=100']);
  assert.ok(read.status === 0 || read.status === 3, read.stderr);
  if (read.status === 0) assert.match(read.stdout, /"status":"done"[^]*in memory: unknown/);
});
