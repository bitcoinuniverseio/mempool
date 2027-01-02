/**
 * Regression gate for the multichain parity release.
 *
 * Every case here pins a structural fact that once failed in production or
 * that a cleanup could plausibly reintroduce: a navigation item gated back
 * to Bitcoin, a dashboard whose data request went back to answering nothing,
 * or Bitcoin units wearing another chain's name. These read the source
 * rather than a build, so they run in seconds and fail with the file named.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(path) {
  return readFileSync(join(root, path), 'utf8');
}

test('Mining and Charts navigation are not gated to Bitcoin', () => {
  const nav = read('frontend/src/app/components/master-page/master-page.component.html');
  // Matched on its id, the way the charts case below is. An earlier revision
  // matched the exact class string, so adding mobile-primary to the element
  // read as the item being absent rather than as the item being ungated.
  const miningItem = nav.match(/<li [^>]*id="btn-pools"[\s\S]*?<\/li>/)?.[0] ?? '';
  assert.ok(miningItem.length, 'the mining navigation item exists');
  assert.ok(
    !/\*ngIf="activeChain === 'bitcoin'/.test(miningItem),
    'the mining item must not require activeChain to be bitcoin',
  );
  assert.match(miningItem, /chainRoute\('mining'\)/,
    'the mining item routes through the chain-aware registry');
  const graphsItem = nav.match(/id="btn-graphs"[\s\S]*?<\/li>/)?.[0] ?? '';
  assert.ok(
    !/activeChain === 'bitcoin'"/.test(graphsItem.split('>')[0]),
    'the charts item must not be hidden on other chains',
  );
  assert.match(graphsItem, /chainRoute\('graphs'\)/);
});

test('Docs navigation stays inside the selected chain', () => {
  const nav = read('frontend/src/app/components/master-page/master-page.component.html');
  const docsItem = nav.match(/id="btn-docs"[\s\S]*?<\/li>/)?.[0] ?? '';
  assert.match(docsItem, /chainRoute\('docs'\)/,
    'a Dogecoin or Zcash reader who opens Docs must get chain docs');
});

test('the dashboard requests real data, not of(null)', () => {
  const multichain = read('frontend/src/app/universe/multichain-explorer/multichain-explorer.component.ts');
  assert.ok(
    !multichain.includes("case 'dashboard':"),
    'the status-report component no longer owns the dashboard',
  );
  const dashboard = read('frontend/src/app/universe/chain-dashboard/chain-dashboard.component.ts');
  assert.match(dashboard, /dashboard\$\(/, 'the dashboard subscribes to the data service');
  const service = read('frontend/src/app/universe/chain-dashboard/chain-dashboard.service.ts');
  assert.match(service, /getChainDashboard\$/, 'the service calls the dashboard aggregate');
});

test('Bitcoin units never appear in the chain page templates', () => {
  for (const path of [
    'frontend/src/app/universe/chain-dashboard/chain-dashboard.component.html',
    'frontend/src/app/universe/chain-dashboard/chain-mining.component.html',
    'frontend/src/app/universe/chain-dashboard/chain-timeline.component.html',
    'frontend/src/app/universe/multichain-explorer/multichain-explorer.component.html',
  ]) {
    const template = read(path);
    assert.ok(!template.includes('sat/vB'), `${path} must not print sat/vB`);
    assert.ok(!/\bBTC\b/.test(template), `${path} must not print BTC`);
  }
});

test('the visual gate covers the parity routes', () => {
  const capture = read('scripts/universe/visual-qa/capture.mjs');
  for (const id of [
    'dogecoin-mining', 'dogecoin-graphs', 'dogecoin-docs',
    'zcash-mining', 'zcash-graphs', 'zcash-docs',
  ]) {
    assert.ok(capture.includes(`'${id}'`), `capture gate covers ${id}`);
  }
});
