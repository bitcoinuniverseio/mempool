#!/usr/bin/env node
/**
 * Gives a tested browser build the name of the release it is shipped in.
 *
 * CI builds a pull request on GitHub's test merge, so the build carries a commit
 * that is on no branch, while the backend of the same release names the merged
 * commit. Visitors then see two versions and the production check calls it a
 * mixed release. The name is changed only when git proves that both commits hold
 * exactly the same source. Anything else needs its own build.
 *
 * Usage: name-release.mjs <build directory> --built=<full sha> --release=<full sha>
 * Fetch the test merge first: git fetch origin <full sha>
 */
import { execFileSync } from 'node:child_process';
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FULL_SHA = /^[0-9a-f]{40}$/;
const NAME = /(window\.__env\.GIT_COMMIT_HASH = ')([^']*)(';)/g;
const CONFIG = /(?:^|[\\/])resources[\\/]config(?:\.template)?\.js$/;

export async function nameRelease({ root, built, release, repository = process.cwd() }) {
  for (const sha of [built, release]) {
    if (!FULL_SHA.test(sha ?? '')) throw new Error(`not a full commit id: ${sha}`);
  }
  const git = (...args) =>
    execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const trees = [built, release].map((sha) => git('rev-parse', '--verify', `${sha}^{tree}`));
  if (trees[0] !== trees[1]) throw new Error(`${built} and ${release} hold different source`);

  const files = (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => CONFIG.test(file));
  if (!files.length) throw new Error(`no resources/config.js under ${root}`);

  // Everything is read and checked first, so a refused build stays as it was.
  const short = release.slice(0, 9);
  const changes = [];
  for (const file of files) {
    const body = await readFile(file, 'utf8');
    const names = [...body.matchAll(NAME)].map((match) => match[2]);
    if (names.length !== 1) throw new Error(`${file} names ${names.length} commits`);
    const known = names[0].length >= 7 && (built.startsWith(names[0]) || release.startsWith(names[0]));
    if (!known) throw new Error(`${file} was built from ${names[0]}`);
    changes.push([file, body.replace(NAME, `$1${short}$3`)]);
  }
  for (const [file, body] of changes) {
    await writeFile(`${file}.partial`, body);
    await rename(`${file}.partial`, file);
  }
  return { name: short, files: files.length, tree: trees[0] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const option = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
  try {
    const done = await nameRelease({ root: process.argv[2], built: option('built'), release: option('release') });
    console.log(`${done.files} file(s) now name ${done.name}, source tree ${done.tree}`);
  } catch (error) {
    console.error(`Not renamed: ${error.message}`);
    process.exitCode = 1;
  }
}
