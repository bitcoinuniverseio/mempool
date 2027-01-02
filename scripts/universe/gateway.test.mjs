import test from 'node:test';
import assert from 'node:assert/strict';

// Importing the gateway must not open a socket.
process.env.UNIVERSE_GATEWAY_NO_LISTEN = '1';
// A media origin is configured so the content-addressed object route can be
// exercised; the unconfigured case is asserted by its own route test.
process.env.UNIVERSE_GATEWAY_MEDIA = 'http://127.0.0.1:8997';
const {
  routeFor,
  websocketUpstreamFor,
  inheritedListenerFd,
  contentSecurityPolicy,
  localeRedirectFor,
  spaFallbackFor,
  serveHubData,
  hubPaused,
  hubWarmWanted,
  warmWanted,
  hubRouteFor,
  mediaPathsIn,
  warmHubData,
  clearHubDataCache,
  saveHubCache,
  loadHubCache,
  immutableApiKeyFor,
  serveImmutableApi,
  clearImmutableApiCache,
  backendCachedRouteFor,
  chainPoolsRouteFor,
  ordRecordRouteFor,
  collectionPagePaths,
  pinnedHubCount,
} = await import('./gateway.mjs');

/**
 * The path rewrite is load bearing. The explorer backend registers every route
 * under its own `/api/v1/` prefix while clients address them as `/api/`, so a
 * mistake here 404s the whole chain API while the site still loads, which is
 * exactly the kind of failure that reaches production unnoticed.
 */

const OVERLAY_PORT = '3400';
const BACKEND_PORT = '8996';
const MEDIA_PORT = '8997';

function port(route) {
  return route === null ? null : route.upstream.port;
}

test('unprefixed Portfolio API paths are absent rather than serving the application shell', () => {
  for (const path of ['/v2/universe', '/v2/universe/portfolio/networks']) {
    assert.deepEqual(routeFor(path, path), { upstream: null, status: 404 });
    assert.deepEqual(routeFor(path, path, true), { upstream: null, status: 404 });
  }
});

test('HTML documentation aliases reach the frontend while API consumers retain dispatch', () => {
  for (const path of ['/api', '/api/faq', '/api/api/rest', '/api/api/websocket']) {
    assert.equal(routeFor(path, path, true), null, path);
    assert.notEqual(routeFor(path, path, false), null, path);
  }
  assert.equal(port(routeFor('/api/v1/universe/status', '/api/v1/universe/status', true)), OVERLAY_PORT);
  assert.equal(port(routeFor('/api/v1/backend-info', '/api/v1/backend-info', true)), BACKEND_PORT);
});

test('protocol overlay routes reach the overlay unchanged', () => {
  for (const url of [
    '/api/v1/universe',
    '/api/v1/universe/status',
    '/api/v1/universe/transactions/' + 'a'.repeat(64),
    '/api/v1/universe/protocols?chain=bitcoin',
  ]) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    const route = routeFor(pathname, url);
    assert.equal(port(route), OVERLAY_PORT, url);
    assert.equal(route.path, url, url);
  }
});

test('portfolio v2 routes reach the overlay unchanged', () => {
  for (const url of [
    '/api/v2/universe/portfolio/networks',
    '/api/v2/universe/portfolio/bitcoin/mainnet/bc1qexample/summary',
    '/api/v2/universe/portfolio/bitcoin/mainnet/bc1qexample/utxos?limit=25',
    '/api/v2/universe/portfolio-share/some-share-id',
  ]) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    const route = routeFor(pathname, url);
    assert.equal(port(route), OVERLAY_PORT, url);
    assert.equal(route.path, url, url);
  }
  // Other v2 families do not exist yet: anything else under /api/v2
  // belongs to nobody, and must not silently fall through to /api/v1.
  const pathname = new URL('/api/v2/other', 'http://x.invalid').pathname;
  assert.notEqual(port(routeFor(pathname, '/api/v2/other')), OVERLAY_PORT);
});

test('chain-domain routes reach the overlay unchanged', () => {
  for (const url of [
    '/api/v1/chains',
    '/api/v1/chains?network=mainnet',
    '/api/v1/bitcoin/status?network=mainnet',
    '/api/v1/bitcoin/mempool',
    '/api/v1/dogecoin/status?network=mainnet',
    '/api/v1/dogecoin/tx/' + 'c'.repeat(64),
    '/api/v1/dogecoin/protocols/drc20',
    '/api/v1/zcash/mempool?network=mainnet&limit=100',
    '/api/v1/zcash/protocols/zrc20/UNIV?ruleset=zrc20-strict',
  ]) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    const route = routeFor(pathname, url);
    assert.equal(port(route), OVERLAY_PORT, url);
    assert.equal(route.path, url, url);
  }
});

test('Zcash privacy belongs to the explorer backend before generic Zcash dispatch', () => {
  for (const url of [
    '/api/v1/zcash/privacy',
    '/api/v1/zcash/privacy/status?network=mainnet',
    '/api/v1/zcash/privacy/workspaces/example',
  ]) {
    const route = routeFor(new URL(url, 'http://x.invalid').pathname, url);
    assert.equal(port(route), BACKEND_PORT, url);
    assert.equal(route.path, url, url);
  }
});



test('a path that merely begins with a chain name stays on the backend', () => {
  for (const url of ['/api/v1/chainstats', '/api/v1/bitcoind', '/api/v1/zcashier']) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    assert.equal(port(routeFor(pathname, url)), BACKEND_PORT, url);
  }
});

test('explicit v1 routes reach the backend unchanged', () => {
  for (const url of ['/api/v1', '/api/v1/fees/recommended', '/api/v1/backend-info']) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    const route = routeFor(pathname, url);
    assert.equal(port(route), BACKEND_PORT, url);
    assert.equal(route.path, url, url);
  }
});

test('unprefixed api routes are rewritten onto the backend prefix', () => {
  const cases = [
    ['/api/blocks/tip/height', '/api/v1/blocks/tip/height'],
    ['/api/block-height/800000', '/api/v1/block-height/800000'],
    ['/api/address/bc1qexample/utxo', '/api/v1/address/bc1qexample/utxo'],
    ['/api/tx/' + 'b'.repeat(64), '/api/v1/tx/' + 'b'.repeat(64)],
  ];
  for (const [url, expected] of cases) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    const route = routeFor(pathname, url);
    assert.equal(port(route), BACKEND_PORT, url);
    assert.equal(route.path, expected, url);
  }
});

test('a query string survives the rewrite', () => {
  const url = '/api/address/bc1qexample/txs?after_txid=abc';
  const route = routeFor('/api/address/bc1qexample/txs', url);
  assert.equal(route.path, '/api/v1/address/bc1qexample/txs?after_txid=abc');
});

test('the bare api path reaches the backend index', () => {
  const route = routeFor('/api', '/api');
  assert.equal(port(route), BACKEND_PORT);
  assert.equal(route.path, '/api/v1/');
});

test('a universe path that is not under the v1 prefix is not sent to the overlay', () => {
  // `/api/universe/...` is rewritten like any other unprefixed API path, which
  // lands it on the overlay's own prefix and keeps one meaning per path.
  const route = routeFor('/api/universe/status', '/api/universe/status');
  assert.equal(route.path, '/api/v1/universe/status');
});

