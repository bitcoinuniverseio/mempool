import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { allowed, createBridge } from './read-bridge.mjs';

const TX = 'ab'.repeat(32);
const listen = async server => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port; };
const close = server => new Promise(done => { server.close(done); server.closeAllConnections(); });

async function pair(t, handler) {
  const backend = http.createServer(handler); const backendPort = await listen(backend);
  const bridge = createBridge({ backendPort }); const port = await listen(bridge);
  t.after(async () => { await close(bridge); await close(backend); });
  return { url: `http://127.0.0.1:${port}`, port };
}

test('lets through reads that need no database, and sends', () => {
  for (const path of ['fees/recommended', 'node/overview', 'blocks/tip/height', 'block-height/969052', `block/${TX}/txs/25`,
    `tx/${TX}`, `tx/${TX}/status`, 'address/bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq/utxo', `txs/outspends?txids=${TX}`,
    'replacements', 'fullrbf/replacements', `tx/${TX}/rbf`, `tx/${TX}/cached`]) {
    assert.equal(allowed('GET', `/api/v1/${path}`), true, path);
  }
  for (const path of ['tx', 'txs/package', 'txs/test']) assert.equal(allowed('POST', `/api/v1/${path}`), true, path);
});

test('refuses what the database would have to answer or keep', () => {
  for (const path of ['mining/pools/1w', 'statistics/2h', `block/${TX}/audit-summary`, `cpfp/${TX}`,
    'watchlists', 'intelligence/timestamps', 'blocks', 'init-data', 'fees/recommended/../../watchlists', 'tx/short', '']) {
    assert.equal(allowed('GET', `/api/v1/${path}`), false, path);
  }
  assert.equal(allowed('GET', '/api/internal/anything'), false);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(allowed(method, '/api/v1/watchlists'), false, method);
  assert.equal(allowed('DELETE', `/api/v1/tx/${TX}`), false);
});

test('a refused write never reaches the backend and says that nothing was saved', async t => {
  let calls = 0; const { url } = await pair(t, (_request, response) => { calls++; response.end('{}'); });
  const answer = await fetch(`${url}/api/v1/watchlists`, { method: 'POST', body: 'x'.repeat(200_000) });
  assert.equal(answer.status, 503); assert.equal(answer.headers.get('retry-after'), '120'); assert.equal(answer.headers.get('cache-control'), 'no-store');
  assert.match((await answer.json()).error, /Nothing was saved/); assert.equal(calls, 0);
});

test('passes status, headers and body on unchanged, both ways', async t => {
  const { url } = await pair(t, async (request, response) => {
    let body = ''; for await (const part of request) body += part;
    response.writeHead(request.method === 'POST' ? 400 : 404, { 'x-universe-source': 'confirmed-index' }); response.end(`${request.url} ${body}`);
  });
  const read = await fetch(`${url}/api/v1/tx/${TX}?a=1`);
  assert.deepEqual([read.status, read.headers.get('x-universe-source'), await read.text()], [404, 'confirmed-index', `/api/v1/tx/${TX}?a=1 `]);
  const sent = await fetch(`${url}/api/v1/tx`, { method: 'POST', body: '0200' });
  assert.deepEqual([sent.status, await sent.text()], [400, '/api/v1/tx 0200']);
});

test('a send that breaks off is unclear, is not sent twice, and never reads as refused', async t => {
  let calls = 0; const { url } = await pair(t, request => { calls++; request.resume(); request.on('end', () => request.socket.destroy()); });
  const sent = await fetch(`${url}/api/v1/tx`, { method: 'POST', body: '0200' }); const { error } = await sent.json();
  assert.equal(sent.status, 503); assert.equal(calls, 1); assert.match(error, /before you pay again/); assert.doesNotMatch(error, /known|already|refused|not sent/i);
  assert.equal((await fetch(`${url}/api/v1/fees/recommended`)).status, 502); assert.equal(calls, 2);
});

test('a reader who leaves ends the request behind the bridge', async t => {
  let ended; const gone = new Promise(done => { ended = done; });
  const { url } = await pair(t, (_request, response) => { response.on('close', ended); });
  const abort = new AbortController(); const read = fetch(`${url}/api/v1/mempool/txids`, { signal: abort.signal }).catch(() => 'left');
  setTimeout(() => abort.abort(), 100); assert.equal(await read, 'left'); await gone;
});

