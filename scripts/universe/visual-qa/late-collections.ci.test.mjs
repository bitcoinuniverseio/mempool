import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { installFixtures } from './capture.mjs';
import { showcaseFixtures } from './showcase-fixtures.mjs';
import { focusWalk } from './mobile-check.mjs';

// Run 51849105500 failed on this by chance: the home page's collections come
// from the marketplace, and that day they landed while a picture further down
// had focus. The row was drawn under its placeholder, Firefox scrolled up by the
// placeholder's height when that left, and the picture in focus rested behind
// the bottom bar. Here they land at exactly that moment, every time.

assert.ok(!process.env.CDP_URL && !process.env.BROWSER_CDP_URL);
const base = new URL(process.env.UNIVERSE_GATEWAY_BASE);
assert.equal(base.hostname, '127.0.0.1');
const engine = process.env.UNIVERSE_BROWSER_ENGINE || 'chromium';
assert.ok(['chromium', 'firefox'].includes(engine));

const PICTURE = '.showcase-sections a[href^="/inscription/"]';
const CARD = '.showcase-sections a[href^="/collection/"]';
/** The Dogecoin and Zcash homes draw the same row. What has focus there is the link right under it. */
const HOMES = [
  { path: '/', watch: PICTURE, nth: 2, card: CARD, sizes: [[320, 568], [360, 740], [390, 844]] },
  ...['dogecoin', 'zcash'].map((chain) => ({ path: `/${chain}`, chain, watch: '#showcase-tokens .see-all', nth: 0, card: '#showcase-collections .cs-card-wrap .c-card', sizes: [[320, 568], [390, 844]] })),
];
// With their pictures: Firefox gets it right for cards that have none.
const collections = Array.from({ length: 15 }, (_, i) => ({
  slug: `sample-${i}`, name: `Sample collection ${i}`, totalItems: 10_000 - i,
  imageUrl: `/ordinals/content/${'ab'.repeat(31)}${10 + i}i0`,
}));
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mOoivmPFTEMLQkAryt1QU6G7vgAAAAASUVORK5CYII=', 'base64');

/** Opens home with sample collections. `answer` decides when and how they come. */
async function openHome(browser, [width, height], answer, { path, watch, nth, chain } = HOMES[0]) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await installFixtures(context, 'populated');
  // Nothing here may depend on how quick or full the real marketplace is.
  await context.route(/\/hub(-site|-ext)?\//, (route) => route.fulfill({ status: 503, json: {} }));
  await context.route('**/hub/ordinals/content/**', (route) => route.fulfill({ contentType: 'image/png', body: picture }));
  await context.route('**/hub/satflow/collection-stats/floors**', (route) => route.fulfill({ json: { data: collections.map(({ slug }) => ({ slug, floor: 0.01, sevenDayChange: 2 })) } }));
  await context.route(chain ? `**/api/v1/showcase/${chain}` : '**/hub/collection-cache/catalog/ordinals**', answer);
  // One second attempt, in its own tab, for a page that stalls on a busy
  // machine. It covers loading only: what is measured is measured once.
  const open = async () => {
    for (let attempt = 1; ; attempt += 1) {
      const page = await context.newPage();
      try {
        await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await page.locator(watch).nth(nth).waitFor({ timeout: 60_000 });
        return page;
      } catch (error) {
        if (error?.name !== 'TimeoutError' || attempt === 2) throw error;
        console.log(`stalled at ${width}x${height}, second attempt`);
        await page.close().catch(() => undefined);
      }
    }
  };
  return { context, open };
}
const full = (route) => route.fulfill({ json: { data: { collections } } });

