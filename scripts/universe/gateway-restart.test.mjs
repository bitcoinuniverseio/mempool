import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

/**
 * A release restarts the backend and the overlay, and they take a few seconds
 * to listen again. The gateway used to answer 502 the instant the connection
 * was refused, so every request in that window became a visible failure and the
 * production monitor recorded the deploy as an outage.
 *
 * These start the real gateway against an upstream that is not listening, and
 * check that a request waits for it to come back rather than failing, while an
 * upstream that is genuinely gone is still reported promptly.
 */

const HERE = dirname(fileURLToPath(import.meta.url));
const GATEWAY = join(HERE, 'gateway.mjs');
const ROOT = join(HERE, '..', '..', 'frontend', 'dist', 'mempool', 'browser');

// The gateway stops after 11 s; gateway.test.mjs checks that number without a
// clock. This one also counts what a busy runner adds before and after.
const HELD_MS = 20_000;

// Each test takes its own pair of ports, and asks the operating system for
// them rather than counting from a fixed base.
//
// Sharing ports let a gateway from a finished test still be listening when the
// next one started, and the next test then measured the wrong process. Counting
// from 8794 has the same fault against anything outside this file: the test
// asserts that nothing is listening on the upstream port, on a port it never
// owned. On a runner where something else holds 8795 the connection is accepted
// and then never answered, so instead of the instant ECONNREFUSED the gateway
// retries on, the request waits. That is what happened on universe-runner-07:
// the same assertion that takes six seconds locally gave up after 106 seconds.
//
// The visual matrix in this repository learned this already, and its workflow
// step says so: a fixed port once had it measuring another job's build. Moving
// this job onto the shared runner pool turned a rare collision into a likely
// one, which is a good change finding an old fault rather than causing one.
function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  return new Promise((resolve, reject) => {
    server.once('listening', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.once('error', reject);
  });
}

async function reservePorts() {
  const [gatewayPort, upstreamPort] = await Promise.all([freePort(), freePort()]);
  return { gatewayPort, upstreamPort };
}

/**
 * Refuse to measure a port this test does not own.
 *
 * "An upstream that is genuinely gone" is only a true premise if nothing is
 * listening. If something is, the test is timing a stranger's service and
 * whatever it concludes is about them.
 */
async function assertNothingIsListening(port) {
  const refused = await new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    const done = (answer) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(2_000);
    socket.once('connect', () => done(false));
    socket.once('timeout', () => done(false));
    socket.once('error', (error) => done(error.code === 'ECONNREFUSED'));
  });
  assert.ok(
    refused,
    `port ${port} is not free: something answered or hung, so this test would be measuring it rather than the gateway`,
  );
}

