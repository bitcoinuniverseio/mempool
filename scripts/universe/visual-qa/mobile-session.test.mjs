import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterLostBrowser } from './lost-browser.mjs';
import { spawnSync } from 'node:child_process';

// Exercise the runner's actual page-preparation block without starting a browser
// or replacing the product's fixture responses. A reset failure must reach the
// outer measurement catch before any new route can be measured.
const source = readFileSync(new URL('./mobile-check.mjs', import.meta.url), 'utf8');
const start = source.indexOf('if (page && !page.isClosed()) {');
const end = source.indexOf("measurement.phase = 'navigation';", start);
assert.ok(start >= 0 && end > start, 'mobile runner page-preparation block must be present');
const prepare = (storage) => runInNewContext(
  `(async (context, page, finished) => { ${source.slice(start, end)} return page; })`,
  { sessionStorage: storage },
);

function pageAdapter({ closed = false, url = 'https://explorer.test/previous', evaluateError, navigationError } = {}) {
  const calls = [];
  return {
    calls,
    isClosed: () => closed,
    url: () => url,
    async evaluate(callback) {
      calls.push('evaluate');
      if (evaluateError) throw evaluateError;
      return callback();
    },
    async goto(destination) {
      calls.push(destination);
      if (navigationError) throw navigationError;
    },
  };
}

test('a reused page clears its previous route session before creating a new document', async () => {
  const session = new Map([['previous-route-result', 'cached success']]);
  const page = pageAdapter();
  const returned = await prepare({ clear: () => session.clear() })({}, page);
  assert.equal(returned, page);
  assert.equal(session.size, 0);
  assert.deepEqual(page.calls, ['evaluate', 'about:blank']);
});

for (const reason of ['session storage access denied', 'execution context was destroyed']) {
  test(`a failed reset cannot measure a subsequent route: ${reason}`, async () => {
    const error = new Error(reason);
    const page = pageAdapter({ evaluateError: error });
    await assert.rejects(prepare({ clear() {} })({}, page), (actual) => actual === error);
    assert.deepEqual(page.calls, ['evaluate'], 'must not navigate after an unverified reset');
  });
}

test('a failed new-document navigation also reaches the measurement failure handler', async () => {
  const error = new Error('navigation timed out');
  const page = pageAdapter({ navigationError: error });
  await assert.rejects(prepare({ clear() {} })({}, page), (actual) => actual === error);
});

test('a fresh blank page does not try to access storage on an opaque origin', async () => {
  const page = pageAdapter({ url: 'about:blank' });
  await prepare({ clear() { throw new Error('opaque origin'); } })({}, page);
  assert.deepEqual(page.calls, ['about:blank']);
});

test('a missing or closed page is replaced without reading its old session', async () => {
  for (const previous of [undefined, pageAdapter({ closed: true })]) {
    const fresh = pageAdapter({ url: 'about:blank' });
    let created = 0;
    const context = { async newPage() { created++; return fresh; } };
    assert.equal(await prepare({ clear() { throw new Error('old session accessed'); } })(context, previous), fresh);
    assert.equal(created, 1);
    if (previous) assert.deepEqual(previous.calls, []);
  }
});

test('the tab measured before is closed only once the next one is open', async () => {
  const order = [];
  const fresh = pageAdapter({ url: 'about:blank' });
  const context = { async newPage() { order.push('open next'); return fresh; } };
  const finished = { async close() { order.push('close finished'); } };
  assert.equal(await prepare({ clear() {} })(context, undefined, finished), fresh);
  assert.deepEqual(order, ['open next', 'close finished']);
});

const lost = 'browserContext.newPage: Target page, context or browser has been closed';
/** Loses the browser in each phase in turn and reports how many cases were given another go. */
const survive = (phases, options = {}) => {
  let losses;
  const waits = [];
  for (const phase of phases) {
    const again = afterLostBrowser({ phase, reloads: 0, error: lost, losses, ...options });
    if (!again) break;
    losses = again.losses;
    waits.push(again.wait);
  }
  return waits;
};

test('a browser lost on an empty tab gets three new ones, further apart, then fails', () => {
  assert.deepEqual(survive(Array(5).fill('page-creation')), [2_000, 10_000, 30_000]);
});

test('a page that loses the browser twice still fails, whatever happened on empty tabs', () => {
  for (const phase of ['session-reset', 'navigation', 'measuring']) assert.equal(survive([phase, phase]).length, 1);
  assert.equal(survive(['navigation', 'page-creation', 'navigation']).length, 2);
  assert.equal(survive(['page-creation', 'navigation', 'navigation']).length, 2);
});

test('a self-reloading page or any other error is never measured again', () => {
  assert.equal(survive(['navigation'], { reloads: 1 }).length, 0);
  assert.equal(survive(['page-creation'], { error: 'net::ERR_CONNECTION_REFUSED' }).length, 0);
});

test('a tab that hangs while it is emptied costs the next route one new browser, a slow page none', () => {
  for (const error of ['TimeoutError: page.goto: Timeout 45000ms exceeded.', "SecurityError: Failed to read the 'sessionStorage' property from 'Window': Access is denied for this document."]) {
    assert.equal(survive(Array(3).fill('session-reset'), { error }).length, 1);
    assert.equal(survive(['navigation'], { error }).length, 0);
  }
});

// A separate process, because only a real one shows which event Node raises.
// The driver throws the same way: from a `.then` on a connection message.
function strayRun(body, told = 'Target page, context or browser has been closed') {
  const module = JSON.stringify(new URL('./stray-errors.mjs', import.meta.url).href);
  return spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { handleStrayErrors, namedAfterCrash } from ${module};
    let open = true, lose;
    const measuring = new Promise((_, reject) => { lose = reject; });
    const browser = { isConnected: () => open, close: async () => { open = false; lose(new Error(${JSON.stringify(`page.goto: ${told}`)})); } };
    handleStrayErrors({ browser: () => browser, engine: 'webkit' });
    class WKPage { _onTargetCreated(text) { throw new Error(text); } }
    ${body}
    await measuring.catch((error) => console.log('case lost:', namedAfterCrash(error, browser).message));
    console.log('run goes on');
  `], { encoding: 'utf8', timeout: 20_000 });
}

test('the WebKit driver assertion, raised inside a promise, costs one browser and not the run', () => {
  const run = strayRun("Promise.resolve().then(() => new WKPage()._onTargetCreated('Assertion error'));");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /The browser driver crashed; closing this browser\ncase lost: .*closed\nrun goes on/);
});

test('the same assertion as a plain exception is handled alike', () => {
  const run = strayRun("setImmediate(() => new WKPage()._onTargetCreated('Assertion error'));");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /run goes on/);
});

test('a page load cut off by the crash counts as a lost browser, and only then', () => {
  const run = strayRun("Promise.resolve().then(() => new WKPage()._onTargetCreated('Assertion error'));", 'Provisiolal navigation canceled.');
  assert.match(run.stdout, /case lost: Target page, context or browser has been closed by a driver crash; it said: .*navigation canceled/);
  const calm = strayRun("setTimeout(() => lose(new Error('page.goto: Provisiolal navigation canceled.')), 5);");
  assert.match(calm.stdout, /case lost: page\.goto: Provisiolal navigation canceled\./);
});

test('any other error nobody caught still stops the run', () => {
  for (const body of ["Promise.resolve().then(() => new WKPage()._onTargetCreated('boom'));", "setImmediate(() => { throw new Error('Assertion error'); });"]) {
    const run = strayRun(body);
    assert.equal(run.status, 1);
    assert.doesNotMatch(run.stdout, /run goes on/);
  }
});
