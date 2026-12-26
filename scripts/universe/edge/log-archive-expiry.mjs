#!/usr/bin/env node
/**
 * Lists the monthly log archives of the Explorer that are past their time.
 *
 * It only lists. There is no option that removes anything: see
 * docs/operations/log-archive-expiry.md for the step that would, and for what
 * is left out on purpose.
 *
 *   node log-archive-expiry.mjs --folder=/home/ACCOUNT/logs [--keep-days=7] [--now=2027-01-09T00:00:00Z]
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

function reasonToKeep(archive, stat, owner, keepDays, now) {
  if (stat.isSymbolicLink() || !stat.isFile()) { return 'not an ordinary file'; }
  if (stat.nlink !== 1n) { return 'the same file has a second name'; }
  if (stat.uid !== owner) { return 'belongs to somebody other than the folder'; }
  if (now < archive.ends) { return 'its month is not over'; }
  if (now < archive.ends + keepDays * DAY) { return 'its month ended too recently'; }
  if (Number(stat.mtimeMs) > now - QUIET_DAYS * DAY) { return 'changed too recently'; }
  return null;
}

export function manifest(folder, { keepDays = 7, now = Date.now() } = {}) {
  if (!Number.isInteger(keepDays) || keepDays < 1 || keepDays > 365) { throw new Error('keep-days must be a whole number from 1 to 365'); }
  if (!Number.isFinite(now)) { throw new Error('now is not a date'); }
  if (!isAbsolute(folder) || realpathSync(folder) !== folder) { throw new Error('the folder must be given by its real, full path'); }
  const own = lstatSync(folder, { bigint: true });
  if (!own.isDirectory()) { throw new Error('not a folder'); }
  const expired = []; const kept = []; const unrecognised = []; let otherFiles = 0;
  for (const name of readdirSync(folder).sort()) {
    const archive = archiveOf(name);
    if (!archive) {
      if (HOSTS.some(host => name.includes(host))) { unrecognised.push(name); } else { otherFiles++; }
      continue;
    }
    const stat = lstatSync(join(folder, name), { bigint: true });
    const entry = { name, host: archive.host, month: archive.month, bytes: Number(stat.size), device: String(stat.dev), inode: String(stat.ino), modifiedNs: String(stat.mtimeNs) };
    const reason = reasonToKeep(archive, stat, own.uid, keepDays, now);
    if (reason) { kept.push({ ...entry, reason }); } else { expired.push(entry); }
  }
  const body = { version: 1, dryRun: true, folder, hosts: HOSTS, keepDays, quietDays: QUIET_DAYS, asOf: new Date(now).toISOString(), expired, expiredBytes: expired.reduce((sum, entry) => sum + entry.bytes, 0), kept, unrecognised, otherFiles };
  return { ...body, sha256: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}

export function options(args) {
  const given = {};
  for (const arg of args) {
    const found = /^--(folder|keep-days|now)=(.+)$/.exec(arg);
    if (!found || found[1] in given) { throw new Error(`unknown or repeated option: ${arg}`); }
    given[found[1]] = found[2];
  }
  if (!given.folder) { throw new Error('--folder is missing'); }
  return { folder: given.folder, keepDays: given['keep-days'] === undefined ? 7 : Number(given['keep-days']), now: given.now === undefined ? Date.now() : Date.parse(given.now) };
}

if (process.argv[1] === '-' || (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)) {
  try {
    const { folder, ...rest } = options(process.argv.slice(2));
    console.log(JSON.stringify(manifest(folder, rest), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