function startGateway({ gatewayPort, upstreamPort, esploraPort, secure = false }) {
  const child = spawn(process.execPath, [GATEWAY], {
    env: {
      ...process.env,
      UNIVERSE_GATEWAY_NO_LISTEN: '0',
      NODE_USE_ENV_PROXY: '0',
      UNIVERSE_GATEWAY_WARM_TIP: '0',
      UNIVERSE_GATEWAY_HOST: '127.0.0.1',
      UNIVERSE_GATEWAY_PORT: String(gatewayPort),
      UNIVERSE_GATEWAY_BACKEND: `${secure ? 'https' : 'http'}://127.0.0.1:${upstreamPort}`,
      ...(secure ? { NODE_EXTRA_CA_CERTS: join(HERE, '../../backend/src/api/intelligence/identity/__fixtures__/webhook-receiver.crt') } : {}),
      UNIVERSE_GATEWAY_OVERLAY: `http://127.0.0.1:${upstreamPort}`,
      ...(esploraPort ? { UNIVERSE_GATEWAY_ESPLORA: `http://127.0.0.1:${esploraPort}` } : {}),
      UNIVERSE_GATEWAY_ROOT: ROOT,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.ready = new Promise((resolve, reject) => {
    let errors = '';
    const deadline = setTimeout(() => reject(Error(`gateway startup timeout: ${errors}`)), 60_000);
    child.stderr.on('data', chunk => { errors = (errors + String(chunk)).slice(-2000); });
    child.once('exit', code => { clearTimeout(deadline); reject(Error(`gateway exited ${code}: ${errors}`)); });
    child.stdout.on('data', chunk => {
      if (String(chunk).includes('gateway listening')) { clearTimeout(deadline); resolve(); }
    });
  });
  return child;
}

async function streamingGateway(t, handler, secure = false) {
  const ports = await reservePorts();
  const upstream = secure ? https.createServer({
    key: readFileSync(join(HERE, '../../backend/src/api/intelligence/identity/__fixtures__/webhook-receiver.key')),
    cert: readFileSync(join(HERE, '../../backend/src/api/intelligence/identity/__fixtures__/webhook-receiver.crt')),
  }, handler) : http.createServer(handler);
  await new Promise(resolve => upstream.listen(ports.upstreamPort, '127.0.0.1', resolve));
  t.after(() => { upstream.closeAllConnections(); return new Promise(resolve => upstream.close(resolve)); });
  const gateway = startGateway({ ...ports, secure });
  t.after(() => new Promise(resolve => {
    if (gateway.exitCode !== null) return resolve();
    gateway.once('exit', resolve);
    gateway.kill();
  }));
  await gateway.ready;
  return Object.assign(ports, { gateway });
}

for (const secure of [false, true]) {
  test(`${secure ? 'HTTPS' : 'HTTP'} partial bodies terminate promptly without replay and leave the gateway serving`, async t => {
    let calls = 0;
    const ports = await streamingGateway(t, (request, response) => {
      calls++;
      if (request.url === '/api/v1/complete') return response.end('{"ok":true}');
      response.writeHead(200, { 'content-type': 'application/json', 'content-length': '1000' });
      response.write('{"partial":');
      setTimeout(() => response.destroy(), 40);
    }, secure);
    const started = Date.now();
    const result = await new Promise(resolve => {
      const request = http.get({ host: '127.0.0.1', port: ports.gatewayPort, path: '/api/v1/partial', agent: false }, response => {
        let body = '';
        response.on('data', chunk => { body += chunk; });
        response.on('end', () => resolve({ event: 'end', body }));
        response.on('error', error => resolve({ event: 'error', code: error.code, body }));
      });
      request.on('error', error => resolve({ event: 'request-error', code: error.code }));
      request.setTimeout(2000, () => request.destroy(new Error('client observation timeout')));
    });
    assert.notEqual(result.event, 'end', 'truncated JSON must not become successful completion');
    assert.equal(result.code, 'ECONNRESET');
    assert.ok(Date.now() - started < 1500, 'upstream close must settle before the client timeout');
    assert.equal(calls, 1, 'partial responses must never be replayed');
    const response = await fetch(`http://127.0.0.1:${ports.gatewayPort}/api/v1/complete`, { signal: AbortSignal.timeout(3000) });
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(calls, 2);
  });
}

/** One raw request, so nothing decodes the answer on the way. */
function rawGet(port, path, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, path, headers, method, agent: false }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on('error', reject);
    });
    request.on('error', reject);
    request.setTimeout(3000, () => request.destroy(new Error('client observation timeout')));
    request.end();
  });
}

