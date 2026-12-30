import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adopt, readHistory } from './adopt-replacement-history.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const id = name => sha(`transaction ${name}`);
const POINTER = 'rbf-history-current.json', NOW = 1_800_000_000_000;

/** A cache folder whose index knows these replacements. Shared bodies get the same file name, as in a copy. */
async function folder(names, { expiring = [], trees = [], network = 'mainnet' } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'adopt-'));
  const bodies = [];
  for (const name of names) {
    const text = JSON.stringify({ txid: id(name) }), file = `rbf-body-${sha(text)}-${sha(name).slice(0, 8)}-0000-4000-8000-000000000000.json`;
    await writeFile(join(root, file), text); bodies.push({ txid: id(name), sha256: sha(text), bytes: text.length, file });
  }
  const text = JSON.stringify({ schemaVersion: 'mempool-rbf-history-v2', network, metadata: names.map(n => [id(n), {}]), bodies, trees: trees.map(list => ({ root: id(list[0]), ...Object.fromEntries(list.map(n => [id(n), {}])) })), expiring: expiring.map(([n, t]) => [id(n), t]) });
  const file = `rbf-history-${sha(text)}-${randomUUID()}.json`;
  await writeFile(join(root, file), text);
  await writeFile(join(root, POINTER), JSON.stringify({ schemaVersion: 'mempool-rbf-pointer-v2', file, sha256: sha(text) }));
  return root;
}
const setAside = async root => { await rename(join(root, POINTER), join(root, `${POINTER}.aside`)); await writeFile(join(root, POINTER), '{}'); };
const known = async root => (await readHistory(root)).index.metadata.map(([txid]) => txid);

test('takes over new replacements and keeps the former history beside them', async () => {
  const real = await folder(['a', 'b']), second = await folder(['a', 'b', 'c']);
  await setAside(real);
  const former = await readFile(join(real, `${POINTER}.aside`), 'utf8'), before = await readdir(real);
  assert.deepEqual(await adopt(second, real, { now: NOW }), { replacements: 3, added: 1, released: 0, files: 3, copied: 1 });
  assert.deepEqual(await known(real), ['a', 'b', 'c'].map(id));
  assert.equal(await readFile(join(real, `${POINTER}.aside`), 'utf8'), former);
  const after = await readdir(real);
  assert.ok(before.every(name => after.includes(name)) && !after.some(name => name.includes('incomplete')));
  for (const { file } of (await readHistory(real)).index.bodies) assert.ok(after.includes(file));
});

test('refuses while the real folder knows more, and changes nothing', async () => {
  const real = await folder(['a', 'b'], { expiring: [['b', NOW + 1]] }), second = await folder(['a', 'c']);
  await setAside(real);
  const before = await readdir(real);
  await assert.rejects(adopt(second, real, { now: NOW }), /only in the real folder/);
  assert.deepEqual(await readdir(real), before);
  assert.equal(await readFile(join(real, POINTER), 'utf8'), '{}');
});

test('a replacement whose time is over does not count as lost', async () => {
  const real = await folder(['a', 'b'], { expiring: [['b', new Date(NOW - 1).toISOString()]] }), second = await folder(['a', 'c']);
  await setAside(real);
  assert.equal((await adopt(second, real, { now: NOW })).added, 1);
});

test('refuses a damaged index, another network and a file with other content', async () => {
  const real = await folder(['a']); await setAside(real);
  const damaged = await folder(['a', 'c']), index = (await readHistory(damaged)).pointer.file;
  await writeFile(join(damaged, index), '{"schemaVersion":"mempool-rbf-history-v2"}');
  await assert.rejects(adopt(damaged, real), /checksum/);
  await assert.rejects(adopt(await folder(['a'], { network: 'signet' }), real), /different networks/);
  const second = await folder(['a', 'c']), shared = (await readHistory(second)).index.bodies[0].file;
  await writeFile(join(real, shared), 'something else');
  await assert.rejects(adopt(second, real), /other content/);
  assert.equal(await readFile(join(real, POINTER), 'utf8'), '{}');
});

test('a trial run only counts, and a second run changes nothing more', async () => {
  const real = await folder(['a']), second = await folder(['a', 'c']); await setAside(real);
  const before = await readdir(real);
  assert.equal((await adopt(second, real, { dryRun: true })).added, 1);
  assert.deepEqual(await readdir(real), before);
  await adopt(second, real);
  const after = await readdir(real);
  assert.equal((await adopt(second, real)).copied, 0);
  assert.deepEqual(await readdir(real), after);
});

test('what a full history released next is no loss, and anything newer is', async () => {
  // b replaced c. The pair goes together, also when c on its own would stay longer.
  const real = () => folder(['a', 'b', 'c'], { trees: [['b', 'c']], expiring: [['a', NOW + 900], ['b', NOW + 100], ['c', NOW + 950]] });
  const full = await real(); await setAside(full);
  const second = await folder(['a', 'd'], { expiring: [['a', NOW + 900], ['d', NOW + 990]] });
  const result = await adopt(second, full, { now: NOW });
  assert.equal(result.released, 2); assert.equal(result.added, 1);

  const other = await real(); await setAside(other);
  const older = await folder(['b', 'c', 'd'], { trees: [['b', 'c']], expiring: [['b', NOW + 100], ['c', NOW + 950], ['d', NOW + 990]] });
  await assert.rejects(adopt(older, other, { now: NOW }), /1 replacements are only in the real folder/);
});
