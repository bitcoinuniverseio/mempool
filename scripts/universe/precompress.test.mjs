import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { precompress } from './precompress.mjs';

const GATEWAY = fileURLToPath(new URL('./gateway.mjs', import.meta.url));
const SCRIPT = 'main.0123456789abcdef.js';
const OLD_SCRIPT = 'old.0123456789abcdef.js';
const BODY = 'export const answer = "the same line again";\n'.repeat(400);

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function read(port, path, acceptEncoding, method = 'GET') {
  return new Promise((resolve, reject) => {
    const headers = acceptEncoding ? { 'accept-encoding': acceptEncoding } : {};
    http.request({ host: '127.0.0.1', port, path, method, headers }, (response) => {
      const parts = [];
      response.on('data', (part) => parts.push(part));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
    }).on('error', reject).end();
  });
}

test('hash-named files are sent as their finished compressed copy', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'universe-precompress-'));
  let gateway;
  t.after(async () => {
    if (gateway && gateway.exitCode === null) {
      const gone = new Promise((resolve) => gateway.once('exit', resolve));
      gateway.kill();
      await gone;
    }
    rmSync(root, { recursive: true, force: true });
  });

  mkdirSync(join(root, 'es'));
  writeFileSync(join(root, 'index.html'), `<html><head></head><body>${'text '.repeat(600)}</body></html>`);
  writeFileSync(join(root, SCRIPT), BODY);
  writeFileSync(join(root, 'es', SCRIPT), BODY);
  writeFileSync(join(root, 'small.0123456789abcdef.js'), 'export {};');
  writeFileSync(join(root, 'plain.js'), BODY);

  const total = await precompress(root);
  assert.equal(total.files, 2);
  assert.equal(brotliDecompressSync(readFileSync(join(root, `${SCRIPT}.br`))).toString(), BODY);
  assert.equal(gunzipSync(readFileSync(join(root, 'es', `${SCRIPT}.gz`))).toString(), BODY);
  for (const name of ['index.html.br', 'plain.js.br', 'small.0123456789abcdef.js.br', `${SCRIPT}.br.partial`]) {
    assert.equal(existsSync(join(root, name)), false, name);
  }
  // A build from before this step has no copies.
  writeFileSync(join(root, OLD_SCRIPT), BODY);

  const port = await freePort();
  gateway = spawn(process.execPath, [GATEWAY], {
    env: { ...process.env, UNIVERSE_GATEWAY_PORT: String(port), UNIVERSE_GATEWAY_ROOT: root },
    stdio: 'ignore',
  });
  for (let attempt = 0; ; attempt += 1) {
    try {
      await read(port, '/plain.js');
      break;
    } catch (error) {
      if (attempt >= 100) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  for (const [accept, encoding, decode] of [
    ['gzip, deflate, br, zstd', 'br', brotliDecompressSync],
    ['gzip', 'gzip', gunzipSync],
    ['br;q=0, gzip;q=0.5', 'gzip', gunzipSync],
    ['identity', undefined, (body) => body],
    [undefined, undefined, (body) => body],
  ]) {
    const answer = await read(port, `/${SCRIPT}`, accept);
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['content-encoding'], encoding, String(accept));
    assert.equal(Number(answer.headers['content-length']), answer.body.length);
    assert.match(answer.headers['content-type'], /javascript/);
    assert.match(answer.headers['cache-control'], /immutable/);
    assert.match(answer.headers.vary, /accept-encoding/i);
    assert.equal(decode(answer.body).toString(), BODY);
  }

  const head = await read(port, `/${SCRIPT}`, 'br', 'HEAD');
  assert.equal(head.headers['content-encoding'], 'br');
  assert.equal(head.body.length, 0);

  for (const path of [`/${OLD_SCRIPT}`, '/plain.js']) {
    const answer = await read(port, path, 'gzip, br');
    assert.equal(answer.headers['content-encoding'], undefined, path);
    assert.equal(answer.body.toString(), BODY);
  }
});
