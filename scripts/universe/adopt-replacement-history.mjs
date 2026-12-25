#!/usr/bin/env node
/**
 * Hands the history of replaced transactions from the second explorer backend to the real one.
 *
 * On a way back the older version starts with its history set aside, so that it answers at once. Until
 * the history is back it saves no new replacement. The second backend goes on observing all of them and
 * writes its complete index when it stops. This takes over that index with everything it names.
 *
 *   node scripts/universe/adopt-replacement-history.mjs --from=<second cache> --to=<real cache> [--dry-run]
 *
 * Both backends must have stopped, the second one last. Run it as the user the real backend runs as.
 * Refuses when the real folder knows a replacement the second one does not, unless it has expired or
 * was the next to be released from a full history.
 * Never changes or removes a file that is there, except for the pointer. The former one stays beside it.
 *
 * Exit codes: 0 done or nothing to do, 2 wrong use, 3 refused.
 */
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, lstat, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const POINTER = 'rbf-history-current.json';
const ASIDE = `${POINTER}.aside`;
const INDEX = /^rbf-history-[0-9a-f]{64}-[0-9a-f-]{36}\.json$/;
const BODY = /^rbf-body-[0-9a-f]{64}-[0-9a-f-]{36}\.json$/;

export class Refused extends Error {}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function plain(path) {
  const info = await lstat(path);
  if (!info.isFile()) throw new Refused(`${path} is not a plain file`);
  return readFile(path);
}

/** The index a pointer names, checked against the checksum in the pointer. */
export async function readHistory(folder, name = POINTER) {
  const pointer = JSON.parse(await plain(join(folder, name)));
  if (pointer?.schemaVersion !== 'mempool-rbf-pointer-v2' || !INDEX.test(pointer.file ?? '')) throw new Refused(`${name} in ${folder} names no index`);
  const bytes = await plain(join(folder, pointer.file));
  if (digest(bytes) !== pointer.sha256) throw new Refused(`the index in ${folder} does not match its checksum`);
  const index = JSON.parse(bytes);
  if (index.schemaVersion !== 'mempool-rbf-history-v2' || !Array.isArray(index.bodies) || !Array.isArray(index.metadata)
    || !Array.isArray(index.trees) || !Array.isArray(index.expiring)) throw new Refused(`the index in ${folder} has another format`);
  return { pointer, bytes, index };
}

/**
 * Replacements only the real folder knows, sorted by why.
 *
 * The history has a fixed size. When it is full, every new replacement makes the backend release the
 * ones that expire next, in both versions. Those count as `released`: each expires no later than
 * everything the second backend still holds. Expired ones are not counted. All others would be `lost`.
 */
export function onlyIn(real, second, now = Date.now()) {
  const times = index => new Map(index.expiring.map(([id, time]) => [id, new Date(time).getTime()]));
  const known = new Set(second.metadata.map(([id]) => id)), until = times(real), held = times(second);
  const root = new Map(real.trees.flatMap(tree => Object.keys(tree).filter(id => id !== 'root').map(id => [id, tree.root])));
  // A whole tree goes with its newest transaction, so only the times of those count.
  const inner = new Set(second.trees.flatMap(tree => Object.keys(tree).filter(id => id !== 'root' && id !== tree.root)));
  const next = Math.min(...[...held].filter(([id]) => !inner.has(id)).map(([, time]) => time));
  const result = { lost: [], released: [] };
  for (const [id] of real.metadata) {
    if (known.has(id) || until.get(id) <= now) continue;
    const time = until.get(root.get(id) ?? id);
    result[held.size && time <= next ? 'released' : 'lost'].push(id);
  }
  return result;
}

async function sync(path) { const handle = await open(path, 'r'); try { await handle.sync(); } finally { await handle.close(); } }

async function place(from, to, name) {
  try { await copyFile(join(from, name), join(to, name), constants.COPYFILE_EXCL); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const [a, b] = await Promise.all([plain(join(from, name)), plain(join(to, name))]);
    if (!a.equals(b)) throw new Refused(`${name} is there with other content`);
    return 0;
  }
  await sync(join(to, name));
  return 1;
}

export async function adopt(from, to, { dryRun = false, now = Date.now() } = {}) {
  const second = await readHistory(from);
  // The real folder's own history is the one set aside. Without one the pointer itself must be readable.
  let own = POINTER;
  try { await lstat(join(to, ASIDE)); own = ASIDE; } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const real = await readHistory(to, own);
  if (second.index.network !== real.index.network) throw new Refused('the two folders belong to different networks');
  const { lost, released } = onlyIn(real.index, second.index, now);
  if (lost.length) throw new Refused(`${lost.length} replacements are only in the real folder, for example ${lost[0]}`);
  const files = [...new Set(second.index.bodies.map(body => body.file))];
  if (!files.every(file => BODY.test(file ?? ''))) throw new Refused('the index names a file of another kind');
  const before = new Set(real.index.metadata.map(([id]) => id));
  const result = { replacements: second.index.metadata.length, added: second.index.metadata.filter(([id]) => !before.has(id)).length, released: released.length, files: files.length, copied: 0 };
  if (dryRun) return result;
  for (const file of files) result.copied += await place(from, to, file);
  await place(from, to, second.pointer.file);
  const again = await readHistory(from);
  if (again.pointer.sha256 !== second.pointer.sha256) throw new Refused('the second backend is still writing');
  if (own === POINTER) await copyFile(join(to, POINTER), join(to, ASIDE), constants.COPYFILE_EXCL);
  const temporary = join(to, `rbf-pointer-incomplete-${randomUUID()}.json`);
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(JSON.stringify(second.pointer)); await handle.sync(); } finally { await handle.close(); }
  await rename(temporary, join(to, POINTER));
  await sync(to);
  return result;
}

async function main(args) {
  const given = Object.fromEntries(args.map(arg => { const [key, ...rest] = arg.replace(/^--/, '').split('='); return [key, rest.join('=')]; }));
  const { from, to, ...rest } = given;
  if (!from || !to || Object.keys(rest).some(key => key !== 'dry-run')) { console.error('Use: --from=<second cache> --to=<real cache> [--dry-run]'); return 2; }
  try { console.log(JSON.stringify(await adopt(from, to, { dryRun: 'dry-run' in rest }))); return 0; }
  catch (e) { console.error(`Nothing was switched: ${e.message}`); return 3; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
