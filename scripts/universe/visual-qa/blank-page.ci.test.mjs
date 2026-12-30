import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENGINE = process.env.UNIVERSE_BROWSER_ENGINE || 'chromium';
const HEAD = '<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,viewport-fit=cover"><title>Universe Explorer</title></head>';
const DRAW = 'document.body.innerHTML = "<main><h1>Blocks</h1></main>";';

/** Runs the phone check over one page of a small site with the site's own upgrade policy. */
async function check(body) {
  const server = createServer((request, response) => {
    if (request.url === '/draw.js') return response.setHeader('content-type', 'text/javascript').end(DRAW);
    // Later than the fixed wait of the check.
    if (request.url === '/draw-late.js') return response.setHeader('content-type', 'text/javascript').end(`setTimeout(() => { ${DRAW} }, 5000);`);
    response.setHeader('content-type', 'text/html');
    response.setHeader('content-security-policy', "default-src 'self'; upgrade-insecure-requests");
    return response.end(`${HEAD}<body>${body}</body></html>`);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const out = await mkdtemp(join(tmpdir(), 'blank-page-'));
  try {
    const args = ['mobile-check.mjs', `--base=http://127.0.0.1:${server.address().port}`, `--browser=${ENGINE}`,
      `--out=${out}`, '--routes=blocks', '--viewports=phone-320'];
    const code = await new Promise((done) => {
      execFile(process.execPath, args, { cwd: HERE, timeout: 90_000 }, (error) => done(error ? error.code ?? 'killed' : 0));
    });
    const { findings } = JSON.parse(await readFile(join(out, 'mobile-report.json'), 'utf8'));
    return { code, blank: findings.filter((f) => f.includes('the page shows nothing')).length };
  } finally {
    server.close();
    await rm(out, { recursive: true, force: true });
  }
}

test(`${ENGINE}: a page that shows nothing fails the phone check`, async () => {
  const { code, blank } = await check('');
  assert.equal(blank, 1);
  assert.equal(code, 1);
});

test(`${ENGINE}: a page that starts late is waited for`, async () => {
  assert.equal((await check('<script src="/draw-late.js"></script>')).blank, 0);
});

test(`${ENGINE}: a page drawn by its own script is seen over plain http`, async () => {
  assert.equal((await check('<script src="/draw.js"></script>')).blank, 0);
});
