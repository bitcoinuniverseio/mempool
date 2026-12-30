import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const listen = (server) => new Promise((done) => { server.listen(0, '127.0.0.1', () => done(server.address().port)); });
const id = (letter) => `${letter.repeat(64)}i0`;

test('a link to an inscription gets its own picture, and never an empty one', { timeout: 30_000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'universe-gateway-card-'));
  await mkdir(join(root, 'resources/universe/share'), { recursive: true });
  await writeFile(join(root, 'resources/universe/share/explorer.jpg'), 'stock');
  await writeFile(join(root, 'index.html'), '<!doctype html><head><!-- META --><!-- END META --></head>');
  const asked = [];
  const overlay = http.createServer((request, response) => {
    asked.push(request.url);
    if (request.url.includes(id('a'))) return response.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': '3' }).end('art');
    if (request.url.includes(id('b'))) return response.writeHead(415).end();
    if (request.url.includes(id('c'))) return undefined;
    return response.writeHead(502).end();
  });
  const overlayPort = await listen(overlay);
  const probe = http.createServer();
  const port = await listen(probe);
  await new Promise((done) => { probe.close(done); });
  const gateway = spawn(process.execPath, [fileURLToPath(new URL('./gateway.mjs', import.meta.url))], {
    env: { ...process.env, UNIVERSE_GATEWAY_NO_LISTEN: '0', UNIVERSE_GATEWAY_ROOT: root, UNIVERSE_GATEWAY_HOST: '127.0.0.1',
      UNIVERSE_GATEWAY_PORT: String(port), UNIVERSE_GATEWAY_OVERLAY: `http://127.0.0.1:${overlayPort}`,
      UNIVERSE_GATEWAY_OVERLAY_ROUTE_FILE: join(root, 'no-route.json') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const read = async (path) => {
    const answer = await fetch(`http://127.0.0.1:${port}${path}`, { signal: AbortSignal.timeout(12_000) });
    return [answer.status, await answer.text(), answer.headers.get('cache-control')];
  };
  try {
    await new Promise((ready, fail) => {
      gateway.stdout.once('data', ready);
      gateway.once('exit', () => fail(new Error('gateway stopped')));
    });
    assert.deepEqual(await read(`/share/inscription/bitcoin/${id('a')}.jpg`), [200, 'art', 'public, max-age=604800']);
    assert.ok(asked.includes(`/api/v1/universe/inscriptions/${id('a')}/card?chain=bitcoin&network=mainnet`));
    assert.deepEqual(await read(`/share/inscription/dogecoin/${id('b')}.jpg`), [200, 'stock', 'public, max-age=86400']);
    assert.deepEqual(await read(`/share/inscription/bitcoin/${id('d')}.jpg`), [200, 'stock', 'public, max-age=300']);
    const began = Date.now();
    assert.deepEqual(await read(`/share/inscription/bitcoin/${id('c')}.jpg`), [200, 'stock', 'public, max-age=300']);
    assert.ok(Date.now() - began > 6_000, 'waits for a slow picture first');
    const [, page] = await read(`/inscription/${id('a')}`);
    assert.match(page, new RegExp(`og:image" content="[^"]*/share/inscription/bitcoin/${id('a')}\\.jpg"`));
  } finally {
    const stopped = new Promise((done) => { gateway.once('exit', done); });
    if (gateway.exitCode === null) { gateway.kill('SIGTERM'); await stopped; }
    overlay.closeAllConnections();
    overlay.close();
    await rm(root, { recursive: true, force: true });
  }
});
