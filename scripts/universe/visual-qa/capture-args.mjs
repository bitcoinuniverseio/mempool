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
import { parseArgs, selectIds } from './qa-args.mjs';

const VALUE_FLAGS = ['base', 'out', 'browser', 'shard'];
const SWITCHES = ['reducedMotion', 'skipAxe', 'fullPage'];
const SELECTIONS = ['routes', 'viewports', 'themes', 'states'];

export const CAPTURE_FLAGS = [...VALUE_FLAGS, ...SELECTIONS, ...SWITCHES];

/**
 * Throws unless every argument is a known flag and every selected value names
 * something in `available`, which maps each selection flag to its valid ids.
 */
export function assertCaptureArgs(argv, available) {
  const args = parseArgs(argv, [...VALUE_FLAGS, ...SELECTIONS], SWITCHES);
  for (const name of SELECTIONS) {
    if (name in args) selectIds(name, args[name], available[name]);
  }
}

/** A shard wider than the list it slices can still leave nothing to measure. */
export function assertNotEmpty(selection) {
  for (const [name, list] of Object.entries(selection)) {
    if (!list.length) throw new Error(`no ${name} left to capture; nothing would be measured`);
  }
}