test('large answers travel compressed, unchanged, and everything else as it came', async t => {
  const large = Buffer.from(JSON.stringify({ findings: Array.from({ length: 5_000 }, (_, i) => ({ height: i, state: 'observed' })) }));
  const small = Buffer.from('{"ok":true}');
  const answers = {
    '/api/v1/large': [200, { 'content-type': 'application/json; charset=utf-8', etag: '"one"', vary: 'Origin' }, large],
    '/api/v1/small': [200, { 'content-type': 'application/json' }, small],
    '/api/v1/picture': [200, { 'content-type': 'image/png' }, large],
    '/api/v1/done': [200, { 'content-type': 'application/json', 'content-encoding': 'br' }, large],
    '/api/v1/part': [206, { 'content-type': 'application/json', 'content-range': 'bytes 0-9/10' }, large],
    '/api/v1/failed': [503, { 'content-type': 'application/json' }, large],
  };
  const ports = await streamingGateway(t, (request, response) => {
    if (request.url === '/api/v1/stream') {
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      return response.end(large);
    }
    const [status, headers, body] = answers[request.url];
    response.writeHead(status, { ...headers, 'content-length': String(body.length) });
    response.end(request.method === 'HEAD' ? undefined : body);
  });
  const get = (path, encoding, method) => rawGet(ports.gatewayPort, path, encoding ? { 'accept-encoding': encoding } : {}, method);

  const packed = await get('/api/v1/large', 'gzip, deflate, br, zstd');
  assert.equal(packed.headers['content-encoding'], 'gzip');
  assert.equal(packed.headers['content-length'], undefined);
  assert.equal(packed.headers.vary, 'Origin, Accept-Encoding');
  assert.equal(packed.headers.etag, 'W/"one"');
  assert.ok(packed.body.length < large.length / 5, `sent ${packed.body.length} of ${large.length} bytes`);
  assert.deepEqual(gunzipSync(packed.body), large);

  for (const [path, encoding, method] of [
    ['/api/v1/large', undefined], ['/api/v1/large', 'br'], ['/api/v1/large', 'gzip;q=0, br'], ['/api/v1/large', 'gzip', 'HEAD'],
    ['/api/v1/small', 'gzip'], ['/api/v1/picture', 'gzip'], ['/api/v1/done', 'gzip'], ['/api/v1/part', 'gzip'],
    ['/api/v1/failed', 'gzip'], ['/api/v1/stream', 'gzip'],
  ]) {
    const plain = await get(path, encoding, method);
    const [status, headers, body] = answers[path] ?? [200, {}, large];
    assert.equal(plain.status, status, path);
    assert.equal(plain.headers['content-encoding'], headers['content-encoding'], `${path} ${encoding} ${method}`);
    assert.deepEqual(plain.body, method === 'HEAD' ? Buffer.alloc(0) : body, path);
  }
});

test('a compressed answer that is cut off is a broken transfer, never a shorter answer', async t => {
  let calls = 0;
  const ports = await streamingGateway(t, (request, response) => {
    calls++;
    response.writeHead(200, { 'content-type': 'application/json', 'content-length': '5000000' });
    response.write(`{"rows":[${'1234567,'.repeat(100_000)}`);
    setTimeout(() => response.destroy(), 40);
  });
  const started = Date.now();
  await assert.rejects(rawGet(ports.gatewayPort, '/api/v1/cut', { 'accept-encoding': 'gzip' }), { code: 'ECONNRESET' });
  assert.ok(Date.now() - started < 1500, 'the cut must reach the reader before its own timeout');
  assert.equal(calls, 1);
});

test('a reader who leaves a compressed answer closes the upstream and the gateway keeps serving', async t => {
  let observedClose;
  const closed = new Promise(resolve => { observedClose = resolve; });
  const ports = await streamingGateway(t, (request, response) => {
    if (request.url === '/api/v1/complete') return response.end('{"ok":true}');
    response.writeHead(200, { 'content-type': 'application/json', 'content-length': '50000000' });
    response.write(Buffer.alloc(2_000_000, 'a'));
    response.once('close', observedClose);
  });
  const request = http.get({ host: '127.0.0.1', port: ports.gatewayPort, path: '/api/v1/leave', headers: { 'accept-encoding': 'gzip' } });
  request.on('error', () => {});
  await new Promise(resolve => request.once('response', resolve));
  request.destroy();
  await Promise.race([closed, sleep(1500).then(() => { throw Error('upstream body was not cancelled'); })]);
  assert.equal((await rawGet(ports.gatewayPort, '/api/v1/complete')).body.toString(), '{"ok":true}');
});