test('everything outside the api tree is left for the static handler', () => {
  for (const url of ['/', '/protocols', '/tx/abc', '/resources/config.js', '/apixyz']) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    assert.equal(routeFor(pathname, url), null, url);
  }
});

test('the Universe live socket reaches the overlay while the Bitcoin socket stays on the backend', () => {
  assert.equal(websocketUpstreamFor('/api/v1/universe/ws').port, OVERLAY_PORT);
  assert.equal(websocketUpstreamFor('/api/v1/ws').port, BACKEND_PORT);
});

/**
 * A gateway restart used to be the one part of a deploy nothing could bridge.
 * Reading the handover wrong does not fail loudly: the process either binds its
 * own port and quietly reintroduces the gap, or listens on a descriptor it does
 * not own.
 */

test('the socket systemd passes is used when it is addressed to this process', () => {
  assert.equal(inheritedListenerFd({ LISTEN_PID: '42', LISTEN_FDS: '1' }, 42), 3);
});

test('a plain start opens its own port', () => {
  assert.equal(inheritedListenerFd({}, 42), null);
});

test('a descriptor addressed to another process is ignored', () => {
  // LISTEN_PID and LISTEN_FDS are inherited by children. A child that trusted
  // them would listen on its parent's socket.
  assert.equal(inheritedListenerFd({ LISTEN_PID: '41', LISTEN_FDS: '1' }, 42), null);
});

test('a handover of no sockets is not a handover', () => {
  assert.equal(inheritedListenerFd({ LISTEN_PID: '42', LISTEN_FDS: '0' }, 42), null);
  assert.equal(inheritedListenerFd({ LISTEN_PID: '42' }, 42), null);
  assert.equal(inheritedListenerFd({ LISTEN_PID: '42', LISTEN_FDS: 'two' }, 42), null);
});

/**
 * The document policy has to describe the document being served.
 *
 * `UNIVERSE_GATEWAY_ROOT` is a fixed path whose contents a release swaps
 * underneath it, which is why a frontend change needs no gateway restart. The
 * policy was computed once at start-up and did not follow that swap, so a
 * release that changed the document's inline script and left `gateway.mjs`
 * byte identical produced a running gateway allowing the previous build's hash
 * and refusing the script it was itself serving. It reached production, and
 * the only sign was a console error on every page.
 */
test('the content policy follows the build behind the static root', async () => {
  const { mkdtempSync, writeFileSync, utimesSync, statSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createHash } = await import('node:crypto');

  const root = mkdtempSync(join(tmpdir(), 'gateway-csp-'));
  process.env.UNIVERSE_GATEWAY_ROOT = root;
  process.env.UNIVERSE_GATEWAY_NO_LISTEN = '1';
  // A second copy of the module, bound to a root this test controls. The one
  // imported at the top of this file is bound to the default root.
  const gateway = await import(`./gateway.mjs?csp=${Date.now()}`);

  const hashOf = (body) =>
    `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`;

  const first = 'window.__a=1;';
  writeFileSync(join(root, 'index.html'), `<html><script>${first}</script></html>`);
  const before = gateway.contentSecurityPolicy();
  assert.ok(before.includes(hashOf(first)), 'the first build is allowed by name');
  assert.ok(before.includes("'wasm-unsafe-eval'"), 'local cryptographic WASM can instantiate');
  assert.ok(!before.includes("'unsafe-eval'"), 'JavaScript string evaluation remains forbidden');

  // A longer script: the file changes size as well as time.
  const second = 'window.__b=2;window.__c=3;';
  writeFileSync(join(root, 'index.html'), `<html><script>${second}</script></html>`);
  const after = gateway.contentSecurityPolicy();
  assert.ok(after.includes(hashOf(second)), 'the build now behind the path is allowed');
  assert.ok(!after.includes(hashOf(first)), 'the build that is gone is no longer allowed');

  // And a script of exactly the same length, with the modification time forced
  // back to what it was. Neither dimension of the cache key may be load
  // bearing on its own: a build that changes the file without changing its
  // size has to be noticed, and so has one that lands at the same instant.
  const stamped = statSync(join(root, 'index.html'));
  const third = 'window.__b=9;window.__c=8;';
  assert.equal(third.length, second.length, 'the two scripts are the same length');
  writeFileSync(join(root, 'index.html'), `<html><script>${third}</script></html>`);
  utimesSync(join(root, 'index.html'), stamped.atime, stamped.mtime);

  const sameSizeSameTime = gateway.contentSecurityPolicy();
  assert.ok(
    sameSizeSameTime.includes(hashOf(third)),
    'a build of the same size at the same instant is still the build being served',
  );
});

/**
 * The split between the explorer backend and the first-party Esplora index.
 *
 * With `MEMPOOL.BACKEND` set to `esplora` the backend deliberately does not
 * mount the address, transaction, block or mempool routes: it expects the edge
 * to send that whole family to the index instead. If this table is wrong the
 * failure is not subtle in effect and is entirely silent in cause, because the
 * site still loads and every one of those paths answers 404 or, worse, is
 * answered by the wrong process.
 */

const ESPLORA_PORT = '3001';

const withEsplora = await (async () => {
  process.env.UNIVERSE_GATEWAY_ESPLORA = `http://127.0.0.1:${ESPLORA_PORT}`;
  process.env.UNIVERSE_GATEWAY_NO_LISTEN = '1';
  const module = await import('./gateway.mjs?esplora=1');
  delete process.env.UNIVERSE_GATEWAY_ESPLORA;
  return module;
})();

function esploraRoute(url) {
  const pathname = new URL(url, 'http://x.invalid').pathname;
  return withEsplora.routeFor(pathname, url);
}

test('the whole Esplora address family reaches the index with the api prefix stripped', () => {
  const address = 'bc1qcx70rmarfudyct7lx0ptrat2c5kgstghx2j69';
  const scripthash = 'd'.repeat(64);
  const cases = [
    [`/api/address/${address}`, `/address/${address}`],
    [`/api/address/${address}/txs`, `/address/${address}/txs`],
    [`/api/address/${address}/txs/chain`, `/address/${address}/txs/chain`],
    [`/api/address/${address}/txs/chain/${'e'.repeat(64)}`, `/address/${address}/txs/chain/${'e'.repeat(64)}`],
    [`/api/address/${address}/txs/mempool`, `/address/${address}/txs/mempool`],
    [`/api/address/${address}/utxo`, `/address/${address}/utxo`],
    [`/api/scripthash/${scripthash}`, `/scripthash/${scripthash}`],
    [`/api/scripthash/${scripthash}/txs`, `/scripthash/${scripthash}/txs`],
    [`/api/scripthash/${scripthash}/utxo`, `/scripthash/${scripthash}/utxo`],
    ['/api/address-prefix/bc1qcx', '/address-prefix/bc1qcx'],
  ];
  for (const [url, expected] of cases) {
    const route = esploraRoute(url);
    assert.equal(port(route), ESPLORA_PORT, url);
    assert.equal(route.path, expected, url);
  }
});

