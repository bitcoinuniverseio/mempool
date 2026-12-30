import { readFileSync as readRouteWorkflow } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarise, captureGateFailed, installFixtures } from './capture.mjs';

const finding = (extra = {}) => ({
  route: 'graphs', state: 'populated', theme: 'default', viewport: '1440',
  contrast: { sampled: 1, text: [], canvas: [] },
  progress: { spinners: [], skeletons: 0, charts: [], statusPanels: [], loadingAnnouncements: [], textLength: 900, skeletonOnly: false },
  ...extra,
});

function decision(t, findings) {
  t.mock.method(console, 'log', () => {});
  return captureGateFailed(summarise({ browser: 'chromium', base: 'http://127.0.0.1', screenshots: [], findings }));
}

test('a complete capture with no gated findings succeeds', (t) => {
  assert.equal(decision(t, [finding()]), false);
});

for (const error of ['page.goto: net::ERR_CONNECTION_REFUSED', 'page.screenshot: Target page, context or browser has been closed']) {
  test(`navigation/capture failure gates the actual summary: ${error}`, (t) => {
    // A capture error must fail on its own, even outside the progress gate.
    assert.equal(decision(t, [finding({ route: 'route-outside-progress-gate', error, progress: null, contrast: null })]), true);
  });
}

test('one failed capture cannot be hidden by another completed screenshot', (t) => {
  assert.equal(decision(t, [finding(), finding({ error: 'TargetClosedError' })]), true);
});

test('existing unfinished, contrast and unmatched-fixture gates remain blocking', (t) => {
  t.mock.method(console, 'log', () => {});
  for (const row of [
    finding({ progress: { spinners: ['.spinner'], skeletons: 0, charts: [], statusPanels: [], textLength: 900 } }),
    finding({ contrast: { error: 'probe failed' } }),
    finding({ unmatchedFixtures: ['GET /unmatched'] }),
  ]) {
    assert.equal(captureGateFailed(summarise({ browser: 'chromium', screenshots: [], findings: [row] })), true);
  }
});

test('the route pass runs its slices side by side, one job per slice, and the required check needs them all', () => {
  const workflow = readRouteWorkflow(new URL('../../../.github/workflows/universe-ci.yml', import.meta.url), 'utf8');
  const job = (id) => workflow.split(new RegExp(`^  ${id}:$`, 'm'))[1].split(/^  [a-z-]+:$/m)[0];
  const routes = job('routes'), verdict = job('frontend');
  assert.match(routes, /slice: \[1, 2, 3\]/);
  assert.match(routes, /--viewports=375,1440\s+--shard=\$\{\{ matrix\.slice \}\}\/3/);
  assert.doesNotMatch(routes, /max-parallel/);
  assert.match(routes, /group: universe-ci-line-routes-\$\{\{ matrix\.slice \}\}\n\s+cancel-in-progress: false/);
  assert.match(routes, /fail-fast: false/);
  assert.match(verdict, /name: Frontend build\n\s+needs: \[frontend-build, routes\]\n\s+if: always\(\)/);
  assert.match(verdict, /test "\$BUILD" = success && test "\$ROUTES" = success/);
});

/** Installs the fixtures on a stand-in context and asks for one path. */
async function ask(state, path) {
  let handler;
  const sockets = {};
  const context = {
    route: async (_pattern, given) => { handler = given; },
    routeWebSocket: async (pattern, given) => { sockets[pattern] = given; },
  };
  await installFixtures(context, state, 'dogecoin');
  let answer = null;
  await handler({
    request: () => ({ url: () => `http://127.0.0.1${path}`, method: () => 'GET', postData: () => null }),
    fulfill: async (given) => { answer = given; },
  });
  const sent = [];
  sockets['**/api/v1/ws']({ send: (text) => sent.push(JSON.parse(text)), onMessage: () => {} });
  return { answer, sent, unmatched: context._unmatchedFixtureErrors };
}

test('a page whose socket is late gets the same first answer over HTTP', async (t) => {
  // Each answer is stamped when it is made. With a running clock the two could differ by a millisecond.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { answer, sent, unmatched } = await ask('populated', '/api/v1/init-data');
  assert.deepEqual(unmatched, []);
  assert.deepEqual(JSON.parse(JSON.stringify(answer.json)), sent[0]);
});

test('the fallback fails too in the state where the socket is down', async () => {
  const { answer, sent } = await ask('chain-down', '/api/v1/init-data');
  assert.equal(answer.status, 503);
  assert.deepEqual(sent, []);
});

test('a path no fixture answers is still an unmatched request', async () => {
  const { answer, unmatched } = await ask('populated', '/api/v1/no-such-thing');
  assert.equal(answer.status, 500);
  assert.equal(unmatched.length, 1);
});
