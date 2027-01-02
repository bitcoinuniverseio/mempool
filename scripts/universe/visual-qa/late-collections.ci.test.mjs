import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { installFixtures } from './capture.mjs';
import { focusWalk } from './mobile-check.mjs';
import { gotoRead } from './open-page.mjs';

// Run 51849105500 failed on this by chance: the home page's collections come
// from the marketplace, and that day they landed while a picture further down
// had focus. The row was drawn under its placeholder, Firefox scrolled up by the
// placeholder's height when that left, and the picture in focus rested behind
// the bottom bar. Here they land at exactly that moment, every time.
//
// Run 51890179039 failed on the tokens in the same way. They were refused while
// the picture had focus, their section got 326px shorter, and Firefox scrolled
// by the 472px that left without counting the message that came. So everything
// above the picture is now either settled before, or released here.

assert.ok(!process.env.CDP_URL && !process.env.BROWSER_CDP_URL);
const base = new URL(process.env.UNIVERSE_GATEWAY_BASE);
assert.equal(base.hostname, '127.0.0.1');
const engine = process.env.UNIVERSE_BROWSER_ENGINE || 'chromium';
assert.ok(['chromium', 'firefox'].includes(engine));

const PICTURE = '.showcase-sections a[href^="/inscription/"]';
const CARD = '.showcase-sections a[href^="/collection/"]';
// With their pictures: Firefox gets it right for cards that have none.
const collections = Array.from({ length: 15 }, (_, i) => ({
  slug: `sample-${i}`, name: `Sample collection ${i}`, totalItems: 10_000 - i,
  imageUrl: `/ordinals/content/${'ab'.repeat(31)}${10 + i}i0`,
}));
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mOoivmPFTEMLQkAryt1QU6G7vgAAAAASUVORK5CYII=', 'base64');

/** Long names take two lines on a phone, short ones take one. */
const tokens = ['SAMPLE•WITH•A•VERY•LONG•NAME', 'SAMPLE', 'ANOTHER•LONG•SAMPLE•NAME', 'A', 'B', 'ONE•MORE•SAMPLE•RUNE', 'C', 'D', 'NOT•SHOWN']
  .map((name, i) => ({ runeId: `840000:${i}`, name, symbol: 'S', floorSats: 100 + i, volumeSats: 5e9, holders: 100, changePercent: 2 }));

const full = (route) => route.fulfill({ json: { data: { collections } } });
const rows = (route) => route.fulfill({ json: { data: tokens } });
const some = (count) => (route) => route.fulfill({ json: { data: tokens.slice(0, count) } });
const few = some(3);
const none = some(0);
const noCollections = (route) => route.fulfill({ json: { data: { collections: [] } } });
const refused = (route) => route.fulfill({ status: 503, json: {} });