test('the rest of the Esplora surface reaches the index too', () => {
  const cases = [
    [`/api/tx/${'b'.repeat(64)}`, `/tx/${'b'.repeat(64)}`],
    [`/api/block/${'0'.repeat(64)}`, `/block/${'0'.repeat(64)}`],
    [`/api/block/${'0'.repeat(64)}/txs/25`, `/block/${'0'.repeat(64)}/txs/25`],
    ['/api/blocks/tip/height', '/blocks/tip/height'],
    ['/api/mempool', '/mempool'],
    ['/api/mempool/recent', '/mempool/recent'],
    ['/api/fee-estimates', '/fee-estimates'],
  ];
  for (const [url, expected] of cases) {
    const route = esploraRoute(url);
    assert.equal(port(route), ESPLORA_PORT, url);
    assert.equal(route.path, expected, url);
  }
});

test('a query string survives the rewrite onto the index', () => {
  const route = esploraRoute('/api/address/bc1qexample/txs?after_txid=abc');
  assert.equal(port(route), ESPLORA_PORT);
  assert.equal(route.path, '/address/bc1qexample/txs?after_txid=abc');
});

test('the index never receives a v1 path', () => {
  for (const url of [
    '/api/v1',
    '/api/v1/backend-info',
    '/api/v1/capabilities',
    '/api/v1/fees/recommended',
    '/api/v1/mining/pools/1w',
    '/api/v1/statistics/2h',
    '/api/v1/transaction-times?txId=' + 'a'.repeat(64),
    '/api/v1/validate-address/bc1qexample',
    '/api/v1/cpfp',
    '/api/v1/blocks/0',
  ]) {
    const route = esploraRoute(url);
    assert.equal(port(route), BACKEND_PORT, url);
    assert.equal(route.path, url, url);
  }
});

test('the overlay keeps its routes when an index is configured', () => {
  for (const url of [
    '/api/v1/universe/protocols',
    '/api/v1/chains',
    '/api/v1/bitcoin/status',
    '/api/v1/dogecoin/mempool',
    '/api/v1/zcash/status',
  ]) {
    const route = esploraRoute(url);
    assert.equal(port(route), OVERLAY_PORT, url);
    assert.equal(route.path, url, url);
  }
});

test('the index administrative surface is refused rather than proxied', () => {
  for (const url of ['/api/internal', '/api/internal/', '/api/internal/precache-scripts']) {
    const route = esploraRoute(url);
    assert.equal(route.upstream, null, url);
    assert.equal(route.status, 404, url);
  }
  // The v1 internal routes belong to the explorer backend and are unchanged.
  assert.equal(port(esploraRoute('/api/v1/internal/blocks/definition/list')), BACKEND_PORT);
});

test('WebSocket ownership is unchanged by the index', () => {
  assert.equal(withEsplora.websocketUpstreamFor('/api/v1/universe/ws').port, OVERLAY_PORT);
  assert.equal(withEsplora.websocketUpstreamFor('/api/v1/ws').port, BACKEND_PORT);
});

test('nothing outside the api tree is sent to the index', () => {
  for (const url of ['/', '/address/bc1qexample', '/resources/config.js', '/apixyz']) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    assert.equal(withEsplora.routeFor(pathname, url), null, url);
  }
});

test('with no index configured the backend still owns the whole api surface', () => {
  // This is the deployment that reads Bitcoin Core alone. The address family
  // has to keep reaching the backend, which answers that it cannot serve it,
  // rather than reaching an index that is not there.
  const route = routeFor('/api/address/bc1qexample', '/api/address/bc1qexample');
  assert.equal(port(route), BACKEND_PORT);
  assert.equal(route.path, '/api/v1/address/bc1qexample');
  // And with nothing to refuse on its behalf, the internal path is rewritten
  // like any other rather than being answered here.
  assert.equal(port(routeFor('/api/internal/x', '/api/internal/x')), BACKEND_PORT);
});

test('the public health document states liveness and no filesystem path', async () => {
  const { healthDocument } = await import('./gateway.mjs');
  const document = healthDocument();
  assert.deepEqual(document, { status: 'ok' });
  assert.equal(Object.hasOwn(document, 'root'), false);
  const text = JSON.stringify(document);
  for (const marker of ['/opt/', '/srv/', ':\\']) {
    assert.equal(text.includes(marker), false, marker);
  }
});

/**
 * Network-prefixed API families.
 *
 * The frontend addresses any network other than the root one by path prefix,
 * `/signet/api/...`, and the Angular routes expose those paths. Before this
 * table existed a prefixed request fell through to the SPA fallback and was
 * answered with index.html. Worse would be the obvious fix of stripping the
 * prefix and asking the root backend, which answers a Signet question with
 * mainnet data. Neither may happen: the prefix reaches only an upstream that
 * was configured for that network, and an unconfigured network is a
 * structured error.
 */

const SIGNET_BACKEND_PORT = '8997';
const SIGNET_ESPLORA_PORT = '3002';
const TESTNET_BACKEND_PORT = '8998';

const withNetworks = await (async () => {
  process.env.UNIVERSE_GATEWAY_BACKEND_SIGNET = `http://127.0.0.1:${SIGNET_BACKEND_PORT}`;
  process.env.UNIVERSE_GATEWAY_ESPLORA_SIGNET = `http://127.0.0.1:${SIGNET_ESPLORA_PORT}`;
  process.env.UNIVERSE_GATEWAY_BACKEND_TESTNET = `http://127.0.0.1:${TESTNET_BACKEND_PORT}`;
  process.env.UNIVERSE_GATEWAY_NO_LISTEN = '1';
  const module = await import('./gateway.mjs?networks=1');
  delete process.env.UNIVERSE_GATEWAY_BACKEND_SIGNET;
  delete process.env.UNIVERSE_GATEWAY_ESPLORA_SIGNET;
  delete process.env.UNIVERSE_GATEWAY_BACKEND_TESTNET;
  return module;
})();

function networkRoute(url, acceptsHtml = false) {
  return withNetworks.routeFor(new URL(url, 'http://x.invalid').pathname, url, acceptsHtml);
}

test('a network v1 path reaches that network backend with the prefix removed', () => {
  const cases = [
    ['/signet/api/v1/fees/recommended', SIGNET_BACKEND_PORT, '/api/v1/fees/recommended'],
    ['/signet/api/v1/blocks/0', SIGNET_BACKEND_PORT, '/api/v1/blocks/0'],
    ['/signet/api/v1/transaction-times?txId=' + 'a'.repeat(64), SIGNET_BACKEND_PORT, '/api/v1/transaction-times?txId=' + 'a'.repeat(64)],
    ['/signet/api/v1', SIGNET_BACKEND_PORT, '/api/v1'],
    ['/testnet/api/v1/fees/recommended', TESTNET_BACKEND_PORT, '/api/v1/fees/recommended'],
  ];
  for (const [url, expectedPort, expectedPath] of cases) {
    const route = networkRoute(url);
    assert.equal(port(route), expectedPort, url);
    assert.equal(route.path, expectedPath, url);
  }
});

