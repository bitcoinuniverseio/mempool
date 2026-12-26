import test from 'node:test';
import assert from 'node:assert/strict';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { archiveOf, manifest, options } from './edge/log-archive-expiry.mjs';

const TOOL = fileURLToPath(new URL('./edge/log-archive-expiry.mjs', import.meta.url));
const NOW = Date.parse('2027-01-09T00:00:00Z');
const DEC = 'explorer.bitcoinuniverse.io-ssl_log-Dec-2026_NGINX.gz';

function folder(t, names, changed = '2027-01-01T03:00:00Z') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'log-expiry-')));
  t.after(() => rmSync(root, { recursive: true }));
  for (const name of names) { writeFileSync(join(root, name), 'x'); utimesSync(join(root, name), new Date(changed), new Date(changed)); }
  return root;
}
const names = list => list.map(entry => entry.name);

test('lists the Explorer archives of a finished month and nothing of other sites', t => {
  const mine = ['dev.explorer.bitcoinuniverse.io-Dec-2026_NGINX.gz', 'explorer.bitcoinuniverse.io-Dec-2026.gz', DEC];
  const root = folder(t, [...mine, 'inscribe.bitcoinuniverse.io-ssl_log-Jun-2026.gz', 'bitcoinuniverse.io-Jun-2026.gz', 'some.php.error.log']);
  const seen = manifest(root, { now: NOW });
  assert.deepEqual(names(seen.expired), [...mine].sort());
  assert.equal(seen.expiredBytes, 3);
  assert.equal(seen.otherFiles, 3);
  assert.ok(!JSON.stringify(seen).includes('inscribe'));
});

test('a similar name is reported and never listed as past its time', t => {
  const odd = [`${DEC}.bak`, `old-${DEC}`, 'explorer.bitcoinuniverse.io-ssl_log', 'myexplorer.bitcoinuniverse.io-Dec-2026.gz', 'explorer.bitcoinuniverse.io.evil.io-Dec-2026.gz', 'explorer.bitcoinuniverse.io-dec-2026.gz'];
  const seen = manifest(folder(t, odd), { now: NOW });
  assert.deepEqual(seen.expired, []);
  assert.deepEqual(seen.unrecognised, [...odd].sort());
  assert.equal(archiveOf('explorerXbitcoinuniverse.io-Dec-2026.gz'), null);
});

test('keeps a running month, a month just over, and a file still being written', t => {
  const root = folder(t, [DEC]);
  const at = (now, rest = {}) => manifest(root, { now: Date.parse(now), ...rest });
  assert.equal(at('2026-12-31T23:59:59Z').kept[0].reason, 'its month is not over');
  assert.equal(at('2027-01-07T23:59:59Z').kept[0].reason, 'its month ended too recently');
  assert.deepEqual(names(at('2027-01-08T00:00:00Z').expired), [DEC]);
  utimesSync(join(root, DEC), new Date('2027-01-08T12:00:00Z'), new Date('2027-01-08T12:00:00Z'));
  assert.equal(at('2027-01-09T00:00:00Z').kept[0].reason, 'changed too recently');
});

test('keeps links, folders and files with a second name', t => {
  const root = folder(t, ['target', 'explorer.bitcoinuniverse.io-Nov-2026.gz']);
  symlinkSync(join(root, 'target'), join(root, DEC));
  mkdirSync(join(root, 'explorer.bitcoinuniverse.io-Oct-2026.gz'));
  linkSync(join(root, 'explorer.bitcoinuniverse.io-Nov-2026.gz'), join(root, 'second'));
  const seen = manifest(root, { now: NOW });
  assert.deepEqual(seen.expired, []);
  assert.deepEqual(seen.kept.map(entry => entry.reason).sort(), ['not an ordinary file', 'not an ordinary file', 'the same file has a second name']);
});

test('refuses a linked folder and wrong options', t => {
  const root = folder(t, []); const link = `${root}-link`; symlinkSync(root, link); t.after(() => rmSync(link));
  assert.throws(() => manifest(link, { now: NOW }), /real, full path/);
  for (const keepDays of [0, -1, 1.5, NaN, 366]) { assert.throws(() => manifest(root, { now: NOW, keepDays }), /keep-days/); }
  assert.throws(() => manifest(root, { now: NaN }), /not a date/);
  for (const args of [[], ['--folder=/a', '--folder=/b'], ['--folder=/a', '--apply'], ['--folder=/a', '--delete=yes']]) { assert.throws(() => options(args)); }
});

test('changes nothing, and has no way to', t => {
  const root = folder(t, [DEC, 'other']);
  const run = spawnSync(process.execPath, [TOOL, `--folder=${root}`, '--now=2027-01-09T00:00:00Z'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const seen = JSON.parse(run.stdout);
  assert.equal(seen.dryRun, true); assert.deepEqual(names(seen.expired), [DEC]); assert.match(seen.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(readdirSync(root).sort(), [DEC, 'other'].sort());
  assert.match(readFileSync(TOOL, 'utf8'), /import \{ lstatSync, readdirSync, realpathSync \} from 'node:fs';/);
  assert.doesNotMatch(readFileSync(TOOL, 'utf8'), /unlink|rmSync|rmdir|truncate|writeFile|rename|child_process|import\(/);
});
