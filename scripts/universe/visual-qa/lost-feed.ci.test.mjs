import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { installFixtures, ROUTES } from './capture.mjs';

/**
 * When the live feed is lost the header says so, and the word changes every few
 * seconds while the app tries again. Nothing else may move because of it: the
 * page used to go down and up by a line on a phone each time, and the buttons
 * beside the word slid along on every screen.
 */
const base = process.env.UNIVERSE_GATEWAY_BASE;
const engine = process.env.UNIVERSE_BROWSER_ENGINE ?? 'chromium';
const SIZES = [[320, 568], [390, 844], [844, 390], [1440, 900]];

let browser;
test.before(async () => { browser = await { chromium, firefox, webkit }[engine].launch(); });
test.after(async () => { await browser?.close(); });

const look = (page) => page.evaluate(() => {
  const box = (selector) => document.querySelector(selector).getBoundingClientRect();
  const places = Object.fromEntries(['.page-shell', '.site-search', '.site-brand', '.header-utilities'].map((selector) => {
    const { left, top, width } = box(selector);
    return [selector, [left, top, width].map(Math.round).join(' ')];
  }));
  const word = box('.connection-status');
  return { places, shows: word.width > 30 && word.height > 10 && word.left >= 0 && word.right <= innerWidth && word.top >= 0 && word.bottom <= innerHeight };
});

for (const [width, height] of SIZES) {
  test(`a lost feed moves nothing at ${width}x${height}`, { timeout: 120_000 }, async () => {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
    try {
      await installFixtures(context, 'populated', 'tx');
      const feeds = [];
      // Open and silent, until this test closes it or answers.
      await context.routeWebSocket('**/api/v1/ws', (feed) => { feeds.push(feed); feed.onMessage(() => {}); });
      const page = await context.newPage();
      // Firefox reports the empty first page late: see late-collections.ci.test.mjs.
      await page.waitForEvent('domcontentloaded', { timeout: 1000 }).catch(() => undefined);
      await page.goto(new URL(ROUTES.find((route) => route.id === 'tx').path, base).href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      // Asked from here: the page's own security rules refuse waitForFunction.
      const says = async (word) => {
        const end = Date.now() + 30_000; let now;
        while ((now = await page.evaluate(() => document.querySelector('.connection-status')?.textContent.trim())) !== word) {
          assert.ok(Date.now() < end, `the header says ${JSON.stringify(now)}, not ${JSON.stringify(word)}`);
          await page.waitForTimeout(50);
        }
      };
      await page.locator('.page-shell').waitFor();
      await says('');
      while (!feeds.length) await page.waitForTimeout(50);
      const { places } = await look(page);

      await feeds[0].close({ code: 3000 });
      await says('Offline');
      assert.deepEqual(await look(page), { places, shows: true }, 'Offline');
      await says('Reconnecting');
      assert.deepEqual(await look(page), { places, shows: true }, 'Reconnecting');

      while (feeds.length < 2) await page.waitForTimeout(50);
      feeds[1].send('{}');
      await says('');
      assert.deepEqual(await look(page), { places, shows: false }, 'back again');
    } finally { await context.close(); }
  });
}
