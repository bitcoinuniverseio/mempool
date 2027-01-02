import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, beforeEach, test } from 'node:test';
import { chromium } from 'playwright';
import { STILL_LIMIT_MS, waitUntilStill, watchNextPage, watchRequests } from './page-still.mjs';

// The route check reads a page as soon as it stands still. Reading it earlier
// than that would pass a page that had not shown its fault yet.
let browser;
let server;
let page;
let held;
before(async () => {
  browser = await chromium.launch();
  server = createServer((request, response) => {
    if (request.url === '/slow') setTimeout(() => response.end('late'), 1_200);
    else if (request.url === '/never') held = response;
    else response.end('<!doctype html><main></main>');
  }).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
});
beforeEach(async () => {
  await page?.close();
  page = await browser.newPage();
});
after(async () => {
  held?.end();
  await browser?.close();
  server?.close();
});

// More time than the check allows, so a busy machine cannot decide a test about order.
const PLENTY_MS = 15_000;
/** Opens the page, runs the script in it, and tells how long it was waited for and what it showed then. */
const read = async (script, limit = PLENTY_MS) => {
  const requests = watchRequests(page);
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(script);
  const started = Date.now();
  await waitUntilStill(page, requests, limit);
  return { waited: Date.now() - started, text: await page.evaluate(() => document.querySelector('main').innerText.trim()) };
};

test('a finished page is not waited for to the end', async () => {
  const { waited, text } = await read(() => { document.querySelector('main').textContent = 'done'; });
  assert.equal(text, 'done');
  assert.ok(waited >= 450 && waited < PLENTY_MS, `${waited} ms`);
});
test('a page that waits for an answer is read after it came', async () => {
  const { text } = await read(() => {
    const main = document.querySelector('main');
    main.textContent = 'heading';
    fetch('/slow').then((answer) => answer.text()).then((answer) => { main.textContent = answer; });
  });
  assert.equal(text, 'late');
});
test('a page that keeps adding to itself is read when it stops', async () => {
  const { text } = await read(() => {
    const main = document.querySelector('main');
    let step = 0;
    const timer = setInterval(() => { main.textContent = `step ${++step}`; if (step === 5) clearInterval(timer); }, 250);
  });
  assert.equal(text, 'step 5');
});
for (const [what, script] of [
  ['an empty page', () => undefined],
  ['a placeholder', () => { document.querySelector('main').innerHTML = 'Blocks<span class="skeleton-loader"></span>'; }],
  ['a request that is never answered', () => { document.querySelector('main').textContent = 'heading'; fetch('/never').catch(() => undefined); }],
]) {
  test(`${what} gets all the time it had before`, async () => {
    const { waited } = await read(script, STILL_LIMIT_MS);
    assert.ok(waited >= STILL_LIMIT_MS - 50, `${waited} ms`);
  });
}
test('a short page is read after it opened its guide, a long one does not wait for that', async () => {
  const script = (height) => `{
    const main = document.querySelector('main');
    main.innerHTML = '<section style="height:${height}px">heading</section><app-universe-feature-guide><details><summary>How it works</summary>steps</details></app-universe-feature-guide>';
    ${height < 420 ? "setTimeout(() => { main.querySelector('details').open = true; }, 1200);" : ''}
  }`;
  const short = await read(script(200));
  assert.match(short.text, /steps/);
  const long = await read(script(800));
  assert.doesNotMatch(long.text, /steps/);
  assert.ok(long.waited < PLENTY_MS, `${long.waited} ms`);
});
test('a page that moves on to another address is read there', async () => {
  const { text } = await read(() => {
    document.querySelector('main').textContent = 'moving';
    setTimeout(() => location.assign('/next'), 200);
  }, STILL_LIMIT_MS);
  assert.equal(text, '');
});
test('a tab that opens one page after the other is followed once, and each page is waited for', async () => {
  const address = `http://127.0.0.1:${server.address().port}/`;
  const requests = watchNextPage(page);
  await page.goto(address, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { document.querySelector('main').textContent = 'first'; fetch('/never').catch(() => undefined); });
  assert.equal(watchNextPage(page), requests);
  await page.goto(address, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const main = document.querySelector('main');
    main.textContent = 'heading';
    fetch('/slow').then((answer) => answer.text()).then((answer) => { main.textContent = answer; });
  });
  const started = Date.now();
  await waitUntilStill(page, requests, PLENTY_MS);
  assert.equal(await page.evaluate(() => document.querySelector('main').textContent), 'late');
  assert.ok(Date.now() - started < PLENTY_MS, 'a request of the page before held this one up');
});