test('the live socket is refused, not left hanging', async t => {
  const { port } = await pair(t, () => assert.fail('must not reach the backend'));
  const socket = net.connect(port, '127.0.0.1'); let text = '';
  socket.on('data', part => { text += part; });
  socket.write('GET /api/v1/ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  await once(socket, 'close'); assert.match(text, /^HTTP\/1\.1 503 /);
});

/** The bridge with both backends. `primary` may be null: nobody listens on its port. */
async function trio(t, second, primary) {
  const servers = [http.createServer(second), http.createServer(primary ?? (() => {}))];
  const [backendPort, primaryPort] = [await listen(servers[0]), await listen(servers[1])];
  if (!primary) await close(servers.pop());
  const bridge = createBridge({ backendPort, primaryPort }); servers.unshift(bridge); const port = await listen(bridge);
  t.after(async () => { for (const server of servers) await close(server); });
  return { url: `http://127.0.0.1:${port}`, port, primary: servers[2] };
}

test('the real backend gets what needs the database; listed reads and sends stay with the second one', async t => {
  const { url } = await trio(t, (_request, response) => response.end('second'), (request, response) => response.end(`real ${request.method}`));
  const text = async (path, method = 'GET') => (await fetch(`${url}/api/v1/${path}`, { method })).text();
  assert.deepEqual([await text('watchlists'), await text('watchlists', 'POST'), await text('blocks'), await text('mining/pools/1w')], ['real GET', 'real POST', 'real GET', 'real GET']);
  assert.deepEqual([await text('fees/recommended'), await text(`tx/${TX}/rbf`), await text('replacements'), await text('tx', 'POST')], ['second', 'second', 'second', 'second']);
});

test('while the real backend is down, only what needs it is limited, and nothing was saved', async t => {
  const { url, port } = await trio(t, (_request, response) => response.end('second'), null);
  assert.equal(await (await fetch(`${url}/api/v1/fees/recommended`)).text(), 'second');
  for (const method of ['GET', 'POST', 'DELETE']) {
    const answer = await fetch(`${url}/api/v1/watchlists`, { method });
    assert.equal(answer.status, 503, method); assert.equal(answer.headers.get('retry-after'), '120'); assert.match((await answer.json()).error, /Nothing was saved/);
  }
  const socket = net.connect(port, '127.0.0.1'); let text = ''; socket.on('data', part => { text += part; });
  socket.write('GET /api/v1/ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  await once(socket, 'close'); assert.match(text, /^HTTP\/1\.1 503 /);
});

test('a write that breaks off at the real backend is unclear, never "nothing was saved", and is not repeated', async t => {
  let calls = 0;
  const { url } = await trio(t, () => assert.fail('must not be moved to the second backend'), request => { calls++; request.resume(); request.on('end', () => request.socket.destroy()); });
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const answer = await fetch(`${url}/api/v1/watchlists/1`, { method, body: '{}' }); const { error } = await answer.json();
    assert.equal(answer.status, 503); assert.match(error, /Check whether it was saved/); assert.doesNotMatch(error, /Nothing was saved/);
  }
  assert.equal(calls, 3);
});

test('the live socket runs through to the real backend, both ways, and closes with it', async t => {
  const { port, primary } = await trio(t, () => {}, () => {}); let asked; let behind;
  primary.on('upgrade', (request, socket) => {
    asked = [request.url, request.headers['sec-websocket-key']]; behind = socket;
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'); socket.on('data', part => socket.write(`echo ${part}`));
  });
  const socket = net.connect(port, '127.0.0.1'); let text = ''; const until = async wanted => { while (!text.includes(wanted)) await once(socket, 'data'); };
  socket.on('data', part => { text += part; });
  socket.write('GET /api/v1/ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: abc\r\n\r\n');
  await until('101 Switching'); socket.write('hello'); await until('echo hello');
  assert.deepEqual(asked, ['/api/v1/ws', 'abc']);
  behind.destroy(); await once(socket, 'close');
});