test('client cancellation closes an active body and never replays a write', async t => {
  let calls = 0;
  let observedClose;
  const closed = new Promise(resolve => { observedClose = resolve; });
  const ports = await streamingGateway(t, (request, response) => {
    calls++;
    request.resume();
    response.writeHead(200, { 'content-type': 'application/json' });
    response.write('{"pending":');
    response.once('close', observedClose);
  });
  const request = http.request({ host: '127.0.0.1', port: ports.gatewayPort, path: '/api/v1/write', method: 'POST' });
  request.on('error', () => {});
  request.end('public test body');
  await new Promise(resolve => request.once('response', response => {
    response.once('data', () => { response.destroy(); request.destroy(); resolve(); });
  }));
  await Promise.race([closed, sleep(1500).then(() => { throw Error('upstream body was not cancelled'); })]);
  assert.equal(calls, 1);
});

test('a downstream cancelled before upstream headers closes the upstream socket', async t => {
  let observedRequest;
  let observedClose;
  const seen = new Promise(resolve => { observedRequest = resolve; });
  const closed = new Promise(resolve => { observedClose = resolve; });
  const ports = await streamingGateway(t, (_request, response) => {
    observedRequest();
    response.once('close', observedClose);
  });
  const request = http.get({ host: '127.0.0.1', port: ports.gatewayPort, path: '/api/v1/wait' });
  request.on('error', () => {});
  await seen;
  request.destroy();
  await Promise.race([closed, sleep(1500).then(() => { throw Error('upstream request was not cancelled'); })]);
});

function ask(gatewayPort, path = '/api/v1/backend-info') {
  return new Promise((resolve) => {
    const started = Date.now();
    http
      .get({ host: '127.0.0.1', port: gatewayPort, path }, (response) => {
        response.resume();
        response.on('end', () => resolve({ status: response.statusCode, ms: Date.now() - started }));
      })
      .on('error', (error) => resolve({ status: 0, error: error.code, ms: Date.now() - started }));
  });
}

test('API redirects cannot send a client or request body to another authority', async (t) => {
  const ports = await reservePorts();
  let redirectedRequests = 0;
  const redirectTarget = http.createServer((_request, response) => { redirectedRequests++; response.end('unowned answer'); });
  await new Promise(resolve => redirectTarget.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => redirectTarget.close(resolve)));
  const upstream = http.createServer((request, response) => {
    const code = Number(new URL(request.url, 'http://local').searchParams.get('status'));
    request.resume();
    response.writeHead(code, { Location: `http://127.0.0.1:${redirectTarget.address().port}/substitute` });
    response.end();
  });
  await new Promise(resolve => upstream.listen(ports.upstreamPort, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => upstream.close(resolve)));
  const gateway = startGateway(ports);
  t.after(() => new Promise(resolve => { if (gateway.exitCode !== null) return resolve(); gateway.once('exit', resolve); gateway.kill(); }));
  await gateway.ready;
  for (const status of [301,302,303,307,308]) {
    const response = await fetch(`http://127.0.0.1:${ports.gatewayPort}/api/v1/test?status=${status}`, {
      method: 'POST', body: 'public-test-payload', redirect: 'follow', signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('location'), null);
    assert.deepEqual(await response.json(), { error: 'upstream-redirect-refused' });
  }
  assert.equal(redirectedRequests, 0);
});

test('a request waits for an upstream that is restarting, rather than failing', async (t) => {
  const ports = await reservePorts();
  const gateway = startGateway(ports);
  t.after(() => gateway.kill());
  await gateway.ready;

  // Nothing is listening yet, exactly as during a restart.
  const inFlight = ask(ports.gatewayPort);
  await sleep(1000);

  const upstream = http.createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"ok":true}');
  });
  await new Promise((resolve) => upstream.listen(ports.upstreamPort, '127.0.0.1', resolve));
  t.after(() => upstream.close());

  const bridged = await inFlight;
  assert.equal(bridged.status, 200, 'a restart should be bridged, not reported as a failure');
});

