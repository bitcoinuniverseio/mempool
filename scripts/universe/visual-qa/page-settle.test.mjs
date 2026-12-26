import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { SETTLE, layoutSignature, waitUntilSettled, watchRequests } from './page-settle.mjs';

/** A page on a clock of its own: `at(ms)` gives the layout at that moment. */
function fakePage(at) {
  let clock = 0;
  return {
    now: () => clock,
    evaluate: async () => at(clock),
    waitForTimeout: async (ms) => { clock += ms; },
  };
}
const idle = { pending: () => 0 };
const settle = (page, requests = idle) => waitUntilSettled(page, requests, { now: page.now });

test('a page that stands still is read after the shortest wait', async () => {
  assert.deepEqual(await settle(fakePage(() => 'a')), { waited: 500, settled: true });
});

test('a page that keeps moving is read once it has stood still for long enough', async () => {
  const moving = await settle(fakePage((ms) => (ms < 900 ? `moving ${ms}` : 'b')));
  assert.deepEqual(moving, { waited: 1_400, settled: true });
});

test('an open request holds the page back until it ends', async () => {
  const page = fakePage(() => 'a');
  const result = await settle(page, { pending: () => (page.now() < 1_000 ? 1 : 0) });
  assert.deepEqual(result, { waited: 1_500, settled: true });
});

test('a page still loading is not settled', async () => {
  assert.deepEqual(await settle(fakePage((ms) => (ms < 700 ? null : 'a'))), { waited: 1_200, settled: true });
});

test('a page that never stops waits as long as before, and no longer', async () => {
  assert.deepEqual(await settle(fakePage((ms) => `moving ${ms}`)), { waited: SETTLE.limit, settled: false });
  assert.deepEqual(await settle(fakePage(() => 'a'), { pending: () => 1 }), { waited: SETTLE.limit, settled: false });
});

test('requests are counted until they finish or fail, live streams never', () => {
  const page = new EventEmitter();
  const requests = watchRequests(page);
  const [a, b, stream] = ['fetch', 'image', 'eventsource'].map((type) => ({ resourceType: () => type }));
  for (const request of [a, b, stream]) page.emit('request', request);
  assert.equal(requests.pending(), 2);
  page.emit('requestfinished', a);
  page.emit('requestfailed', b);
  assert.equal(requests.pending(), 0);
  requests.stop();
  page.emit('request', a);
  assert.equal(requests.pending(), 0);
});

test('a page whose own <main> is still busy has not settled', () => {
  const before = globalThis.document;
  let busy = 'main[aria-busy="true"]';
  globalThis.document = {
    readyState: 'complete',
    images: [],
    documentElement: { scrollWidth: 320, scrollHeight: 1_492 },
    querySelector: (selector) => (selector.split(',').some((part) => part.trim() === busy) ? {} : null),
    querySelectorAll: () => [],
  };
  try {
    assert.equal(layoutSignature(), null);
    busy = 'main [aria-busy="true"]';
    assert.equal(layoutSignature(), null);
    busy = null;
    assert.equal(layoutSignature(), '0:0:320:1492');
  } finally {
    globalThis.document = before;
  }
});

test('a short page has not settled before its guide has opened', () => {
  const before = globalThis.document;
  const page = { tagName: 'APP-PAGE', height: 300, getBoundingClientRect() { return { height: this.height }; } };
  let guide = { closest: () => ({ previousElementSibling: page }) };
  globalThis.document = {
    readyState: 'complete',
    images: [],
    documentElement: { scrollWidth: 320, scrollHeight: 1_492 },
    querySelector: (selector) => (selector === 'details.fg-wrap:not([open])' ? guide : null),
    querySelectorAll: () => [],
  };
  try {
    assert.equal(layoutSignature(), null);
    page.height = 420;
    assert.equal(layoutSignature(), '0:0:320:1492');
    page.height = 300;
    page.tagName = 'ROUTER-OUTLET';
    assert.equal(layoutSignature(), '0:0:320:1492');
    guide = null;
    assert.equal(layoutSignature(), '0:0:320:1492');
  } finally {
    globalThis.document = before;
  }
});
