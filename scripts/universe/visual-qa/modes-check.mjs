#!/usr/bin/env node
/**
 * Two modes the route matrix does not cover: forced colours, and 200% zoom.
 *
 * Forced colours is what a reader using a high contrast operating system theme
 * actually sees. The browser replaces the palette wholesale, so the question is
 * not whether the brand survives, because it does not and should not. It is
 * whether the interface is still usable once the palette is gone: are controls
 * still bounded, is text still present, does anything end up painted on itself.
 *
 * 200% zoom is WCAG 1.4.4 and 1.4.10. At a 1280 viewport that leaves 640 CSS
 * pixels, and nothing may scroll horizontally at that width.
 *
 * That second one is emulated with a 640 viewport at device scale factor 2,
 * which is what a browser actually does when a reader zooms to 200%: the CSS
 * viewport halves and the responsive rules answer to the smaller width.
 *
 * It is not emulated by setting `zoom: 2` on the root element, which is the
 * obvious approach and is wrong. `zoom` scales the layout box without changing
 * what media queries see, so the desktop breakpoints stay active and the
 * desktop layout gets rendered into half the width. Measured on a page with a
 * single `min-width: 992px` rule holding a 900px element: under `zoom: 2` the
 * media query still matched, the element was still displayed, and the document
 * overflowed by 260 pixels; at a real 640 viewport the query did not match, the
 * element was hidden as designed, and overflow was zero. Every failure that
 * method reports is a layout no reader can reach.
 *
 * Both run against the same REST fixtures as the matrix, so a page under review
 * has real content rather than an empty shell. The socket is not mocked here,
 * so the chain strip renders its placeholder blocks and the header reports
 * itself offline. That is deliberate: the questions this file asks are about
 * reflow and about surviving a replaced palette, and both are answered by the
 * page structure rather than by live chain data. The route matrix in
 * capture.mjs is what reviews the data surfaces.
 *
 * Usage:
 *   node scripts/universe/visual-qa/modes-check.mjs [--base=URL] [--out=DIR]
 */
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import playwright from 'playwright';

import { CHROMIUM_ARGS } from './chromium-args.mjs';
import { addressFixtures, detailFixtures, fixtures, sampleIds } from './fixtures.mjs';
import { chainFixtures } from './chain-fixtures.mjs';
import { readArgs } from './qa-args.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = readArgs(import.meta.url, ['base', 'out']);

const BASE = args.base || 'http://127.0.0.1:8171';
const OUT = resolve(args.out || join(HERE, 'artifacts-modes'));

const ROUTES = [
  ['home', '/'],
  ['tx', `/tx/${sampleIds.TXID_A}`],
  ['blocks', '/blocks'],
  ['protocols', '/protocols'],
  ['graphs', '/graphs/mempool'],

  // The two chain overviews. They were absent, so the pages this suite most
  // recently redesigned were the ones nothing measured under a replaced
  // palette or at 200 percent, and both carry a status rail, a coverage block
  // and a disclosure that a halved viewport has to reflow rather than clip.
  ['dogecoin', '/dogecoin'],
  ['zcash', '/zcash'],
];

/** Answer every API call from the same table the matrix uses. */
async function installFixtures(context) {
  const table = { ...fixtures, ...detailFixtures, ...addressFixtures, ...chainFixtures };
  await context.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = table[path] ?? Object.entries(table).find(([k]) => path.startsWith(k))?.[1];
    if (body === undefined) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

mkdirSync(OUT, { recursive: true });

const browser = await playwright.chromium.launch({
  args: CHROMIUM_ARGS,
});

/** Less text than this is an empty page, not a small one. */
const ENOUGH_TEXT = 200;

/**
 * Read the page, tolerating one navigation.
 *
 * This is a single page application: the router can redirect after the network
 * has gone quiet, which destroys the execution context underneath an evaluate
 * that is already in flight. It is a race, so it passed locally and failed on
 * the runner. One retry after the document settles is enough, and a second
 * failure is a real one worth reporting.
 */
async function readStable(page, fn) {
  try {
    return await page.evaluate(fn);
  } catch (error) {
    if (!/Execution context was destroyed|Target closed/.test(String(error))) throw error;
    await page.waitForLoadState('domcontentloaded').catch(() => {});
    await page.waitForTimeout(800);
    return page.evaluate(fn);
  }
}

async function sweep(label, contextOptions) {
  const findings = [];
  const context = await browser.newContext({ ...contextOptions, serviceWorkers: 'block' });
  await installFixtures(context);
  for (const [id, path] of ROUTES) {
    const page = await context.newPage();
    await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => {});
    // Let the router finish and the page fill in before anything is measured. On
    // a loaded machine two pages were read a second too early and looked empty.
    // A page that is still empty after this wait fails below, as before.
    await page.waitForSelector('app-root', { timeout: 20000 }).catch(() => {});
    // Asked from out here: waitForFunction polls with eval, which the site's own
    // content policy refuses, so it never waited at all.
    const patience = Date.now() + 30000;
    while (Date.now() < patience && await page.evaluate(() => (document.body.innerText || '').trim().length).catch(() => 0) < ENOUGH_TEXT) {
      await page.waitForTimeout(250);
    }
    await page.waitForTimeout(1500);

    const report = await readStable(page, () => {
      const doc = document.documentElement;
      // A page whose own content scrolls sideways has failed reflow. A rounding
      // pixel is not a failure, so the tolerance is one.
      const overflow = doc.scrollWidth - doc.clientWidth;
      let painted = 0;
      for (const el of document.querySelectorAll('a, button, h1, h2, h3, td, th, p, label')) {
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) continue;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.opacity === '0') continue;
        if ((el.textContent || '').trim() && style.color === style.backgroundColor) painted++;
      }
      return { overflow, painted, chars: (document.body.innerText || '').trim().length };
    });


    findings.push({ label, id, ...report });
    // The home page took 24 of the default 30 seconds to draw at load 130.
    await page.screenshot({ path: join(OUT, `${id}__${label}.png`), timeout: 120_000 });
    await page.close();
  }
  await context.close();
  return findings;
}

// Side by side: each page mostly waits until nothing is being loaded.
const findings = (await Promise.all([
  sweep('forced-colors', {
    viewport: { width: 1280, height: 900 },
    forcedColors: 'active',
    colorScheme: 'light',
  }),
  // Half of 1280 by 900, at twice the pixel density. This is 200% zoom.
  sweep('zoom-200', {
    viewport: { width: 640, height: 450 },
    deviceScaleFactor: 2,
  }),
])).flat();

await browser.close();

console.log(`\n=== ${findings.length} checks -> ${OUT}\n`);
console.log('mode           route       overflow  text-on-itself  body chars');
const failures = [];
for (const f of findings) {
  const problems = [];
  if (f.overflow > 1) problems.push('OVERFLOW');
  if (f.painted > 0) problems.push('TEXT ON ITSELF');
  if (f.chars < ENOUGH_TEXT) problems.push('NO CONTENT');
  if (problems.length) failures.push({ ...f, problems });
  console.log(
    `${f.label.padEnd(14)} ${f.id.padEnd(11)} ${String(f.overflow).padStart(8)} ` +
    `${String(f.painted).padStart(15)} ${String(f.chars).padStart(11)}` +
    (problems.length ? '   ' + problems.join(', ') : ''),
  );
}

if (failures.length) {
  console.error(`\n${failures.length} route(s) fail in a mode the product claims to support.`);
  process.exit(1);
}
console.log('\nForced colours and 200% zoom both hold on every route checked.');
