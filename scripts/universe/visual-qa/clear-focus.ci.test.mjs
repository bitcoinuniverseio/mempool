import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { installFixtures, ROUTES } from './capture.mjs';

/**
 * What has the focus must never sit under the header or the bottom bar, not
 * even in part. Moved with the real Tab key, back with Shift and Tab, and once
 * more after a real scroll.
 *
 * UNIVERSE_WITHOUT_CLEAR_FOCUS=1 takes the app's own help away. The test has to
 * fail then in Firefox, or it proves nothing.
 */
const base = process.env.UNIVERSE_GATEWAY_BASE;
const engine = process.env.UNIVERSE_BROWSER_ENGINE ?? 'chromium';
const without = process.env.UNIVERSE_WITHOUT_CLEAR_FOCUS === '1';
const SIZES = [[320, 568], [360, 740], [390, 844], [430, 932], [844, 390], [768, 1024]];
const STEPS = 90;
const CASES = [
  ...['home', 'tx'].flatMap((id) => SIZES.map((size) => [id, size])),
  ...['address', 'blocks', 'collections', 'dogecoin'].map((id) => [id, [390, 844]]),
];

let browser;
test.before(async () => { browser = await { chromium, firefox, webkit }[engine].launch(); });
test.after(async () => { await browser?.close(); });

/** Where the focus is, against the two layers. Null for the header, the bar and dialogs themselves. */
const look = (page) => page.evaluate(async () => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))));
  const at = document.activeElement;
  if (!at || at === document.body) return null;
  for (let e = at; e && e !== document.body; e = e.parentElement) if (['fixed', 'sticky'].includes(getComputedStyle(e).position)) return null;
  const box = at.getBoundingClientRect(), header = document.querySelector('.site-header'), bar = document.querySelector('.primary-nav');
  const top = header && getComputedStyle(header).position !== 'static' ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
  const bottom = bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : innerHeight;
  if (!box.height) return null;
  const name = `${at.tagName.toLowerCase()} "${(at.getAttribute('aria-label') || at.textContent || at.getAttribute('href') || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  return { name, fits: box.height <= bottom - top, under: Math.round(Math.max(box.bottom - bottom, top - box.top)), shows: Math.min(box.bottom, bottom) - Math.max(box.top, top) };
});
const fault = (seen, how) => (seen && (seen.fits ? seen.under > 1 : seen.shows < 24) ? [`${how}: ${seen.name}, ${seen.under}px covered`] : []);

async function open(id, [width, height]) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await installFixtures(context, 'populated', id);
  if (without) {
    await context.addInitScript(() => {
      // Looked up on every call, so Angular's own version of it stays in use.
      document.addEventListener = function (type, ...rest) { return type === 'focusin' ? undefined : EventTarget.prototype.addEventListener.call(this, type, ...rest); };
    });
  }
  // One second attempt, in its own tab, for a page that stalls on a busy machine.
  // It covers loading only: what is measured is measured once.
  for (let attempt = 1; ; attempt += 1) {
    const page = await context.newPage();
    // Firefox reports the empty first page late: see late-collections.ci.test.mjs.
    await page.waitForEvent('domcontentloaded', { timeout: 1000 }).catch(() => undefined);
    try {
      await page.goto(new URL(ROUTES.find((route) => route.id === id).path, base).href, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.waitForTimeout(2600);
      return { context, page };
    } catch (error) {
      if (error?.name !== 'TimeoutError' || attempt === 2) { await context.close(); throw error; }
      console.log(`${id} stalled at ${width}x${height}, second attempt`);
      await page.close().catch(() => undefined);
    }
  }
}

for (const [id, size] of CASES) {
  test(`${id} at ${size.join('x')}: Tab never lands under the header or the bar`, { timeout: 150000 }, async () => {
    const { context, page } = await open(id, size);
    try {
      const faults = []; let seen = 0;
      for (let i = 0; i < STEPS; i++) { await page.keyboard.press('Tab'); const now = await look(page); if (now) seen++; faults.push(...fault(now, `Tab ${i + 1}`)); }
      for (let i = 0; i < 25; i++) { await page.keyboard.press('Shift+Tab'); faults.push(...fault(await look(page), `Shift and Tab ${i + 1}`)); }
      // Somebody scrolls on, then goes on with the keyboard.
      await page.mouse.move(size[0] / 2, size[1] / 2);
      for (let i = 0; i < 8; i++) {
        await page.mouse.wheel(0, 137); await page.waitForTimeout(120);
        await page.keyboard.press('Tab'); faults.push(...fault(await look(page), `after scrolling ${i + 1}`));
      }
      assert.ok(seen > 10, `only ${seen} controls were reached, so this measured nothing`);
      assert.deepEqual(faults, [], `${faults.length} covered`);
    } finally { await context.close(); }
  });
}

test('a tap or a click never moves the page', { timeout: 150000 }, async () => {
  const { context, page } = await open('home', [390, 844]);
  try {
    // A link that the bar covers in part, pressed on the part that shows.
    const spot = await page.evaluate(() => {
      // The press and its focus are real, only the link is not followed.
      window.addEventListener('click', (event) => { event.preventDefault(); event.stopImmediatePropagation(); }, true);
      const bar = document.querySelector('.primary-nav').getBoundingClientRect();
      const link = Array.from(document.querySelectorAll('main a[href], app-start a[href], app-dashboard a[href]')).find((a) => { const r = a.getBoundingClientRect(); return r.height > 40 && r.width > 60 && r.top + scrollY > innerHeight; });
      scrollBy({ top: link.getBoundingClientRect().top - (bar.top - 20), behavior: 'instant' });
      const r = link.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 10 };
    });
    await page.waitForTimeout(300); const before = await page.evaluate(() => scrollY);
    await page.mouse.click(spot.x, spot.y); await page.waitForTimeout(400);
    assert.ok(before > 100, `scrolled only ${before}px, so the link was never at the bar`);
    assert.equal(await page.evaluate(() => scrollY), before);
    assert.equal(await page.evaluate(() => location.pathname), '/', 'the link was followed');
  } finally { await context.close(); }
});

test('Back returns to where the reader was', { timeout: 150000 }, async () => {
  const { context, page } = await open('blocks', [390, 844]);
  try {
    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    await look(page); const before = await page.evaluate(() => scrollY); assert.ok(before > 200, `scrolled only ${before}px`);
    await page.keyboard.press('Enter'); await page.waitForTimeout(2500); await page.goBack(); await page.waitForTimeout(3000);
    const after = await page.evaluate(() => scrollY); assert.ok(Math.abs(after - before) < 160, `was at ${before}, came back at ${after}`);
  } finally { await context.close(); }
});