test('a network Esplora path reaches that network index, or its backend prefix without one', () => {
  const address = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';
  const signet = [
    [`/signet/api/address/${address}`, SIGNET_ESPLORA_PORT, `/address/${address}`],
    [`/signet/api/address/${address}/txs?after_txid=abc`, SIGNET_ESPLORA_PORT, `/address/${address}/txs?after_txid=abc`],
    ['/signet/api/blocks/tip/height', SIGNET_ESPLORA_PORT, '/blocks/tip/height'],
    [`/signet/api/tx/${'b'.repeat(64)}`, SIGNET_ESPLORA_PORT, `/tx/${'b'.repeat(64)}`],
  ];
  for (const [url, expectedPort, expectedPath] of signet) {
    const route = networkRoute(url);
    assert.equal(port(route), expectedPort, url);
    assert.equal(route.path, expectedPath, url);
  }
  // Testnet has a backend and no index, so its Esplora family is rewritten
  // onto the backend prefix, as the root network's is without an index.
  const route = networkRoute(`/testnet/api/address/${address}`);
  assert.equal(port(route), TESTNET_BACKEND_PORT);
  assert.equal(route.path, `/api/v1/address/${address}`);
});

test('a network prefix never reaches the root backend, overlay or index', () => {
  for (const url of [
    '/signet/api/v1/fees/recommended',
    '/signet/api/blocks/tip/height',
    '/testnet/api/v1/backend-info',
    '/signet/api/v1/universe/protocols',
  ]) {
    const route = networkRoute(url);
    assert.ok(route, url);
    assert.notEqual(port(route), BACKEND_PORT, url);
    assert.notEqual(port(route), OVERLAY_PORT, url);
    assert.notEqual(port(route), ESPLORA_PORT, url);
  }
});

test('an unconfigured network is a structured error, not the SPA document and not mainnet', () => {
  for (const url of [
    '/testnet4/api/v1/fees/recommended',
    '/testnet4/api/blocks/tip/height',
    '/testnet4/api',
  ]) {
    const route = networkRoute(url);
    assert.ok(route, url);
    assert.equal(route.upstream, null, url);
    assert.equal(route.status, 503, url);
    assert.deepEqual(route.body, { error: 'network-unconfigured', network: 'testnet4' }, url);
  }
  // The module bound to no network configuration at all refuses every prefix.
  const route = routeFor('/signet/api/v1/fees/recommended', '/signet/api/v1/fees/recommended');
  assert.equal(route.upstream, null);
  assert.equal(route.status, 503);
  assert.deepEqual(route.body, { error: 'network-unconfigured', network: 'signet' });
});

test('network page routes and documentation aliases still reach the frontend', () => {
  for (const url of ['/signet', '/signet/', '/signet/tx/abc', '/testnet4/address/tb1qexample', '/signetx/api/v1']) {
    const pathname = new URL(url, 'http://x.invalid').pathname;
    assert.equal(port(withNetworks.routeFor(pathname, url)) ?? null, port(routeFor(pathname, url)) ?? null, url);
    assert.ok(withNetworks.routeFor(pathname, url) === null || url === '/signetx/api/v1', url);
  }
  for (const url of ['/signet/api', '/signet/api/faq', '/signet/api/api/rest']) {
    assert.equal(networkRoute(url, true), null, url);
    assert.notEqual(networkRoute(url, false), null, url);
  }
});

test('the network index administrative surface is refused rather than proxied', () => {
  for (const url of ['/signet/api/internal', '/signet/api/internal/precache-scripts']) {
    const route = networkRoute(url);
    assert.equal(route.upstream, null, url);
    assert.equal(route.status, 404, url);
  }
});

test('a network socket reaches that network backend with the prefix removed, or is refused', () => {
  const signet = withNetworks.websocketRouteFor('/signet/api/v1/ws', '/signet/api/v1/ws');
  assert.equal(signet.upstream.port, SIGNET_BACKEND_PORT);
  assert.equal(signet.path, '/api/v1/ws');
  assert.equal(withNetworks.websocketRouteFor('/testnet4/api/v1/ws'), null);
  assert.equal(websocketUpstreamFor('/signet/api/v1/ws'), null);
  // Root sockets are unchanged.
  assert.equal(withNetworks.websocketRouteFor('/api/v1/ws').upstream.port, BACKEND_PORT);
  assert.equal(withNetworks.websocketRouteFor('/api/v1/universe/ws').upstream.port, OVERLAY_PORT);
});

test('a content-addressed media object is routed to the media origin only', () => {
  const hash = 'a'.repeat(64);
  const path = `/universe-media/v1/objects/${hash}`;
  const route = routeFor(path, `${path}?cache=bust`);
  // A digest is the entire request. The query string is discarded rather than
  // forwarded, so nothing a caller appends changes what is served.
  assert.equal(route.path, path);
  assert.equal(route.mediaObject, true);
  assert.equal(route.upstream.port, MEDIA_PORT);
});

test('a malformed or absent media digest is a 404, never the application shell', () => {
  for (const path of [
    '/universe-media/v1/objects/',
    '/universe-media/v1/objects/not-a-digest',
    `/universe-media/v1/objects/${'a'.repeat(63)}`,
    `/universe-media/v1/objects/${'a'.repeat(65)}`,
    `/universe-media/v1/objects/${'A'.repeat(64)}`,
    `/universe-media/v1/objects/${'a'.repeat(64)}/../../etc/passwd`,
  ]) {
    // Returning the single page application here would hand an <img> tag an
    // HTML document instead of a broken image.
    assert.deepEqual(routeFor(path, path), { upstream: null, status: 404 });
    assert.deepEqual(routeFor(path, path, true), { upstream: null, status: 404 });
  }
});

test('media ingestion and administration are refused at the edge, not proxied', () => {
  for (const path of [
    '/universe-media/v1/ingest',
    '/universe-media/v1/assets/runes/UNCOMMON.GOODS',
    '/universe-media/internal/jobs',
  ]) {
    assert.deepEqual(routeFor(path, path), { upstream: null, status: 404 });
  }
});

