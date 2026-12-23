/**
 * Reads a checking tool's command line and refuses what it does not know.
 *
 * A capture once ran for days because `--only=` is not a flag: it was ignored,
 * so the run measured everything instead of nine pages. A tool that ignores a
 * misspelt flag, or a page name that matches nothing, reports on something
 * other than what was asked and looks just as green.
 *
 * `capture.mjs` has its own stricter version of this, in `capture-args.mjs`.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Splits `--name=value`. Throws on a stray word, an unknown or repeated flag, or a missing value. */
export function parseArgs(argv, known) {
  const args = {};
  for (const argument of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/s.exec(argument);
    if (!match) {throw new Error(`unexpected argument "${argument}"; flags are written --name=value`);}
    const [, name, value] = match;
    if (!known.includes(name)) {throw new Error(`unknown flag --${name}; known flags: ${known.map((flag) => `--${flag}`).join(' ')}`);}
    if (Object.hasOwn(args, name)) {throw new Error(`--${name} was given more than once`);}
    if (!value) {throw new Error(`--${name} needs a value`);}
    args[name] = value;
  }
  return args;
}

/**
 * The flags of the tool at `moduleUrl`. Empty when the file was only imported,
 * because the command line then belongs to whichever tool imported it.
 */
export function readArgs(moduleUrl, known, argv = process.argv) {
  const started = Boolean(argv[1]) && resolve(argv[1]) === fileURLToPath(moduleUrl);
  return started ? parseArgs(argv.slice(2), known) : {};
}

/** The ids in a comma separated selection. Throws when any of them is not in `available`. */
export function selectIds(flag, value, available) {
  const ids = value.split(',');
  const missing = ids.filter((id) => !available.includes(id));
  if (missing.length) {throw new Error(`--${flag} matches nothing for: ${missing.map((id) => `"${id}"`).join(', ')}`);}
  return ids;
}