/** Opens home with sample collections and tokens. The answers decide when and how they come. */
async function openHome(browser, [width, height], answer, tokens = rows) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await installFixtures(context, 'populated');
  // The picture that holds the focus is in the gallery of new art. Explorer may
  // leave that out until the visitor asks for it, so this visitor has asked.
  await context.addInitScript(() => { try { localStorage.setItem('explorer-show-new-images', '1'); } catch { /* the empty page has no storage */ } });
  // Nothing here may depend on how quick or full the real marketplace is.
  await context.route(/\/hub(-site|-ext)?\//, (route) => route.fulfill({ status: 503, json: {} }));
  await context.route('**/hub/ordinals/content/**', (route) => route.fulfill({ contentType: 'image/png', body: picture }));
  await context.route('**/hub/satflow/collection-stats/floors**', (route) => route.fulfill({ json: { data: collections.map(({ slug }) => ({ slug, floor: 0.01, sevenDayChange: 2 })) } }));
  await context.route('**/hub/collection-cache/catalog/ordinals**', answer);
  await context.route('**/hub/runes/market**', tokens);
  // One second attempt, in its own tab, for a page that stalls on a busy
  // machine. It covers loading only: what is measured is measured once.
  const open = async () => {
    for (let attempt = 1; ; attempt += 1) {
      const page = await context.newPage();
      try {
        await gotoRead(page, base.href, 60_000);
        await page.locator(PICTURE).nth(2).waitFor({ timeout: 60_000 });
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
const COLLECTIONS = 'section[aria-labelledby="sc-collections"]';
const TOKENS = 'section[aria-labelledby="sc-tokens"]';
const ROW = `${TOKENS} app-token-row`;
const said = (section) => `${section} [role="alert"]`;

/** What lands under focus, and what shows that it is there. The rest is settled before. */
const LANDINGS = [
  { name: 'collections come', collections: full },
  { name: 'collections fail', collections: refused },
  { name: 'no collections come', collections: noCollections },
  { name: 'tokens come', tokens: rows },
  { name: 'tokens fail', tokens: refused },
  { name: 'both come', collections: full, tokens: rows },
  { name: 'both fail', collections: refused, tokens: refused },
  // Three where eight have room.
  { name: 'few tokens come', tokens: few },
  { name: 'no tokens come', tokens: none },
];
const signs = ({ collections: c, tokens: t }) => [
  ...(c ? [c === refused ? said(COLLECTIONS) : c === noCollections ? `${COLLECTIONS} .hub-state` : CARD] : []),
  ...(t ? [t === refused ? said(TOKENS) : t === none ? `${TOKENS} .hub-state` : ROW] : []),
];

/** Holds an answer back until `landing`. A refusal is asked for twice, and the second one counts. */
function held(answer, landing) {
  let asked = 0;
  return async (route) => {
    if (answer !== refused || ++asked > 1) await landing;
    await answer(route);
  };
}

test('what lands late does not move the link in focus', { timeout: 900_000 }, async () => {
  const browser = await ({ chromium, firefox })[engine].launch({ headless: true });
  const wrong = [];
  try {
    for (const size of [[320, 568], [360, 740], [390, 844]]) {
      for (const landings of LANDINGS) {
        const scope = `${size[0]}, ${landings.name}`;
        let land;
        const landing = new Promise((done) => { land = done; });
        const { context, open } = await openHome(browser, size,
          landings.collections ? held(landings.collections, landing) : full,
          landings.tokens ? held(landings.tokens, landing) : rows);
        try {
          await context.exposeBinding('landNow', () => land());
          // The check waits two frames between focus and measuring. Hold the first
          // of those until all of it is drawn, so it always lands in between.
          await context.addInitScript(([watch, wanted, sections]) => {
            const frame = window.requestAnimationFrame.bind(window);
            const look = () => ({
              link: document.activeElement.getAttribute('href'),
              top: Math.round(document.activeElement.getBoundingClientRect().top),
              scroll: Math.round(window.scrollY),
              heights: sections.map((q) => Math.round(document.querySelector(q).getBoundingClientRect().height)),
            });
            const drawnAll = () => wanted.every((q) => document.querySelector(q));
            let drawn = null;
            window.requestAnimationFrame = (callback) => drawn ? (drawn.then(() => frame(callback)), 0) : frame(callback);
            document.addEventListener('focusin', (event) => {
              if (window.lateLanding || event.target !== document.querySelectorAll(watch)[2]) return;
              const seen = window.lateLanding = { early: wanted.some((q) => document.querySelector(q)) };
              drawn = (async () => {
                await new Promise((done) => frame(() => frame(done)));
                seen.before = look();
                await window.landNow();
                const until = performance.now() + 15_000;
                while (!drawnAll() && performance.now() < until) await new Promise((done) => setTimeout(done, 20));
                seen.missing = !drawnAll();
                await new Promise((done) => setTimeout(done, 300));
                seen.after = look();
              })().finally(() => { drawn = null; });
            }, true);
          }, [PICTURE, signs(landings), [COLLECTIONS, TOKENS]]);
          const page = await open();
          for (const [mine, sign] of [[landings.collections, CARD], [landings.tokens, ROW]]) {
            if (!mine) await page.locator(sign).first().waitFor({ timeout: 60_000 });
          }
          const { hidden } = await focusWalk(page, 60);
          const seen = await page.evaluate(() => window.lateLanding);
          assert.ok(seen && !seen.early && seen.after, `${scope}: nothing landed under focus: ${JSON.stringify(seen)}`);
          const { before, after } = seen;
          console.log(`${engine} ${scope}: link at ${before.top} then ${after.top}, scrolled ${before.scroll} then ${after.scroll}, sections ${before.heights} then ${after.heights}, hidden: ${hidden.join('; ') || 'none'}`);
          assert.equal(after.link, before.link, `${scope}: the focus went to another link`);
          if (seen.missing) wrong.push(`${scope}: it never came to be seen`);
          for (const fault of hidden) wrong.push(`${scope}: ${fault}`);
          if (Math.abs(after.top - before.top) > 2) wrong.push(`${scope}: moved ${after.top - before.top}px`);
          // Chromium corrects its scroll and hides the fault. The heights do not.
          if (String(before.heights) !== String(after.heights)) wrong.push(`${scope}: sections were ${before.heights} high, then ${after.heights}`);
        } finally { await context.close(); }
      }
    }
  } finally { await browser.close(); }
  assert.deepEqual(wrong, []);
});

test('a section is as high as its placeholder, and no gap is left', { timeout: 1_500_000 }, async () => {
  const browser = await ({ chromium, firefox })[engine].launch({ headless: true });
  const box = (page, q) => page.evaluate((s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom, height: b.height }; }, q);
  const SIZES = [[320, 568], [390, 844], [700, 900], [1440, 900]];
  /** Draws an open page at another window size. What it shows is settled, so only its layout changes. */
  const turnTo = async (page, [width, height]) => {
    await page.setViewportSize({ width, height });
    assert.equal(await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(innerWidth))))), width);
  };
  /** From one to nine tokens: always the same height. What is left leads to all of them. */
  const checkTokens = async (page, size, count, tall) => {
    await page.locator(ROW).nth(Math.min(count, 8) - 1).waitFor({ timeout: 60_000 });
    const section = await box(page, TOKENS);
    assert.ok(Math.abs(section.height - tall) <= 1, `${size[0]}: ${count} tokens make it ${section.height}px instead of ${tall}px`);
    const all = page.locator(`${TOKENS} .all-tokens`);
    // Seven in two columns leave one free place beside the last, and no line.
    assert.equal(await all.isVisible(), count < (size[0] < 900 ? 8 : 7), `${size[0]}: ${count} tokens`);
    if (await all.isVisible()) {
      const { bottom, height } = await box(page, `${TOKENS} .all-tokens`);
      assert.ok(section.bottom - bottom <= 2 && height >= 44, `${size[0]}: a gap under ${count} tokens`);
    }
  };
  try {
    const tall = new Map();
    for (const size of SIZES) {
      let land;
      const landing = new Promise((done) => { land = done; });
      const { context, open } = await openHome(browser, size, held(full, landing), held(rows, landing));
      try {
        const page = await open();
        const wait = [await box(page, COLLECTIONS), await box(page, TOKENS)];
        land();
        await page.locator(CARD).first().waitFor({ timeout: 60_000 });
        await page.locator(ROW).nth(7).waitFor({ timeout: 60_000 });
        const come = [await box(page, COLLECTIONS), await box(page, TOKENS)];
        come.forEach((now, i) => assert.ok(Math.abs(now.height - wait[i].height) <= 1, `${size[0]}: ${wait[i].height}px became ${now.height}px`));
        tall.set(size, come[1].height);
        const last = await box(page, `${ROW}:last-child`);
        assert.ok(come[1].bottom - last.bottom <= 2, `${size[0]}: empty space under the tokens`);
        assert.ok(come[0].bottom - (await box(page, `${COLLECTIONS} .rail`)).bottom <= 2, `${size[0]}: empty space under the collections`);
      } finally { await context.close(); }

      // Three tokens lead to the page that has them all.
      const short = await openHome(browser, size, full, few);
      try {
        const page = await short.open();
        await checkTokens(page, size, 3, tall.get(size));
        await page.locator(`${TOKENS} .all-tokens`).click();
        await page.waitForURL('**/tokens', { waitUntil: 'commit' });
        await page.locator('app-token-row').nth(2).waitFor({ timeout: 60_000 });
      } finally { await short.context.close(); }
    }

    // The other answers are opened once and drawn at every size. Opening home
    // again for each size took most of this test's time.
    for (const count of [1, 7, 8, 9]) {
      const short = await openHome(browser, SIZES[0], full, some(count));
      try {
        const page = await short.open();
        for (const size of SIZES) {
          await turnTo(page, size);
          await checkTokens(page, size, count, tall.get(size));
        }
      } finally { await short.context.close(); }
    }

    // Refused: the message lies on the placeholder, which stays to be seen.
    const failed = await openHome(browser, SIZES[0], refused, refused);
    try {
      const page = await failed.open();
      for (const size of SIZES) {
        await turnTo(page, size);
        for (const section of [COLLECTIONS, TOKENS]) {
          await page.locator(said(section)).waitFor({ timeout: 60_000 });
          const message = await box(page, said(section));
          const place = await box(page, `${section} .pending.still`);
          assert.ok(message.top >= place.top && message.bottom <= place.bottom, `${size[0]}: the message leaves its place`);
          assert.ok((await box(page, section)).bottom - place.bottom <= 2, `${size[0]}: a gap under the placeholder`);
          assert.ok(await page.locator(`${section} .pending.still .skel`).first().isVisible(), `${size[0]}: nothing to be seen behind the message`);
          await page.locator(`${said(section)} button`).click({ trial: true });
        }
      }
    } finally { await failed.context.close(); }

    const { context, open } = await openHome(browser, [320, 568], noCollections);
    try {
      const page = await open();
      const message = page.locator(`${COLLECTIONS} .hub-state`);
      await message.waitFor({ timeout: 60_000 });
      assert.match(await message.innerText(), /No collections to show/);
    } finally { await context.close(); }
  } finally { await browser.close(); }
});