test('collections that land late do not move the link in focus', { timeout: 600_000 }, async () => {
  const browser = await ({ chromium, firefox })[engine].launch({ headless: true });
  const wrong = [];
  try {
    for (const [home, size] of HOMES.flatMap((h) => h.sizes.map((s) => [h, s]))) {
      let land;
      const landing = new Promise((done) => { land = done; });
      const { context, open } = await openHome(browser, size, async (route) => { await landing; await (home.chain ? route.fulfill({ json: showcaseFixtures[`/api/v1/showcase/${home.chain}`] }) : full(route)); }, home);
      try {
        await context.exposeBinding('landCollections', () => land());
        // The check waits two frames between focus and measuring. Hold the first
        // of those until the row is drawn, so it always lands in between.
        await context.addInitScript(([watch, nth, card]) => {
          const frame = window.requestAnimationFrame.bind(window);
          const top = () => Math.round(document.activeElement.getBoundingClientRect().top);
          let drawn = null;
          window.requestAnimationFrame = (callback) => drawn ? (drawn.then(() => frame(callback)), 0) : frame(callback);
          document.addEventListener('focusin', (event) => {
            if (window.lateLanding || event.target !== document.querySelectorAll(watch)[nth]) return;
            const seen = window.lateLanding = { early: Boolean(document.querySelector(card)) };
            drawn = (async () => {
              await new Promise((done) => frame(() => frame(done)));
              seen.before = top();
              await window.landCollections();
              while (!document.querySelector(card)) await new Promise((done) => setTimeout(done, 20));
              await new Promise((done) => setTimeout(done, 300));
              seen.after = top();
            })().finally(() => { drawn = null; });
          }, true);
        }, [home.watch, home.nth, home.card]);
        const page = await open();
        const { hidden } = await focusWalk(page, 60);
        const seen = await page.evaluate(() => window.lateLanding);
        assert.ok(seen && !seen.early && Number.isFinite(seen.after), `${home.path} ${size}: the collections did not land under focus: ${JSON.stringify(seen)}`);
        console.log(`${engine} ${home.path} ${size.join('x')}: link in focus at ${seen.before}px, after landing at ${seen.after}px, hidden: ${hidden.join('; ') || 'none'}`);
        for (const fault of hidden) wrong.push(`${home.path} ${size[0]}: ${fault}`);
        if (Math.abs(seen.after - seen.before) > 2) wrong.push(`${home.path} ${size[0]}: moved ${seen.after - seen.before}px`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
  assert.deepEqual(wrong, []);
});

test('no empty space is left whether collections come, come empty or fail', { timeout: 600_000 }, async () => {
  const browser = await ({ chromium, firefox })[engine].launch({ headless: true });
  const spare = (page, last) => page.evaluate((q) => {
    const box = document.querySelector(q).closest('section');
    return Math.round(box.getBoundingClientRect().bottom - document.querySelector(q).getBoundingClientRect().bottom);
  }, last);
  try {
    for (const size of [[320, 568], [390, 844], [700, 900], [1440, 900]]) {
      const { context, open } = await openHome(browser, size, full);
      try {
        const page = await open();
        await page.locator(CARD).first().waitFor({ timeout: 60_000 });
        assert.ok(await spare(page, '.showcase-sections .rail') <= 2, `${size[0]}: empty space under the row`);
      } finally { await context.close(); }
    }
    const none = await openHome(browser, [320, 568], (route) => route.fulfill({ json: { data: { collections: [] } } }));
    try {
      const page = await none.open();
      const row = page.locator('.showcase-sections .rail:not(.pending)');
      await row.waitFor({ state: 'attached', timeout: 60_000 });
      assert.ok((await row.boundingBox()).height <= 20 && await spare(page, '.showcase-sections .rail') <= 2, 'an empty list keeps space');
    } finally { await none.context.close(); }
    const { context, open } = await openHome(browser, [320, 568], (route) => route.fulfill({ status: 503, json: {} }));
    try {
      const page = await open();
      const said = 'section[aria-labelledby="sc-collections"] [role="alert"]';
      await page.locator(said).waitFor({ timeout: 60_000 });
      assert.ok(await spare(page, said) <= 2, 'a hole under the message');
    } finally { await context.close(); }
  } finally { await browser.close(); }
});
