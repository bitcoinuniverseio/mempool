import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./beside.sh', import.meta.url));
const run = (...args) => spawnSync('bash', [script, ...args], { encoding: 'utf8', timeout: 30_000 });
const folder = t => {
  const dir = mkdtempSync(join(tmpdir(), 'beside-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'lane');
};

test('start returns at once, and each check keeps its own words and its own end', t => {
  const dir = folder(t);
  const began = Date.now();
  const started = run('start', dir, 'bad=sleep 2; echo first; echo loud >&2; exit 3', 'good=echo "second $((1 + 1))"');
  assert.equal(started.status, 0, started.stderr);
  assert.ok(Date.now() - began < 1900, 'start waited for the check');
  const bad = run('result', dir, 'bad');
  assert.equal(bad.status, 3);
  assert.match(bad.stdout, /first\nloud\n/);
  // A red check does not stop the next one, and does not colour it.
  const good = run('result', dir, 'good');
  assert.equal(good.status, 0);
  assert.match(good.stdout, /second 2\n/);
  // Asked again, it says the same again.
  assert.equal(run('result', dir, 'bad').status, 3);
});

test('a lane that was stopped is a failure, not a wait and not a pass', t => {
  const dir = folder(t);
  // The check stops the lane that runs it, as a machine short of memory would.
  assert.equal(run('start', dir, 'first=echo begun; kill -9 $PPID', 'second=true').status, 0);
  const first = run('result', dir, 'first');
  assert.equal(first.status, 1);
  assert.match(first.stdout, /begun/);
  assert.match(first.stderr, /first ended without a result/);
  assert.equal(run('result', dir, 'second').status, 1);
});

test('a check that is unknown or was never started is a failure', t => {
  const dir = folder(t);
  assert.equal(run('result', dir, 'lint').status, 1);
  assert.equal(run('start', dir, 'lint=true').status, 0);
  assert.equal(run('result', dir, 'lint').status, 0);
  assert.equal(run('result', dir, 'lnit').status, 1);
});

test('results of an earlier start do not count', t => {
  const dir = folder(t);
  run('start', dir, 'lint=true');
  assert.equal(run('result', dir, 'lint').status, 0);
  run('start', dir, 'lint=exit 4');
  assert.equal(run('result', dir, 'lint').status, 4);
});

test('a start without a check, or with one it cannot name, is refused', t => {
  const dir = folder(t);
  writeFileSync(`${dir}-keep`, '');
  assert.equal(run('start', dir).status, 2);
  assert.equal(run('start', dir, 'npm run lint').status, 2);
  assert.equal(run('start', dir, '../lint=true').status, 2);
});
