import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROUTES } from './capture.mjs';
import { assertCaptureArgs, assertNotEmpty } from './capture-args.mjs';

const CAPTURE = fileURLToPath(new URL('./capture.mjs', import.meta.url));
// Nothing listens here, so an accepted command line stops at the base check
// and no browser is ever opened by this file.
const CLOSED = '--base=http://127.0.0.1:9';
const NINE = 'home,block,tx,pulse,simplicity-overview,lightning-resilience,chain-menu,dogecoin,zcash';

const available = {
  routes: ROUTES.map((route) => route.id),
  viewports: ['320', '1440'],
  themes: ['default', 'dark'],
  states: ['populated'],
};
const check = (...argv) => () => assertCaptureArgs(argv, available);

function capture(...argv) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [CAPTURE, CLOSED, ...argv], {
    encoding: 'utf8', timeout: 30_000,
  });
  return { status, stdout, stderr };
}

test('the command line that captured the whole matrix is refused', () => {
  const run = capture(`--only=${NINE}`);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /unknown flag --only/);
  assert.doesNotMatch(run.stdout, /capturing/);
});

test('--routes selects exactly the nine routes it names', () => {
  const run = capture(`--routes=${NINE}`);
  const line = /capturing 9 of \d+ routes: (\S+)/.exec(run.stdout);
  assert.ok(line, run.stdout + run.stderr);
  assert.deepEqual(line[1].split(',').sort(), NINE.split(',').sort());
  assert.match(run.stderr, /cannot reach/);
});

test('no selection still means the full matrix', () => {
  const run = capture();
  assert.match(run.stdout, new RegExp(`capturing ${ROUTES.length} of ${ROUTES.length} routes`));
});

test('one misspelt route fails the run even when the others match', () => {
  assert.throws(check('--routes=home,tyop'), /--routes matches nothing for: "tyop"/);
  const run = capture('--routes=home,tyop');
  assert.equal(run.status, 1);
  assert.doesNotMatch(run.stdout, /capturing/);
});

test('empty and unmatched selections are refused', () => {
  for (const flag of ['routes', 'viewports', 'themes', 'states']) {
    assert.throws(check(`--${flag}`), new RegExp(`--${flag} needs a value`));
    assert.throws(check(`--${flag}=`), new RegExp(`--${flag} needs a value`));
    assert.throws(check(`--${flag}=nope`), new RegExp(`--${flag} matches nothing`));
  }
  assert.throws(check('--routes=home,'), /matches nothing for: ""/);
  assert.throws(() => assertNotEmpty({ routes: [], themes: ['dark'] }), /no routes left/);
});

test('stray words and repeated flags are refused', () => {
  assert.throws(check('home,tx'), /unexpected argument/);
  assert.throws(check('--routes=home', '--routes=tx'), /more than once/);
});

test('every flag the workflows and docs pass is accepted', () => {
  assert.doesNotThrow(check(
    '--base=http://127.0.0.1:1', '--out=./artifacts', '--browser=firefox', '--shard=1/8',
    '--routes=home', '--states=populated', '--themes=default,dark', '--viewports=320,1440',
    '--reducedMotion', '--skipAxe', '--fullPage',
  ));
});