test('localized frontend routes redirect bare locale prefixes and resolve localized SPA shells', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');

  assert.equal(localeRedirectFor('/es'), '/es/');
  assert.equal(localeRedirectFor('/pt'), '/pt/');
  assert.equal(localeRedirectFor('/zh'), '/zh/');
  assert.equal(localeRedirectFor('/es/'), null);
  assert.equal(localeRedirectFor('/tx/abc'), null);
  assert.equal(localeRedirectFor('/es/tx/abc'), null);

  // A language this build does not carry keeps the page and drops the prefix.
  assert.equal(localeRedirectFor('/ja/tx/abc'), '/tx/abc');
  assert.equal(localeRedirectFor('/en-US/protocols'), '/protocols');
  assert.equal(localeRedirectFor('/de'), '/');
  assert.equal(localeRedirectFor('/de/'), '/');
  assert.equal(localeRedirectFor('/de//example.com/x'), '/example.com/x');
  assert.equal(localeRedirectFor('/de/\\\\example.com'), '/example.com');
  assert.equal(localeRedirectFor('/deposit'), null);

  const root = mkdtempSync(join(tmpdir(), 'universe-gw-locale-'));
  try {
    writeFileSync(join(root, 'index.html'), '<html lang="en"></html>');
    for (const locale of ['es', 'pt', 'zh']) {
      mkdirSync(join(root, locale), { recursive: true });
      writeFileSync(join(root, locale, 'index.html'), `<html lang="${locale}"></html>`);
      assert.equal(spaFallbackFor(`/${locale}/`, root), join(root, locale, 'index.html'));
      assert.equal(spaFallbackFor(`/${locale}/protocols`, root), join(root, locale, 'index.html'));
      assert.equal(routeFor(`/${locale}/`, `/${locale}/`, true), null);
    }
    assert.equal(spaFallbackFor('/protocols', root), join(root, 'index.html'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** A stand-in upstream that counts reads and answers from a script. */
async function hubUpstream(answer) {
  const { createServer } = await import('node:http');
  let reads = 0;
  const server = createServer((req, res) => {
    reads += 1;
    const [status, body, headers] = answer(reads, req);
    res.writeHead(status, { 'content-type': 'application/json', ...(headers || {}) });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    upstream: `http://127.0.0.1:${server.address().port}`,
    reads: () => reads,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** A minimal response recorder with the fields serveHubData reads. */
function recorder() {
  return {
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    status: 0,
    headers: {},
    body: undefined,
    writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true; },
    end(body) { this.body = body; this.writableEnded = true; },
  };
}

test('hub data: a miss reads upstream once, then fresh and stale hits are served from memory', async () => {
  clearHubDataCache();
  const up = await hubUpstream((n) => [200, JSON.stringify({ n })]);
  try {
    const route = { upstream: up.upstream, path: '/catalog?x=1', hub: 'data' };
    const get = { method: 'GET' };
    let clock = 1_000_000;
    const now = () => clock;

    const first = recorder();
    await serveHubData(get, first, route, now);
    assert.equal(first.status, 200);
    assert.equal(first.headers['x-hub-cache'], 'miss');
    assert.equal(JSON.parse(first.body).n, 1);

    clock += 30_000;
    const second = recorder();
    await serveHubData(get, second, route, now);
    assert.equal(second.headers['x-hub-cache'], 'fresh');
    assert.equal(up.reads(), 1);

    // Past the fresh window the old answer is served and one refresh runs.
    clock += 60_000;
    const third = recorder();
    await serveHubData(get, third, route, now);
    assert.equal(third.headers['x-hub-cache'], 'stale');
    assert.equal(JSON.parse(third.body).n, 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(up.reads(), 2);

    const head = recorder();
    await serveHubData({ method: 'HEAD' }, head, route, () => Date.now());
    assert.equal(head.body, undefined);
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: a read someone asked for is kept warm, then forgotten', async () => {
  clearHubDataCache();
  const up = await hubUpstream((n) => [200, JSON.stringify({ n })]);
  try {
    const route = { upstream: up.upstream, path: '/warm?x=1', hub: 'data' };
    let clock = 5_000_000;
    const now = () => clock;
    await serveHubData({ method: 'GET' }, recorder(), route, now);
    assert.equal(up.reads(), 1);

    await warmHubData(now);
    assert.equal(up.reads(), 1, 'a fresh answer is not read again');

    clock += 90_000;
    await warmHubData(now);
    assert.equal(up.reads(), 2, 'a stale answer is refreshed before anyone asks');
    const next = recorder();
    await serveHubData({ method: 'GET' }, next, route, now);
    assert.equal(next.headers['x-hub-cache'], 'fresh');
    assert.equal(JSON.parse(next.body).n, 2);

    clock += 7 * 60 * 60_000;
    await warmHubData(now);
    assert.equal(up.reads(), 2, 'a read nobody asked for in six hours is dropped');
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: a hub that hangs is left alone, longer each time, and one answer ends it', async () => {
  clearHubDataCache();
  let failing = false;
  const up = await hubUpstream((n) => (failing ? [503, '{}'] : [200, JSON.stringify({ n })]));
  try {
    const lists = [1, 2, 3, 4].map((x) => ({ upstream: up.upstream, path: `/shop/lists/${x}`, hub: 'data' }));
    const other = { upstream: up.upstream, path: '/prices/now', hub: 'data' };
    let clock = 5_000_000;
    const now = () => clock;
    for (const route of lists) await serveHubData({ method: 'GET' }, recorder(), route, now);
    assert.equal(up.reads(), 4);

    failing = true;
    clock += 90_000;
    await warmHubData(now);
    assert.equal(up.reads(), 6, 'the pass ends after two failures, not after four');
    assert.equal(hubPaused(lists[2], now), true);
    assert.equal(hubPaused(other, now), false, 'another kind of read goes on');

    const stale = recorder();
    await serveHubData({ method: 'GET' }, stale, lists[0], now);
    assert.equal(stale.status, 200, 'a visitor still gets the last copy');
    assert.equal(stale.headers['x-hub-cache'], 'stale');
    assert.equal(up.reads(), 6, 'and starts no read in the background');

    clock += 61_000;
    await warmHubData(now);
    assert.equal(up.reads(), 7, 'one try after a minute');
    clock += 61_000;
    await warmHubData(now);
    assert.equal(up.reads(), 7, 'the next pause is longer');

    const fresh = { upstream: up.upstream, path: '/shop/lists/new', hub: 'data' };
    failing = false;
    const asked = recorder();
    await serveHubData({ method: 'GET' }, asked, fresh, now);
    assert.equal(asked.status, 200, 'a visitor without a copy is read for at once');
    assert.equal(hubPaused(lists[0], now), false, 'one good answer ends the pause');
    await warmHubData(now);
    assert.equal(up.reads(), 12, 'and all four are fresh again');
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: a test gateway reads nothing ahead, the installed one does', () => {
  assert.equal(hubWarmWanted({}), false);
  assert.equal(hubWarmWanted({ STATE_DIRECTORY: '/var/lib/x' }), true);
  assert.equal(hubWarmWanted({ UNIVERSE_GATEWAY_WARM_HUB: '1' }), true);
  assert.equal(hubWarmWanted({ STATE_DIRECTORY: '/var/lib/x', UNIVERSE_GATEWAY_WARM_HUB: '0' }), false);
  assert.equal(hubWarmWanted({ STATE_DIRECTORY: '/var/lib/x', UNIVERSE_GATEWAY_WARM_TIP: '0' }), false);
  for (const kind of ['ART', 'SHOWCASE']) {
    assert.equal(warmWanted(kind, {}), false);
    assert.equal(warmWanted(kind, { STATE_DIRECTORY: '/var/lib/x' }), true);
    assert.equal(warmWanted(kind, { [`UNIVERSE_GATEWAY_WARM_${kind}`]: '1' }), true);
    assert.equal(warmWanted(kind, { STATE_DIRECTORY: '/var/lib/x', [`UNIVERSE_GATEWAY_WARM_${kind}`]: '0' }), false);
    assert.equal(warmWanted(kind, { STATE_DIRECTORY: '/var/lib/x', UNIVERSE_GATEWAY_WARM_TIP: '0' }), false);
  }
});

test('hub media: picture names with digits and dashes are read as they are', () => {
  const key = 'a'.repeat(64);
  const path = `/collection-media/assets/${key}/grid-1x`;
  assert.deepEqual(mediaPathsIn(JSON.stringify({ url: `${path}?rev=${'b'.repeat(64)}` })), [`${path}?rev=${'b'.repeat(64)}`]);
  assert.equal(hubRouteFor(`/hub${path}`, `/hub${path}`).path, path);
  assert.equal(hubRouteFor(`/hub/collection-media/assets/${key}/-x`, `/hub/collection-media/assets/${key}/-x`).status, 404);
});

test('hub data: every catalog collection has its page reads pinned warm', async () => {
  clearHubDataCache();
  const catalog = { data: { collections: [{ slug: 'nodemonkes', name: 'NodeMonkes' }, { slug: 'bitcoin-frogs', name: 'Bitcoin Frogs' }, { slug: '../etc', name: 'Bad' }] } };
  Object.assign(catalog.data, { complete: true, revision: 'abc', collectionCount: 3, readyCollectionCount: 3 });
  catalog.data.collections.forEach(c => Object.assign(c, { collectionId: c.name, state: 'ready' }));
  const up = await hubUpstream(() => [200, JSON.stringify(catalog)]);
  try {
    assert.equal(pinnedHubCount(), 0, 'nothing is pinned before the catalog is known');
    const route = { upstream: up.upstream, path: '/collection-cache/catalog/ordinals', hub: 'data' };
    await serveHubData({ method: 'GET' }, recorder(), route, () => 1_000);
    assert.equal(pinnedHubCount(), 6, 'three reads for each valid slug, none for a bad one');
    // The paths must match the explorer's own requests byte for byte, or the
    // warm copy is never the one a visitor reads.
    assert.deepEqual(collectionPagePaths('nodemonkes'), [
      '/collection-cache/collections/nodemonkes',
      '/collection-cache/collections/nodemonkes/market-items?limit=48&listingStatus=all&sort=price&sortDirection=asc',
      '/satflow/collection-stats/floors?type=ordinals&slugs=nodemonkes',
    ]);
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: prices are read ahead twice a day, and half an hour after a visit', async () => {
  clearHubDataCache();
  const [detail, market, floor] = collectionPagePaths('nodemonkes');
  const catalog = { data: { complete: true, revision: 'abc', collectionCount: 1, readyCollectionCount: 1, collections: [{ slug: 'nodemonkes', collectionId: 'nodemonkes', state: 'ready' }] } };
  const reads = {};
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const path = url.pathname + url.search;
    reads[path] = (reads[path] ?? 0) + 1;
    return new Response(path === '/collection-cache/catalog/ordinals' ? JSON.stringify(catalog) : '{"items":[]}');
  };
  try {
    let clock = 1_000_000;
    const now = () => clock;
    const ask = (path) => serveHubData({ method: 'GET' }, recorder(), hubRouteFor(`/hub${path.split('?')[0]}`, `/hub${path}`), now);
    const run = async (ms) => {
      for (const end = clock + ms; clock < end; clock += 5 * 60_000) await warmHubData(now);
    };
    await ask('/collection-cache/catalog/ordinals');
    await run(24 * 60 * 60_000);
    assert.equal(reads[detail], 72, 'name and cover every 20 minutes');
    assert.equal(reads[market], 2, 'the market twice a day');
    assert.equal(reads[floor], 2, 'the floor twice a day');

    await ask(market);
    const before = reads[market];
    await run(6 * 60 * 60_000);
    assert.ok(reads[market] - before >= 6, 'a visited market is followed');
    assert.ok(reads[market] - before <= 8, 'for half an hour, not for six');
  } finally {
    globalThis.fetch = realFetch;
    clearHubDataCache();
  }
});

test('hub data: a price older than half an hour is never shown', async (t) => {
  clearHubDataCache();
  const [, market, floor] = collectionPagePaths('nodemonkes');
  const id = `${'a'.repeat(64)}i0`;
  let answer;
  // Test cache age independently of how long a loopback request takes.
  t.mock.method(globalThis, 'fetch', async (url) => answer(url));
  const priced = (price) => (url) => Response.json(url.pathname.startsWith('/satflow/')
    ? { data: [{ slug: 'nodemonkes', floor: price }] }
    : { items: [{ inscriptionId: id, name: 'One', price, unitPrice: price, totalPrice: price, listingData: { price } }] });
  const routes = [market, floor].map((path) => ({ upstream: 'http://127.0.0.1', path, hub: 'data' }));
  let clock = 1_000_000;
  const now = () => clock;
  const ask = async (route) => {
    const response = recorder();
    await serveHubData({ method: 'GET' }, response, route, now, 50);
    return response;
  };
  try {
    answer = priced('100');
    for (const route of routes) await ask(route);

    clock += 29 * 60_000;
    answer = priced('200');
    for (const route of routes) {
      const recent = await ask(route);
      assert.equal(recent.headers['x-hub-cache'], 'stale');
      assert.match(String(recent.body), /100/, 'a recent copy is shown at once');
    }
    // Let both in-memory refreshes finish before aging their results.
    await new Promise((resolve) => setImmediate(resolve));
    for (const route of routes) {
      const refreshed = await ask(route);
      assert.equal(refreshed.headers['x-hub-cache'], 'fresh');
      assert.match(String(refreshed.body), /200/);
    }

    clock += 31 * 60_000;
    answer = priced('300');
    for (const route of routes) assert.match(String((await ask(route)).body), /300/, 'the visitor gets the current price');

    clock += 31 * 60_000;
    answer = () => Response.json({}, { status: 503 });
    for (const route of routes) {
      const old = await ask(route);
      assert.equal(old.status, 200);
      assert.equal(old.headers['x-hub-cache'], 'unpriced');
      assert.equal(old.headers['cache-control'], 'no-store');
      assert.equal(old.headers['content-length'], String(old.body.length));
      assert.doesNotMatch(String(old.body), /300/, 'no old price');
    }
    assert.equal(JSON.parse((await ask(routes[0])).body).items[0].inscriptionId, id, 'the pictures stay');
  } finally {
    clearHubDataCache();
  }
});

test('hub data: concurrent misses share one upstream read', async () => {
  clearHubDataCache();
  const up = await hubUpstream(() => [200, '{"ok":true}']);
  try {
    const route = { upstream: up.upstream, path: '/floors?s=a', hub: 'data' };
    const a = recorder();
    const b = recorder();
    await Promise.all([serveHubData({ method: 'GET' }, a, route), serveHubData({ method: 'GET' }, b, route)]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.equal(up.reads(), 1);
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: errors are passed on but never kept, and redirects are refused', async () => {
  clearHubDataCache();
  const up = await hubUpstream((n, req) => req.url === '/moved'
    ? [302, '', { location: 'https://elsewhere.example/' }]
    : [n === 1 ? 503 : 200, JSON.stringify({ n })]);
  try {
    const route = { upstream: up.upstream, path: '/market', hub: 'data' };
    const failed = recorder();
    await serveHubData({ method: 'GET' }, failed, route);
    assert.equal(failed.status, 503);
    assert.equal(failed.headers['cache-control'], 'no-store');
    const retried = recorder();
    await serveHubData({ method: 'GET' }, retried, route);
    assert.equal(retried.status, 200);
    assert.equal(retried.headers['x-hub-cache'], 'miss');
    assert.equal(up.reads(), 2);

    const moved = recorder();
    await serveHubData({ method: 'GET' }, moved, { upstream: up.upstream, path: '/moved', hub: 'data' });
    assert.equal(moved.status, 502);
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: an unreachable upstream answers 502 without caching', async () => {
  clearHubDataCache();
  const route = { upstream: 'http://127.0.0.1:9', path: '/down', hub: 'data' };
  const res = recorder();
  await serveHubData({ method: 'GET' }, res, route);
  assert.equal(res.status, 502);
  assert.equal(res.headers['cache-control'], 'no-store');
  clearHubDataCache();
});

test('hub media: alkane icons are read by their dashed id, and nothing else under idclub', () => {
  const icon = routeFor('/hub-ext/idclub/alkanes/2-62083.webp', '/hub-ext/idclub/alkanes/2-62083.webp', false);
  assert.equal(icon.hub, 'media');
  assert.equal(icon.path, '/alkanes/2-62083.webp');
  assert.equal(icon.upstream.hostname, 'cdn.idclub.io');
  for (const bad of ['/hub-ext/idclub/alkanes/../x.png', '/hub-ext/idclub/other/1.png', '/hub-ext/idclub/alkanes/-1.png']) {
    const route = routeFor(bad, bad, false);
    assert.ok(!route || !route.upstream, bad);
  }
});

test('data catalog: only a plain read of the catalog is cached, on a short window', () => {
  const route = backendCachedRouteFor('/api/v1/data/catalog', '', 'GET');
  assert.equal(route.path, '/api/v1/data/catalog');
  assert.equal(route.hub, 'data');
  assert.ok(route.freshMs <= 30_000 && route.staleMs <= 240_000);
  assert.equal(route.upstream.href, routeFor('/api/v1/data/catalog', '/api/v1/data/catalog', false).upstream.href);
  assert.equal(backendCachedRouteFor('/api/v1/data/catalog', '', 'HEAD').path, '/api/v1/data/catalog');
  assert.equal(backendCachedRouteFor('/api/v1/data/catalog', '?x=1', 'GET'), null);
  assert.equal(backendCachedRouteFor('/api/v1/data/query', '', 'GET'), null);
  assert.equal(backendCachedRouteFor('/api/v1/data/catalog', '', 'POST'), null);
});

test('pool rankings: only the known mainnet windows are cached, under one key each', () => {
  const upstream = new URL('http://127.0.0.1:3400');
  const path = '/api/v1/dogecoin/mining/pools';
  const route = chainPoolsRouteFor(path, '?window=1w&network=mainnet', 'GET', upstream);
  assert.equal(route.path, `${path}?network=mainnet&window=1w`);
  assert.equal(route.upstream, upstream);
  assert.equal(chainPoolsRouteFor(path, '', 'GET', upstream).path, route.path);
  assert.equal(chainPoolsRouteFor(path, '?window=9y', 'GET', upstream), null);
  assert.equal(chainPoolsRouteFor(path, '?network=testnet', 'GET', upstream), null);
  assert.equal(chainPoolsRouteFor('/api/v1/dogecoin/mining/summary', '', 'GET', upstream), null);
  assert.equal(chainPoolsRouteFor(path, '', 'POST', upstream), null);
});

test('inscription and rune records: kept only when the index answered', async () => {
  clearHubDataCache();
  const id = `${'a'.repeat(64)}i0`;
  const path = `/api/v1/universe/inscriptions/${id}`;
  const scope = '?chain=bitcoin&network=mainnet';
  const upstream = new URL('http://127.0.0.1:3400');
  assert.equal(ordRecordRouteFor(path, scope, 'GET', upstream).path, path + scope);
  assert.equal(ordRecordRouteFor(path, '', 'GET', upstream).path, path + scope);
  assert.ok(ordRecordRouteFor('/api/v1/universe/runes/UNCOMMON%E2%80%A2GOODS', scope, 'GET', upstream));
  assert.equal(ordRecordRouteFor(path, '?chain=bitcoin&network=testnet', 'GET', upstream), null);
  assert.equal(ordRecordRouteFor(`${path}/preview`, scope, 'GET', upstream), null);
  assert.equal(ordRecordRouteFor(path, scope, 'POST', upstream), null);
  const up = await hubUpstream((n) => [200, JSON.stringify({ status: n === 1 ? 'unavailable' : 'ok', n })]);
  try {
    const route = ordRecordRouteFor(path, scope, 'GET', up.upstream);
    const states = [];
    for (let i = 0; i < 3; i++) {
      const out = recorder();
      await serveHubData({ method: 'GET' }, out, route, () => 1_000_000);
      states.push(out.headers['x-hub-cache']);
    }
    assert.deepEqual(states, ['miss', 'miss', 'fresh']);
  } finally {
    clearHubDataCache();
    up.close();
  }
});

test('data catalog: served from memory inside its window and refreshed after it', async () => {
  clearHubDataCache();
  const up = await hubUpstream((n) => [200, JSON.stringify({ n })]);
  try {
    let clock = 1_000_000;
    const now = () => clock;
    const route = { ...backendCachedRouteFor('/api/v1/data/catalog', '', 'GET'), upstream: up.upstream };
    const first = recorder();
    await serveHubData({ method: 'GET' }, first, route, now);
    assert.equal(first.headers['x-hub-cache'], 'miss');
    assert.equal(first.headers['cache-control'], 'public, max-age=15');
    clock += 10_000;
    const second = recorder();
    await serveHubData({ method: 'GET' }, second, route, now);
    assert.equal(second.headers['x-hub-cache'], 'fresh');
    assert.equal(up.reads(), 1);
    clock += 60_000;
    const third = recorder();
    await serveHubData({ method: 'GET' }, third, route, now);
    assert.equal(third.headers['x-hub-cache'], 'stale');
    clock += 400_000;
    const fourth = recorder();
    await serveHubData({ method: 'GET' }, fourth, route, now);
    assert.equal(fourth.headers['x-hub-cache'], 'miss');
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

const BLOCK_HASH = '00000000000000000000a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6';

test('block pages: only hash-named transaction pages on 25-item boundaries are cached', () => {
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}/txs`), `/api/block/${BLOCK_HASH}/txs`);
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}/txs/50`), `/api/block/${BLOCK_HASH}/txs/50`);
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}/txs/10`), `/api/block/${BLOCK_HASH}/txs/10`);
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}/txids`), `/api/block/${BLOCK_HASH}/txids`);
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}/txs/7`), null);
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}/txs`, '?x=1'), null);
  assert.equal(immutableApiKeyFor('/api/block/980000/txs'), null);
  assert.equal(immutableApiKeyFor(`/api/block/${BLOCK_HASH}`), null);
  assert.equal(immutableApiKeyFor(`/api/v1/block/${BLOCK_HASH}/txs`), null);
  assert.equal(immutableApiKeyFor(`/testnet/api/block/${BLOCK_HASH}/txs`), null);
});

test('block pages: a confirmed page is read once and kept; failures are never kept', async () => {
  clearImmutableApiCache();
  const up = await hubUpstream((n) => [n === 1 ? 503 : 200, JSON.stringify([{ n }])]);
  try {
    const key = `/api/block/${BLOCK_HASH}/txs/0`;
    const route = { upstream: up.upstream, path: `/api/v1/block/${BLOCK_HASH}/txs/0` };
    const failed = recorder();
    await serveImmutableApi({ method: 'GET' }, failed, key, route);
    assert.equal(failed.status, 503);
    assert.equal(failed.headers['cache-control'], 'no-store');

    const first = recorder();
    const second = recorder();
    await Promise.all([
      serveImmutableApi({ method: 'GET' }, first, key, route),
      serveImmutableApi({ method: 'GET' }, second, key, route),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(up.reads(), 2);

    const third = recorder();
    await serveImmutableApi({ method: 'GET' }, third, key, route);
    assert.equal(third.headers['x-api-cache'], 'hit');
    assert.equal(JSON.parse(third.body)[0].n, 2);
    assert.equal(up.reads(), 2);

    const head = recorder();
    await serveImmutableApi({ method: 'HEAD' }, head, key, route);
    assert.equal(head.status, 200);
    assert.equal(head.body, undefined);
  } finally {
    clearImmutableApiCache();
    await up.close();
  }
});

test('hub data: warm reads are saved and served at once after a restart, stale ones dropped', async () => {
  const { mkdtempSync, writeFileSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'hub-cache-'));
  try {
    clearHubDataCache();
    const clock = 10_000_000;
    const now = () => clock;
    const hub = process.env.UNIVERSE_GATEWAY_HUB || 'https://api.bitcoinuniverse.io';
    const file = join(dir, 'hub-cache.json');
    const body = (n) => Buffer.from(JSON.stringify({ n })).toString('base64');
    writeFileSync(file, JSON.stringify({ v: 1, upstream: new URL(hub).href, rows: [
      { path: '/runes/market?duration=7d', type: 'application/json', at: clock - 120_000, askedAt: clock - 120_000, body: body(7) },
      { path: '/old', type: 'application/json', at: clock - 7 * 60 * 60_000, askedAt: clock, body: body(1) },
      { path: 'no-slash', type: 'application/json', at: clock, askedAt: clock, body: body(2) },
    ] }));
    assert.equal(loadHubCache(file, now), 1, 'only the read still inside its stale window loads');

    // Served from the saved copy without waiting on the upstream (unreachable here).
    const res = recorder();
    await serveHubData({ method: 'GET' }, res, { upstream: 'http://127.0.0.1:9', path: '/runes/market?duration=7d', hub: 'data' }, now);
    assert.equal(res.status, 200);
    assert.equal(res.headers['x-hub-cache'], 'stale');
    assert.equal(JSON.parse(res.body).n, 7);

    clearHubDataCache();
    loadHubCache(file, now);
    const again = join(dir, 'again.json');
    assert.equal(saveHubCache(again), 1);
    assert.equal(JSON.parse(readFileSync(again, 'utf8')).rows[0].path, '/runes/market?duration=7d');
    assert.equal(loadHubCache(join(dir, 'missing.json'), now), 0);
    writeFileSync(join(dir, 'other.json'), JSON.stringify({ v: 1, upstream: 'https://elsewhere.invalid/', rows: [] }));
    assert.equal(loadHubCache(join(dir, 'other.json'), now), 0);
  } finally {
    clearHubDataCache();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hub data: incomplete Ordinals snapshots cannot replace a complete catalog', async () => {
  clearHubDataCache();
  const good = { data: { revision: 'abc', complete: true, collectionCount: 1, readyCollectionCount: 1,
    collections: [{ collectionId: 'one', state: 'ready' }] } };
  const bad = { data: { revision: '', complete: false, collections: [], collectionCount: 0, readyCollectionCount: 0 } };
  let value = bad;
  const up = await hubUpstream(() => [200, JSON.stringify(value)]);
  const route = { upstream: up.upstream, path: '/collection-cache/catalog/ordinals', hub: 'data' };
  const read = async t => {
    const res = recorder();
    await serveHubData({ method: 'GET' }, res, route, () => t);
    return res;
  };
  try {
    assert.equal((await read(100)).status, 502);
    value = good;
    assert.deepEqual(JSON.parse((await read(200)).body), good);
    value = bad;
    await warmHubData(() => 120000);
    assert.deepEqual(JSON.parse((await read(86400000)).body), good);
    await warmHubData(() => 86400000);
    value = { data: { ...good.data, revision: 'new' } };
    await warmHubData(() => 86400001);
    assert.deepEqual(JSON.parse((await read(86400002)).body), value);
  } finally {
    clearHubDataCache();
    await up.close();
  }
});

test('hub data: restore only complete Ordinals snapshots across a prolonged outage', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'catalog-cache-'));
  try {
    clearHubDataCache();
    const file = join(dir, 'hub-cache.json');
    const upstream = new URL(process.env.UNIVERSE_GATEWAY_HUB || 'https://api.bitcoinuniverse.io').href;
    const path = '/collection-cache/catalog/ordinals';
    const now = () => 86400000;
    const write = data => writeFileSync(file, JSON.stringify({ v: 1, upstream, rows: [
      { path, at: 1000, body: Buffer.from(JSON.stringify({ data })).toString('base64') },
    ] }));
    write({ complete: false, collections: [] });
    assert.equal(loadHubCache(file, now), 0);
    const good = { revision: 'r', complete: true, collectionCount: 1, readyCollectionCount: 1,
      collections: [{ collectionId: 'one', state: 'ready' }] };
    write({ ...good, collectionCount: 2 });
    assert.equal(loadHubCache(file, now), 0);
    write(good);
    assert.equal(loadHubCache(file, now), 1);
    const res = recorder();
    await serveHubData({ method: 'GET' }, res, { upstream: 'http://127.0.0.1:9', path, hub: 'data' }, now);
    assert.deepEqual(JSON.parse(res.body).data, good);
    assert.equal(res.headers['x-hub-cache'], 'stale');
  } finally {
    clearHubDataCache();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a reader waits at most 11 seconds for a restarting upstream, however late the timers run', async () => {
  const { restartRetryDelay } = await import('./gateway.mjs');
  const heldFor = (late) => {
    let waited = 0;
    let tries = 0;
    for (let delay; (delay = restartRetryDelay(tries, waited)) !== null; tries += 1) waited += delay + late;
    return { waited, tries };
  };
  assert.deepEqual(heldFor(0), { waited: 10_750, tries: 7 });
  // Each round two seconds late took 24.75 s when only the planned waits counted.
  const busy = heldFor(2_000);
  assert.ok(busy.waited <= 13_000, `held for ${busy.waited}ms`);
  assert.equal(restartRetryDelay(3, 10_400), 600, 'the last wait ends at the limit');
  assert.equal(restartRetryDelay(1, 11_000), null);
});
