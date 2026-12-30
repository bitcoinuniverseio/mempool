#!/usr/bin/env node
/**
 * Does every component in a build carry its own inline styles?
 *
 * The builder numbers inline styles in order and looks them up in its saved
 * cache by file and number. When a component was added, the numbers shifted and
 * 34 of 256 components of one local build got their neighbour's styles. Every
 * other check stayed green: no overflow, no contrast finding, no error. It only
 * showed in the pictures. The cache is off now; this keeps the result honest.
 *
 * node scripts/universe/check-component-styles.mjs [frontend/src/app] [frontend/dist]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const STRING = String.raw`"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|` + '`(?:[^`\\\\]|\\\\.)*`';
const STYLES = new RegExp(String.raw`styles:\[((?:${STRING}|[\w$]+|,)*)\]`);
/** How far back a shared style text may stand from the component that uses it. */
const NEARBY = 60_000;
const plain = (css) => css.replace(/\[_ng(?:content|host)-%COMP%\]|\s+/g, '');

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) { yield* walk(path); } else { yield path; }
  }
}

/** The class names and ids in a component's inline styles: what tells one component's styles from another's. */
export function sourceComponents(code) {
  const starts = [...code.matchAll(/@Component\(\{/g)];
  return starts.flatMap((start, i) => {
    const part = code.slice(start.index, starts[i + 1]?.index ?? code.length);
    const selector = part.match(/selector:\s*'([\w-]+)'/)?.[1];
    const css = part.match(/styles:\s*\[?[^`]{0,60}`([^`]*)`/)?.[1];
    const names = css ? [...new Set([...css.matchAll(/[.#][a-z][\w-]*(?=[\s,.:#[>+~{)])/gi)].map(([name]) => name))] : [];
    return selector && names.length ? [{ selector, names }] : [];
  });
}

/** Every component in one built file, with the style text it was given. */
export function builtComponents(code) {
  const starts = [...code.matchAll(/selectors:\[\["([\w-]+)"/g)];
  return starts.map((start, i) => {
    const given = code.slice(start.index, starts[i + 1]?.index ?? code.length).match(STYLES)?.[1] ?? '';
    const before = code.slice(Math.max(0, start.index - NEARBY), start.index);
    const shared = (given.replace(new RegExp(STRING, 'g'), '').match(/[A-Za-z_$][\w$]*/g) ?? []).map((id) =>
      [...before.matchAll(new RegExp(`(?:const |let |var |,)${id.replace(/\$/g, '\\$')}=(${STRING})`, 'g'))].at(-1)?.[1] ?? '');
    return { selector: start[1], css: plain(given + shared.join('')) };
  });
}

/** Components whose built styles hold less than half of their own names. */
export function strangers(sources, built) {
  const given = Map.groupBy(built, ({ selector }) => selector);
  const compared = sources.filter(({ selector }) => given.has(selector));
  const wrong = compared.filter(({ selector, names }) =>
    !given.get(selector).some(({ css }) => names.filter((name) => css.includes(name)).length * 2 >= names.length));
  return { compared: compared.length, wrong };
}

function main([app = 'frontend/src/app', dist = 'frontend/dist']) {
  const sources = [...walk(app)].filter((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts'))
    .flatMap((path) => sourceComponents(readFileSync(path, 'utf8')).map((one) => ({ ...one, path: relative(app, path) })));
  // Each language is its own folder, and a good one must not hide a bad one.
  const folders = Map.groupBy([...walk(dist)].filter((path) => path.endsWith('.js') && !path.includes('/resources/')), (path) => join(path, '..'));
  let checked = 0, bad = 0;
  for (const [folder, files] of folders) {
    const { compared, wrong } = strangers(sources, files.flatMap((path) => builtComponents(readFileSync(path, 'utf8'))));
    checked += compared; bad += wrong.length;
    for (const { selector, path } of wrong) { console.error(`${relative(dist, folder) || '.'}: ${selector} carries other styles (${path})`); }
  }
  // Finding nothing to compare means this reader no longer understands the build, not that the build is fine.
  if (!checked) { console.error('Component style gate failed: no component with inline styles was found in the build.'); return 1; }
  console.log(`Component style gate ${bad ? 'failed' : 'passed'}: ${checked} compared, ${bad} carry other styles.`);
  return bad ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { process.exit(main(process.argv.slice(2))); }
