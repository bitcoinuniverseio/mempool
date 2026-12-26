#!/usr/bin/env node
/**
 * Plans switching the web statistics off for the two Explorer hosts, and back.
 *
 * It only prints a plan. It reads the answer of
 *   uapi --user=ACCOUNT --output=json StatsManager get_configuration
 * from standard input. See docs/operations/statistics-opt-out.md.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const HOSTS = ['dev.explorer.bitcoinuniverse.io', 'explorer.bitcoinuniverse.io'];
const PROGRAMS = ['analog', 'awstats', 'webalizer'];

export function plan(answer, { choiceFileExists }) {
  const result = answer?.result; const sites = result?.data;
  if (result?.status !== 1 || !Array.isArray(sites) || typeof result.metadata?.locked !== 'number') { throw new Error('this is not an answer of get_configuration'); }
  if (typeof choiceFileExists !== 'boolean') { throw new Error('say whether the choice file exists'); }
  const state = new Map();
  for (const site of sites) {
    const programs = Object.fromEntries((site.analyzers ?? []).map(entry => [entry.name, entry.enabled]));
    if (state.has(site.domain) || PROGRAMS.some(name => programs[name] !== 0 && programs[name] !== 1)) { throw new Error(`unexpected entry for ${site.domain}`); }
    state.set(site.domain, programs);
  }
  for (const host of HOSTS) { if (!state.has(host)) { throw new Error(`${host} is not a site of this account`); } }
  const defaults = Object.fromEntries((result.metadata.analyzers ?? []).map(entry => [entry.name, entry.enabled_by_default]));
  const blockers = [];
  if (result.metadata.locked) { blockers.push('The account may not choose for itself. An administrator has to add it to VALIDUSERS in /etc/stats.conf first.'); }
  if (choiceFileExists) { blockers.push('A choice file exists. Saving sets every site that is not named back to the default, so its choices must be named too.'); }
  // Saving writes every site. This is what each has to read afterwards.
  const after = [...state].map(([domain, programs]) => ({ domain, programs: HOSTS.includes(domain) ? Object.fromEntries(PROGRAMS.map(name => [name, 0])) : programs }));
  for (const { domain, programs } of after) {
    if (!HOSTS.includes(domain) && PROGRAMS.some(name => programs[name] !== defaults[name])) { blockers.push(`${domain} differs from the default and would be changed.`); }
  }
  const request = value => HOSTS.map(domain => ({ domain, analyzers: PROGRAMS.map(name => ({ name, enabled: value(domain, name) })) }));
  return { onlyAPlan: true, ready: blockers.length === 0, blockers, changes: request(() => 0), undo: request((domain, name) => state.get(domain)[name]), sites: sites.length, sitesUnchanged: sites.length - HOSTS.length, after };
}

if (process.argv[1] === '-' || (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)) {
  try {
    const [option, ...rest] = process.argv.slice(2);
    if (rest.length || !['--choice-file=yes', '--choice-file=no'].includes(option)) { throw new Error('give --choice-file=yes or --choice-file=no'); }
    console.log(JSON.stringify(plan(JSON.parse(readFileSync(0, 'utf8')), { choiceFileExists: option.endsWith('yes') }), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