test('an upstream that is genuinely gone is still reported, and promptly', async (t) => {
  const ports = await reservePorts();
  await assertNothingIsListening(ports.upstreamPort);
  const gateway = startGateway(ports);
  t.after(() => gateway.kill());
  await gateway.ready;

  const dead = await ask(ports.gatewayPort);
  assert.equal(dead.status, 502, 'a dead upstream must be a gateway failure, never an empty success');
  // Bounded well inside the page's own request budget, so the interface still
  // reaches a terminal state quickly.
  assert.ok(dead.ms < HELD_MS, `gave up after ${dead.ms}ms, which is too long to hold a reader`);
});

test('a reader who leaves mid-retry does not take the gateway down', async (t) => {
  // This crashed the gateway in CI. With no upstream listening, a request
  // enters the retry loop; the client then goes away, and the write that
  // follows throws from a timer callback where there is no request to fail.
  const ports = await reservePorts();
  const gateway = startGateway(ports);
  t.after(() => gateway.kill());
  await gateway.ready;

  for (let i = 0; i < 6; i++) {
    const request = http.get({ host: '127.0.0.1', port: ports.gatewayPort, path: '/api/v1/backend-info' });
    request.on('error', () => undefined);
    // Abandon the request while it is still waiting on a refused upstream.
    await sleep(300);
    request.destroy();
  }

  // Long enough for every abandoned retry to have fired.
  await sleep(6000);

  const stillServing = await ask(ports.gatewayPort, '/');
  assert.notEqual(stillServing.status, 0, 'the gateway died while serving abandoned requests');
});

/**
 * The address index restarts too, and it is a separate process from the two
 * above with its own reasons to go away: a rebuild, a compaction that ran the
 * volume low, the disk guard stopping it.
 *
 * What must not happen while it is down is the rest of the site going with it.
 * The address page is allowed to say it cannot answer right now; a block page,
 * a transaction page, and the frontend itself are not, because none of them
 * reads that index. A gateway that treated one dead upstream as a dead origin
 * would turn a bounded degradation into an outage.
 */
test('an index restart is bridged, and only address traffic waits for it', async (t) => {
  const ports = await reservePorts();
  const esploraPort = await freePort();
  await assertNothingIsListening(esploraPort);

  const backend = http.createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"gitCommit":"abc1234"}');
  });
  await new Promise((resolve) => backend.listen(ports.upstreamPort, '127.0.0.1', resolve));
  t.after(() => backend.close());

  const gateway = startGateway({ ...ports, esploraPort });
  t.after(() => gateway.kill());
  await gateway.ready;

  // The index is down. An address request enters the retry loop.
  const address = ask(ports.gatewayPort, '/api/address/1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3');

  // Everything that does not read the index keeps working while it waits.
  const backendInfo = await ask(ports.gatewayPort, '/api/v1/backend-info');
  assert.equal(backendInfo.status, 200, 'a down index must not take the explorer backend with it');
  const document = await ask(ports.gatewayPort, '/');
  assert.ok(document.status === 200 || document.status === 503, 'the frontend must still be served');

  // The index comes back, and the waiting request is answered rather than failed.
  const index = http.createServer((request, response) => {
    assert.equal(request.url, '/address/1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3', 'the /api prefix must be stripped');
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"address":"1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3"}');
  });
  await new Promise((resolve) => index.listen(esploraPort, '127.0.0.1', resolve));
  t.after(() => index.close());

  const bridged = await address;
  assert.equal(bridged.status, 200, 'an index restart should be bridged, not reported as a failure');
});

test('an index that is genuinely gone is reported as unavailable, not as an empty address', async (t) => {
  const ports = await reservePorts();
  const esploraPort = await freePort();
  await assertNothingIsListening(esploraPort);

  const gateway = startGateway({ ...ports, esploraPort });
  t.after(() => gateway.kill());
  await gateway.ready;

  const dead = await ask(ports.gatewayPort, '/api/address/1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3');
  // Never 200 with an empty body. An address page that renders a zero balance
  // because the index is down has told somebody their money is gone.
  assert.equal(dead.status, 502, 'a dead index must be a gateway failure, never an empty success');
  assert.ok(dead.ms < HELD_MS, `gave up after ${dead.ms}ms, which is too long to hold a reader`);
});

