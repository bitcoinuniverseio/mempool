import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { installFixtures } from './capture.mjs';
import { showcaseFixtures } from './showcase-fixtures.mjs';

// The Dogecoin and Zcash homes get collections, tokens and art in one answer.
// Whatever it brings, nothing under it may move: see late-collections.ci.test.mjs
// for what happened on the Bitcoin home.

assert.ok(!process.env.CDP_URL && !process.env.BROWSER_CDP_URL);
const base = new URL(process.env.UNIVERSE_GATEWAY_BASE);
assert.equal(base.hostname, '127.0.0.1');
const engine = process.env.UNIVERSE_BROWSER_ENGINE || 'chromium';
assert.ok(['chromium', 'firefox'].includes(engine));

/** The sample, filled up to what the live answers bring: 18, 12 and 24. */
function full(chain) {
  const sample = showcaseFixtures[`/api/v1/showcase/${chain}`];
  const fill = (list, count, id) => Array.from({ length: count }, (_, i) => ({ ...list[i % list.length], ...(id ? { [id]: `${list[i % list.length][id]}${i}` } : {}) }));
  return { ...sample, collections: fill(sample.collections, 18, 'slug'), tokens: fill(sample.tokens, 12), art: fill(sample.art, 24) };
}
const few = (chain) => ({ ...full(chain), tokens: full(chain).tokens.slice(0, 3) });
const ANSWERS = [
  ['it comes', (chain) => ({ json: full(chain) }), '#showcase-collections .cs-card-wrap'],
  ['it comes with few tokens', (chain) => ({ json: few(chain) }), '#showcase-tokens .all-tokens'],
  ['there is nothing', (chain) => ({ json: { ...full(chain), collections: [], tokens: [], art: [] } }), '#showcase-tokens .hub-state[role="status"]'],
  ['it fails', () => ({ status: 503, json: {} }), '#showcase-tokens [role="alert"]'],
];

/** The link in focus: under the collections, and under everything that comes late. */
const LINKS = ['#showcase-tokens .see-all', 'section[aria-labelledby="cs-protocols"] .see-all'];

test('nothing moves on the Dogecoin and Zcash homes when their answer lands', { timeout: 900_000 }, async () => {
  const browser = await ({ chromium, firefox })[engine].launch({ headless: true });
  const wrong = [];
  try {
    for (const chain of ['dogecoin', 'zcash']) for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) for (const [name, answer, sign] of ANSWERS) for (const link of LINKS) {
      const scope = `${chain} ${width}, ${name}, ${link.includes('protocols') ? 'protocols' : 'tokens'}`;
      let land;
      const landing = new Promise((done) => { land = done; });
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      try {
        await installFixtures(context, 'populated');
        await context.route(`**/api/v1/showcase/${chain}`, async (route) => { await landing; await route.fulfill(answer(chain)).catch((error) => { if (!route.request().frame().page().isClosed()) throw error; }); });
        // One second attempt, in its own tab, for a page that stalls on a busy
        // machine. It covers loading only: see late-collections.ci.test.mjs.
        let page;
        for (let attempt = 1; ; attempt += 1) {
          page = await context.newPage();
          // Firefox reports the empty first page late: see late-collections.ci.test.mjs.
          await page.waitForEvent('domcontentloaded', { timeout: 1000 }).catch(() => undefined);
          try {
            await page.goto(new URL(`/${chain}`, base).href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
            await page.locator(link).waitFor({ timeout: 60_000 });
            break;
          } catch (error) {
            if (error?.name !== 'TimeoutError' || attempt === 2) throw error;
            console.log(`stalled at ${scope}, second attempt`);
            await page.close().catch(() => undefined);
          }
        }
        await page.waitForTimeout(800);
        await page.locator(link).focus();
        const look = () => page.evaluate(async () => {
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const sections = [...document.querySelectorAll('.showcase-sections > section')];
          return { href: document.activeElement.getAttribute('href'), top: Math.round(document.activeElement.getBoundingClientRect().top), heights: sections.slice(0, 3).map((s) => Math.round(s.getBoundingClientRect().height)) };
        });
        const before = await look();
        land();
        await page.locator(sign).first().waitFor({ timeout: 30_000 });
        await page.waitForTimeout(400);
        const after = await look();
        console.log(`${engine} ${scope}: link at ${before.top} then ${after.top}, sections ${before.heights} then ${after.heights}`);
        assert.equal(after.href, before.href, `${scope}: the focus went to another link`);
        if (Math.abs(after.top - before.top) > 2) wrong.push(`${scope}: moved ${after.top - before.top}px`);
        if (before.heights.some((h, i) => Math.abs(h - after.heights[i]) > 1)) wrong.push(`${scope}: sections were ${before.heights} high, then ${after.heights}`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(wrong, []);
});
