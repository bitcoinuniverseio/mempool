import assert from 'node:assert/strict';
import test from 'node:test';
import { allowPlainHttp, withoutHttpsUpgrade } from './plain-http.mjs';

const POLICY = "default-src 'self'; script-src 'self' 'sha256-a='; upgrade-insecure-requests";
const KEPT = "default-src 'self'; script-src 'self' 'sha256-a='";

/** Runs the route handler against one request and says what came of it. */
async function answer(base, resourceType) {
  let handler = null;
  const context = { route: async (_match, run) => { handler = run; } };
  await allowPlainHttp(context, base);
  if (!handler) return 'untouched';
  let result = null;
  await handler({
    request: () => ({ resourceType: () => resourceType }),
    fallback: () => { result = 'fallback'; },
    fetch: async () => ({ headers: () => ({ 'content-security-policy': POLICY, 'x-frame-options': 'DENY' }) }),
    fulfill: ({ headers }) => { result = headers; },
  });
  return result;
}

test('only the https upgrade leaves the policy', () => {
  assert.equal(withoutHttpsUpgrade(POLICY), KEPT);
  assert.equal(withoutHttpsUpgrade(KEPT), KEPT);
});

test('a document keeps every other header', async () => {
  assert.deepEqual(await answer('http://127.0.0.1:1', 'document'), {
    'content-security-policy': KEPT,
    'x-frame-options': 'DENY',
  });
});

test('anything but a document, and an https site, is left alone', async () => {
  assert.equal(await answer('http://127.0.0.1:1', 'script'), 'fallback');
  assert.equal(await answer('https://explorer.example', 'document'), 'untouched');
});
