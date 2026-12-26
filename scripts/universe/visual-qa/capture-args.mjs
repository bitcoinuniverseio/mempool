/**
 * Holds a capture run to exactly what its command line asked for.
 *
 * A run once asked for nine routes with `--only=`, a flag that does not exist.
 * It was ignored, every route in the list was captured instead, and the run
 * was still going a day and a half later. Ignoring what it does not understand
 * is the one thing a selection flag must never do, in either direction: an
 * unknown flag quietly measures everything, and a misspelt route quietly
 * measures nothing and reports no failures.
 */

const VALUE_FLAGS = ['base', 'out', 'browser', 'shard'];
const SWITCHES = ['reducedMotion', 'skipAxe', 'fullPage'];
const SELECTIONS = ['routes', 'viewports', 'themes', 'states'];

export const CAPTURE_FLAGS = [...VALUE_FLAGS, ...SELECTIONS, ...SWITCHES];

/**
 * Throws unless every argument is a known flag and every selected value names
 * something in `available`, which maps each selection flag to its valid ids.
 */
export function assertCaptureArgs(argv, available) {
  const seen = new Set();
  for (const argument of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/s.exec(argument);
    if (!match) {
      throw new Error(`unexpected argument "${argument}"; flags are written --name=value`);
    }
    const [, name, value] = match;
    if (!CAPTURE_FLAGS.includes(name)) {
      throw new Error(`unknown flag --${name}; known flags: ${CAPTURE_FLAGS.map((f) => `--${f}`).join(' ')}`);
    }
    if (seen.has(name)) throw new Error(`--${name} was given more than once`);
    seen.add(name);
    if (SWITCHES.includes(name)) continue;
    if (!value) throw new Error(`--${name} needs a value`);
    if (!SELECTIONS.includes(name)) continue;

    const unmatched = value.split(',').filter((id) => !available[name].includes(id));
    if (unmatched.length) {
      throw new Error(`--${name} matches nothing for: ${unmatched.map((id) => `"${id}"`).join(', ')}`);
    }
  }
}

/** A shard wider than the list it slices can still leave nothing to measure. */
export function assertNotEmpty(selection) {
  for (const [name, list] of Object.entries(selection)) {
    if (!list.length) throw new Error(`no ${name} left to capture; nothing would be measured`);
  }
}