test('the index administrative surface is refused rather than proxied', async (t) => {
  const ports = await reservePorts();
  const esploraPort = await freePort();

  let reachedTheIndex = false;
  const index = http.createServer((_, response) => {
    reachedTheIndex = true;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('[]');
  });
  await new Promise((resolve) => index.listen(esploraPort, '127.0.0.1', resolve));
  t.after(() => index.close());

  const gateway = startGateway({ ...ports, esploraPort });
  t.after(() => gateway.kill());
  await gateway.ready;

  const internal = await ask(ports.gatewayPort, '/api/internal/txs');
  assert.equal(internal.status, 404, 'the index administrative routes must not be public');
  assert.equal(reachedTheIndex, false, 'the request must not have reached the index at all');
});

test('a restart lets a slow request finish instead of cutting it at five seconds', async t => {
  const ports = await streamingGateway(t, (request, response) => {
    setTimeout(() => response.end('{"plan":true}'), 6500);
  });
  const answer = fetch(`http://127.0.0.1:${ports.gatewayPort}/api/v1/mempool/bump/slow`, { signal: AbortSignal.timeout(15000) });
  await sleep(300);
  ports.gateway.kill('SIGTERM');
  const response = await answer;
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { plan: true });
});

/*
 * Someone checking a payment must never read an outage as a missing payment.
 * The backend answers 503 while Bitcoin Core cannot be reached and 404 only
 * when Core says the transaction does not exist. These hold the gateway to
 * passing each one on as it is, and to forgetting an outage once it is over.
 */
test('a transaction lookup during an outage is passed on as unavailable and recovers at once', async t => {
  const txid = 'ab'.repeat(32);
  const block = '0'.repeat(64);
  const unavailable = { status: 503, body: { error: 'Transaction is temporarily unavailable' } };
  let answer = unavailable;
  const seen = [];
  const { gatewayPort } = await streamingGateway(t, (request, response) => {
    seen.push(request.url);
    response.writeHead(answer.status, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(answer.body));
  });
  const paths = [`/api/tx/${txid}`, `/api/v1/tx/${txid}`, `/api/tx/${txid}/status`, `/api/v1/block/${block}/txs/0`];
  const read = async path => {
    const response = await fetch(`http://127.0.0.1:${gatewayPort}${path}`, { signal: AbortSignal.timeout(5_000) });
    return { status: response.status, body: await response.json(), caching: response.headers.get('cache-control') ?? '' };
  };

  for (const path of paths) {
    const { status, body, caching } = await read(path);
    assert.equal(status, 503, `${path} must stay an outage`);
    assert.deepEqual(body, unavailable.body);
    assert.doesNotMatch(caching, /max-age=[1-9]|public|immutable/, `${path} must not store an outage`);
  }

  answer = { status: 200, body: { txid, status: { confirmed: true } } };
  for (const path of paths) {
    const { status, body } = await read(path);
    assert.equal(status, 200, `${path} must recover on the next request`);
    assert.deepEqual(body, answer.body);
  }

  answer = { status: 404, body: { error: 'Transaction not found' } };
  assert.deepEqual((await read(paths[0])).status, 404, 'a real absence is still reported');
  assert.equal(seen.length, paths.length * 2 + 1, 'an answered request is never repeated');
});

test('a backend that hangs up on a transaction lookup is an upstream failure, not a missing transaction', async t => {
  const { gatewayPort } = await streamingGateway(t, request => request.socket.destroy());
  const response = await fetch(`http://127.0.0.1:${gatewayPort}/api/tx/${'ab'.repeat(32)}`, { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /not.?found|failed to get/i);
});
