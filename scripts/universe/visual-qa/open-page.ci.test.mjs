import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium, firefox } from 'playwright';
import { gotoRead } from './open-page.mjs';

// A new controlled CI browser only. Never attach to a user/browser session.
assert.ok(!process.env.CDP_URL && !process.env.BROWSER_CDP_URL);
const engine = process.env.UNIVERSE_BROWSER_ENGINE || 'chromium';
assert.ok(['chromium', 'firefox'].includes(engine));

let browser, server, address;
test.before(async () => {
  server = createServer((request, response) => {
    response.setHeader('content-type', 'text/html');
    if (request.url === '/half') { response.write('<!doctype html><main>begun</main>'); return; }
    if (request.url === '/slow') {
      response.write('<!doctype html><main>begun</main>');
      setTimeout(() => response.end('<p id="last">ended</p>'), 700);
      return;
    }
    if (request.url === '/silent') return;
    response.end(request.url === '/away' ? '<!doctype html><script>location.replace("/slow")</script>' : '<!doctype html><main>here</main>');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  address = `http://127.0.0.1:${server.address().port}`;
  browser = await { chromium, firefox }[engine].launch();
});
test.after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  await new Promise((done) => server.close(done));
});

const withPage = async (use) => { const page = await browser.newPage(); try { await use(page); } finally { await page.close(); } };

test('it returns when the whole document is read, and not before', () => withPage(async (page) => {
  await gotoRead(page, `${address}/slow`, 20_000);
  assert.equal(await page.evaluate(() => document.querySelector('#last')?.textContent), 'ended');
}));

test('it follows a page that sends the visitor on', () => withPage(async (page) => {
  await gotoRead(page, `${address}/away`, 20_000);
  await page.locator('#last').waitFor({ timeout: 20_000 });
}));

test('it is not taken in by the page that was open before', () => withPage(async (page) => {
  await gotoRead(page, `${address}/here`, 20_000);
  await gotoRead(page, `${address}/slow`, 20_000);
  assert.equal(await page.evaluate(() => document.querySelector('#last')?.textContent), 'ended');
}));

test('a tab that `goto` never returns from is given up early', { timeout: 40_000 }, () => withPage(async (page) => {
  // What Firefox does now and then: the page opens, and `goto` never says so.
  const goto = page.goto.bind(page);
  page.goto = (...args) => { goto(...args).catch(() => undefined); return new Promise(() => undefined); };
  await assert.rejects(gotoRead(page, `${address}/here`, 600_000), { name: 'TimeoutError', message: /never noticed/ });
}));

test('an address nobody answers is an error at once', () => withPage(async (page) => {
  const gone = createServer();
  await new Promise((done) => gone.listen(0, '127.0.0.1', done));
  const { port } = gone.address();
  await new Promise((done) => gone.close(done));
  await assert.rejects(gotoRead(page, `http://127.0.0.1:${port}/`, 20_000), (error) => error.name !== 'TimeoutError');
}));

test('a page that never ends, or never begins, is a timeout and not a pass', async () => {
  for (const path of ['/half', '/silent']) {
    await withPage((page) => assert.rejects(gotoRead(page, address + path, 1_500), { name: 'TimeoutError' }, path));
  }
});
