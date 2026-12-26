import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { nameRelease } from './name-release.mjs';

const config = (sha) => `window.__env.MAINNET_ENABLED = true;\nwindow.__env.GIT_COMMIT_HASH = '${sha}';\nwindow.__env.X = '1';\n`;

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'name-release-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const repository = join(root, 'repository');
  const build = join(root, 'build');
  await mkdir(repository);
  const git = (...args) => execFileSync('git', [
    '-C', repository, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args,
  ], { encoding: 'utf8' }).trim();
  git('init', '-q');
  await writeFile(join(repository, 'a'), 'one');
  git('add', '.');
  git('commit', '-qm', 'built');
  const built = git('rev-parse', 'HEAD');
  git('commit', '-q', '--allow-empty', '-m', 'the same source, merged');
  const release = git('rev-parse', 'HEAD');
  await writeFile(join(repository, 'a'), 'two');
  git('commit', '-qam', 'other source');
  const other = git('rev-parse', 'HEAD');
  const files = ['resources/config.js', 'resources/config.template.js', 'es/resources/config.js'].map((name) => join(build, name));
  for (const file of files) {
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, config(built.slice(0, 7)));
  }
  return { repository, root: build, built, release, other, files };
}

const read = (files) => Promise.all(files.map((file) => readFile(file, 'utf8')));

test('every language gets the name the backend reports, and nothing else changes', async (t) => {
  const { files, other, ...request } = await fixture(t);
  assert.equal((await nameRelease(request)).files, 3);
  const expected = files.map(() => config(request.release.slice(0, 9)));
  assert.deepEqual(await read(files), expected);
  await nameRelease(request);
  assert.deepEqual(await read(files), expected, 'a second run changes nothing');
});

test('a build of other source keeps its name', async (t) => {
  const { files, other, ...request } = await fixture(t);
  const before = await read(files);
  await assert.rejects(nameRelease({ ...request, release: other }), /different source/);
  await assert.rejects(nameRelease({ ...request, built: 'f'.repeat(40) }));
  await assert.rejects(nameRelease({ ...request, built: request.built.slice(0, 7) }), /full commit id/);
  assert.deepEqual(await read(files), before);
});

test('one file from another build refuses all of them', async (t) => {
  const { files, other, ...request } = await fixture(t);
  await writeFile(files[2], config('abcdef0'));
  const before = await read(files);
  await assert.rejects(nameRelease(request), /was built from abcdef0/);
  assert.deepEqual(await read(files), before);
});
