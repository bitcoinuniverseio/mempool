import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { afterLostBrowser } from './lost-browser.mjs';
import { startBrowser, watchCase } from './stuck-browser.mjs';

const onLinux = { skip: process.platform !== 'linux' && 'process groups are read from /proc' };
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const gone = async (pid) => {
  for (let i = 0; i < 100 && alive(pid); i++) await new Promise((done) => setTimeout(done, 50));
  return !alive(pid);
};

/** A browser as Playwright starts it: its own group, with a page process that ignores SIGTERM. */
async function lockedUpBrowser() {
  const page = "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);";
  const main = spawn(process.execPath, ['-e', `
    const page = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(page)}]);
    console.log(page.pid); setInterval(() => {}, 1000);`], { detached: true, stdio: ['ignore', 'pipe', 'inherit'] });
  const [line] = await once(main.stdout, 'data');
  let lose;
  const reading = new Promise((_, reject) => { lose = reject; });
  reading.catch(() => undefined); // Not every test waits for the page.
  main.on('exit', () => lose(new Error('page.evaluate: Target page, context or browser has been closed')));
  return { main, pagePid: Number(line), reading, close: () => new Promise(() => {}) };
}

test('a page that never answers ends its browser, page process included, and is measured again', onLinux, async () => {
  const { browser, kill } = await startBrowser(lockedUpBrowser);
  const answered = watchCase({ scope: 'address@phone-landscape', engine: 'webkit', kill, limit: 200 });
  const error = await browser.reading.catch((lost) => lost);
  answered();
  assert.ok(await gone(browser.pagePid), 'the page process must not outlive its browser');
  const again = afterLostBrowser({ phase: 'probe', reloads: 0, error });
  assert.deepEqual(again, { wait: 0, losses: { empty: 0, site: 1 } });
  assert.equal(afterLostBrowser({ phase: 'probe', reloads: 0, error, losses: again.losses }), null, 'a second time fails the page');
});

test('a page that answers in time keeps its browser', onLinux, async () => {
  const { browser, kill } = await startBrowser(lockedUpBrowser);
  watchCase({ scope: 'home@phone-320', engine: 'webkit', kill, limit: 100 })();
  await new Promise((done) => setTimeout(done, 300));
  assert.ok(alive(browser.main.pid) && alive(browser.pagePid));
  kill();
  assert.ok(await gone(browser.pagePid));
});

test('only the browser that was started is ended', onLinux, async () => {
  const other = await startBrowser(lockedUpBrowser);
  const mine = await startBrowser(lockedUpBrowser);
  mine.kill();
  assert.ok(await gone(mine.browser.pagePid));
  assert.ok(alive(other.browser.pagePid));
  other.kill();
  assert.ok(await gone(other.browser.pagePid));
});
