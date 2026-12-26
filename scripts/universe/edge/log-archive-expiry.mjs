#!/usr/bin/env node
/**
 * Lists the monthly log archives of the Explorer that are past their time.
 *
 * It only lists. There is no option that removes anything: see
 * docs/operations/log-archive-expiry.md for the step that would, and for what
 * is left out on purpose.
 *
 *   node log-archive-expiry.mjs --folder=/home/ACCOUNT/logs --holds=$(base64 -w0 holds.json)
 *     [--keep-days=7] [--statistics=/home/ACCOUNT/tmp] [--now=2027-01-09T00:00:00Z]
 *
 * --holds must always be given, so that nobody forgets them. See
 * docs/operations/log-archive-holds.json.
 */
import { lstatSync, readdirSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const HOSTS = ['explorer.bitcoinuniverse.io', 'dev.explorer.bitcoinuniverse.io'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NAME = new RegExp(`^(${HOSTS.map(host => host.replaceAll('.', '\\.')).join('|')})(-ssl_log)?-(${MONTHS.join('|')})-(20\\d{2})(_NGINX)?\\.gz$`);
const DAY = 86_400_000;
/** The server may still add to an archive it touched this recently. */
const QUIET_DAYS = 2;

export function archiveOf(name) {
  const found = NAME.exec(name);
  if (!found) { return null; }
  const month = MONTHS.indexOf(found[3]);
  return { host: found[1], month: `${found[4]}-${String(month + 1).padStart(2, '0')}`, ends: Date.UTC(Number(found[4]), month + 1, 1) };
}

const DATE = /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * A hold keeps archives past their time: all of them, one month, or one file.
 * Without `until` it lasts until somebody removes it; with it, through that day.
 */
export function readHolds(value) {
  let list;
  try { list = JSON.parse(value); } catch { throw new Error('the holds are not valid JSON'); }
  if (!Array.isArray(list)) { throw new Error('the holds must be a list'); }
  for (const hold of list) {
    const wrong = !hold || typeof hold !== 'object' || Object.keys(hold).some(key => !['scope', 'reason', 'until'].includes(key))
      || !(hold.scope === 'all' || /^20\d{2}-(0[1-9]|1[0-2])$/.test(hold.scope) || archiveOf(String(hold.scope)))
      || typeof hold.reason !== 'string' || !hold.reason.trim()
      || !(hold.until === null || (DATE.test(hold.until) && new Date(`${hold.until}T00:00:00Z`).toISOString().startsWith(hold.until)));
    if (wrong) { throw new Error(`this hold cannot be understood: ${JSON.stringify(hold)}`); }
  }
  return list;
}

function holdOn(name, archive, holds, now) {
  return holds.find(hold => (hold.scope === 'all' || hold.scope === archive.month || hold.scope === name)
    && (hold.until === null || now < Date.parse(`${hold.until}T00:00:00Z`) + DAY));
}

function measure(folders, wanted = () => true) {
  const sum = { files: 0, bytes: 0, oldest: null, newest: null };
  const visit = folder => {
    let names;
    try { names = readdirSync(folder); } catch (error) { if (error.code === 'ENOENT') { return; } throw error; }
    for (const name of names) {
      const stat = lstatSync(join(folder, name));
      if (stat.isDirectory()) { visit(join(folder, name)); continue; }
      if (!stat.isFile() || !wanted(name)) { continue; }
      const day = stat.mtime.toISOString().slice(0, 10);
      sum.files++; sum.bytes += stat.size;
      if (!sum.oldest || day < sum.oldest) { sum.oldest = day; }
      if (!sum.newest || day > sum.newest) { sum.newest = day; }
    }
  };
  folders.forEach(visit);
  return sum;
}

/** The statistics programs keep their own data. It is measured here and never listed for removal. */
export function statistics(folder) {
  if (!isAbsolute(folder) || realpathSync(folder) !== folder) { throw new Error('the statistics folder must be given by its real, full path'); }
  return HOSTS.flatMap(host => [
    { host, program: 'awstats', ...measure([join(folder, 'awstats')], name => /^awstats\d{6}\./.test(name) && name.slice(14) === `${host}.txt`) },
    ...['webalizer', 'analog'].map(program => ({ host, program, ...measure([join(folder, program, host), join(folder, program, 'ssl', host)]) })),
  ]);
}

function reasonToKeep(archive, stat, owner, keepDays, now) {
  if (stat.isSymbolicLink() || !stat.isFile()) { return 'not an ordinary file'; }
  if (stat.nlink !== 1n) { return 'the same file has a second name'; }
  if (stat.uid !== owner) { return 'belongs to somebody other than the folder'; }
  if (now < archive.ends) { return 'its month is not over'; }
  if (now < archive.ends + keepDays * DAY) { return 'its month ended too recently'; }
  if (Number(stat.mtimeMs) > now - QUIET_DAYS * DAY) { return 'changed too recently'; }
  return null;
}

export function manifest(folder, { keepDays = 7, now = Date.now(), holds, statisticsFolder = null } = {}) {
  if (!Array.isArray(holds)) { throw new Error('the holds are missing'); }
  if (!Number.isInteger(keepDays) || keepDays < 1 || keepDays > 365) { throw new Error('keep-days must be a whole number from 1 to 365'); }
  if (!Number.isFinite(now)) { throw new Error('now is not a date'); }
  if (!isAbsolute(folder) || realpathSync(folder) !== folder) { throw new Error('the folder must be given by its real, full path'); }
  const own = lstatSync(folder, { bigint: true });
  if (!own.isDirectory()) { throw new Error('not a folder'); }
  const expired = []; const held = []; const kept = []; const unrecognised = []; let otherFiles = 0;
  for (const name of readdirSync(folder).sort()) {
    const archive = archiveOf(name);
    if (!archive) {
      if (HOSTS.some(host => name.includes(host))) { unrecognised.push(name); } else { otherFiles++; }
      continue;
    }
    const stat = lstatSync(join(folder, name), { bigint: true });
    const entry = { name, host: archive.host, month: archive.month, bytes: Number(stat.size), device: String(stat.dev), inode: String(stat.ino), modifiedNs: String(stat.mtimeNs) };
    const reason = reasonToKeep(archive, stat, own.uid, keepDays, now);
    if (reason) { kept.push({ ...entry, reason }); continue; }
    const hold = holdOn(name, archive, holds, now);
    if (hold) { held.push({ ...entry, reason: hold.reason, until: hold.until }); } else { expired.push(entry); }
  }
  const bytes = list => list.reduce((sum, entry) => sum + entry.bytes, 0);
  const months = {};
  for (const entry of [...expired, ...held, ...kept]) {
    const row = months[`${entry.host} ${entry.month}`] ??= { files: 0, bytes: 0 };
    row.files++; row.bytes += entry.bytes;
  }
  const sizes = { expired: bytes(expired), held: bytes(held), kept: bytes(kept), months, statisticsNotCovered: statisticsFolder ? statistics(statisticsFolder) : null };
  const body = { version: 2, dryRun: true, folder, hosts: HOSTS, keepDays, quietDays: QUIET_DAYS, asOf: new Date(now).toISOString(), holds, sizes, expired, held, kept, unrecognised, otherFiles };
  return { ...body, sha256: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}

export function options(args) {
  const given = {};
  for (const arg of args) {
    const found = /^--(folder|holds|keep-days|statistics|now)=(.+)$/.exec(arg);
    if (!found || found[1] in given) { throw new Error(`unknown or repeated option: ${arg}`); }
    given[found[1]] = found[2];
  }
  if (!given.folder) { throw new Error('--folder is missing'); }
  if (!given.holds) { throw new Error('--holds is missing'); }
  return { folder: given.folder, holds: readHolds(Buffer.from(given.holds, 'base64').toString('utf8')), statisticsFolder: given.statistics ?? null, keepDays: given['keep-days'] === undefined ? 7 : Number(given['keep-days']), now: given.now === undefined ? Date.now() : Date.parse(given.now) };
}

if (process.argv[1] === '-' || (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)) {
  try {
    const { folder, ...rest } = options(process.argv.slice(2));
    console.log(JSON.stringify(manifest(folder, rest), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
