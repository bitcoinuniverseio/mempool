import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs, readArgs, selectIds } from './qa-args.mjs';

const TOOLS = ['modes-check', 'mobile-check', 'keyboard-check', 'address-page-smoke', 'chain-page-smoke', 'mobile-perf'];
const path = (tool) => fileURLToPath(new URL(`./${tool}.mjs`, import.meta.url));

test('flags and values are read, and a value may hold an equals sign', () => {
  assert.deepEqual(parseArgs(['--base=http://x/?a=b', '--out=./o'], ['base', 'out']), { base: 'http://x/?a=b', out: './o' });
});

test('anything unclear is refused', () => {
  assert.throws(() => parseArgs(['--only=home'], ['routes']), /unknown flag --only; known flags: --routes/);
  assert.throws(() => parseArgs(['home'], ['routes']), /unexpected argument "home"/);
  assert.throws(() => parseArgs(['--routes'], ['routes']), /needs a value/);
  assert.throws(() => parseArgs(['--routes='], ['routes']), /needs a value/);
  assert.throws(() => parseArgs(['--routes=a', '--routes=b'], ['routes']), /more than once/);
});

test('a selection keeps exactly the ids it names', () => {
  assert.deepEqual(selectIds('viewports', 'a,b', ['a', 'b', 'c']), ['a', 'b']);
  assert.throws(() => selectIds('viewports', 'a,tyop', ['a']), /--viewports matches nothing for: "tyop"/);
});

test('an imported tool leaves the command line to whoever imported it', () => {
  assert.deepEqual(readArgs(new URL('./mobile-check.mjs', import.meta.url).href, ['base'], ['node', '/elsewhere.mjs', '--other=1']), {});
});

for (const tool of TOOLS) {
  test(`${tool} stops at an unknown flag before it opens anything`, () => {
    const run = spawnSync(process.execPath, [path(tool), '--only=home'], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /unknown flag --only/);
    assert.equal(run.stdout, '');
  });

  test(`${tool} knows every flag it reads`, () => {
    const source = readFileSync(path(tool), 'utf8');
    const known = /readArgs\(import\.meta\.url, \[([^\]]*)\]/.exec(source)[1].match(/[a-zA-Z]+/g);
    const read = [...source.matchAll(/(?<![-\w])args\.([a-zA-Z]+)/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(read)].sort(), known.toSorted());
  });
}

test('every flag the workflow passes is known', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/universe-ci.yml', import.meta.url), 'utf8').replace(/\\\n\s*/g, '');
  let calls = 0;
  for (const [, tool, rest] of workflow.matchAll(/node (?:\S*\/)?([a-z-]+)\.mjs([^\n]*)/g)) {
    if (!TOOLS.includes(tool)) {continue;}
    calls += 1;
    const known = /readArgs\(import\.meta\.url, \[([^\]]*)\]/.exec(readFileSync(path(tool), 'utf8'))[1].match(/[a-zA-Z]+/g);
    for (const [, flag] of rest.matchAll(/--([a-zA-Z]+)=/g)) {assert.ok(known.includes(flag), `${tool} --${flag}`);}
  }
  assert.ok(calls > 0);
});
