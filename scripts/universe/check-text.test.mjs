import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const gateSource = readFileSync(new URL('./check-text.mjs', import.meta.url), 'utf8');
const scope = 'canonical-public-blocks-and-parent-peg-evidence';
const prefix = 'frontend/src/app/universe/liquid-observatory/';
const approved = ['liquid-evidence.ts', 'liquid-fixtures.ts', 'liquid-observatory.types.ts'];

function check(path, content) {
  const root = mkdtempSync(join(tmpdir(), 'universe-text-contract-'));
  try {
    const script = join(root, 'scripts/universe/check-text.mjs');
    const file = join(root, path);
    mkdirSync(dirname(script), { recursive: true });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(script, gateSource);
    writeFileSync(file, content);
    const result = spawnSync(process.execPath, [script, path], { encoding: 'utf8' });
    assert.equal(result.error, undefined);
    return result;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('the exact quoted Liquid wire enum remains unchanged in all three contract files', () => {
  for (const file of approved) {
    assert.equal(check(prefix + file, `scope: '${scope}';`).status, 0);
    assert.equal(check(prefix + file, `scope: "${scope}";`).status, 0);
  }
});

test('the same enum in any other authored file is rejected', () => {
  assert.equal(check(prefix + 'other-contract.ts', `scope: '${scope}';`).status, 1);
});

test('ordinary vocabulary beside an allowed enum is still rejected', () => {
  for (const file of approved) {
    const result = check(prefix + file, `scope: '${scope}'; // canonical prose`);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /canonical/);
  }
});

test('unquoted or changed Liquid enum values are rejected', () => {
  assert.equal(check(prefix + approved[0], `// ${scope}`).status, 1);
  assert.equal(check(prefix + approved[0], `scope: '${scope}-other';`).status, 1);
});

test('em dash remains rejected in an approved contract file', () => {
  const result = check(prefix + approved[0], `scope: '${scope}'; // ${String.fromCharCode(0x2014)}`);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /em dash/);
});

test('either dash is rejected in anything a reader sees, however it is written, in every language', () => {
  const [en, em] = [0x2013, 0x2014].map((code) => String.fromCharCode(code));
  const page = 'frontend/src/app/universe/hub/page.component.html';
  for (const dash of [en, em, '&ndash;', '&mdash;', '&#8211;', '&#8212;', '&#x2013;', '&#X2014;', '\\u2013', '\\u2014']) {
    assert.equal(check(page, `<p>1 ${dash} 10</p>`).status, 1, dash);
  }
  assert.equal(check('frontend/src/locale/messages.de.xlf', `<target>eins ${en} zwei</target>`).status, 1);
  assert.equal(check('frontend/src/locale/messages.de.xlf', `<target>eins ${em} zwei</target>`).status, 1);
  assert.equal(check(page, '<p>1 to 10, well-known, 5 \u2212 3</p>').status, 0);
  assert.equal(check('docs/note.md', `pages 1${en}10`).status, 0);
});

test('a space Angular would drop between two tags is rejected in templates', () => {
  const lost = check('frontend/src/app/universe/x/x.component.html', '<p><span>Paid from</span> <b>one</b></p>');
  assert.equal(lost.status, 1);
  assert.match(lost.stderr, /lost space/);
  assert.equal(check('frontend/src/app/universe/x/x.component.html', '<p><span>Paid from</span>&ngsp;<b>one</b></p>').status, 0);
  assert.equal(check('frontend/src/app/universe/x/x.component.html', '<p><span>Paid from</span> one</p>').status, 0);
  for (const line of ['<b>Art?</b> <ng-container>Check first</ng-container>', '<ng-container>Hidden</ng-container> <b>3</b>', '<ng-container><span>Too small:</span> </ng-container>']) {
    assert.equal(check('frontend/src/app/universe/x/x.component.html', line).status, 1, line);
    assert.equal(check('frontend/src/app/universe/x/x.component.html', line.replace('> <', '>&ngsp;<')).status, 0, line);
  }
  assert.equal(check('docs/x.html', '<p><span>Paid from</span> <b>one</b></p>').status, 0);
});
