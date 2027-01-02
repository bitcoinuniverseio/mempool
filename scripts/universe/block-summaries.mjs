/**
 * Kept block summaries: the small facts of every transaction in a block that
 * the block picture is drawn from.
 *
 * The backend holds the summaries of the newest blocks only. For any other
 * block it reads the whole block from the node and works the summary out again
 * for every visitor. A summary is named by the hash of its block, so one good
 * read serves everybody after it, across restarts.
 *
 * How old a kept summary may be: 30 days, the life the backend gives this
 * answer in browsers. Transactions, fees, sizes and values of a block never
 * change. The type labels are those of the release that read the block.
 *
 * A summary is kept only when it is whole: one row for every transaction, and
 * for a young block times at which the backend first saw its transactions (as
 * many as it has). They are known only while the backend holds the block, so a
 * young block without any is served as it is and read again for the next
 * visitor.
 */
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { createMediaCache } from './media-cache.mjs';

const pack = promisify(gzip);
const unpack = promisify(gunzip);
const PATH = /^\/api\/v1\/block\/([0-9a-f]{64})\/summary$/;
const KEEP_MS = 30 * 24 * 3600_000;
const YOUNG_MS = 6 * 3600_000;
const FACTS_WAIT_MS = 1_000;

/** The block of a summary request, or null for any other path. */
export function blockSummaryHashFor(pathname, search = '') {
  return search ? null : PATH.exec(pathname)?.[1] || null;
}

/**
 * Reads paths of the backend. Not the gateway's shared reader: a whole block
 * that takes too long must not pause the refresh of small reads such as fees.
 * A backend that is being restarted refuses or drops the connection: it is
 * asked again after `retryDelay(attempt, waitedMs)`, until that gives null.
 */
export function backendReader(backend, timeoutMs, retryDelay = () => null) {
  const ask = async (path, attempt, started) => {
    try {
      return await fetch(new URL(path, backend), {
        headers: { accept: 'application/json', 'user-agent': 'universe-explorer-gateway' },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const gone = ['ECONNREFUSED', 'ECONNRESET', 'UND_ERR_SOCKET'].includes(error?.cause?.code);
      const delay = gone ? retryDelay(attempt, Date.now() - started) : null;
      if (delay === null) throw error;
      await new Promise((done) => setTimeout(done, delay));
      return ask(path, attempt + 1, started);
    }
  };
  return async (path) => {
    const found = await ask(path, 0, Date.now());
    return {
      status: found.status,
      type: found.headers.get('content-type') || 'application/json; charset=utf-8',
      body: Buffer.from(await found.arrayBuffer()),
    };
  };
}

/** Looks at the bytes: reading a megabyte into objects for each block costs the gateway much memory. */
function wholeSummary(body, block, now) {
  if (body[0] !== 0x5b || body[body.length - 1] !== 0x5d) return false;
  let count = 0;
  for (let at = body.indexOf('"txid":"'); at !== -1; at = body.indexOf('"txid":"', at + 72)) count++;
  if (!count || block?.tx_count !== count) return false;
  if (now - block.timestamp * 1000 > YOUNG_MS) return true;
  for (let at = body.indexOf('"time":'); at !== -1; at = body.indexOf('"time":', at + 7)) {
    if (body[at + 7] > 0x30 && body[at + 7] <= 0x39) return true;
  }
  return false;
}

/**
 * @param read  reads a backend path (backendReader): resolves to { status, type, body }
 * @param dir   where summaries are kept; without one only memory is used
 */
export function createBlockSummaries({ read, dir = null, memoryBytes = 8 * 1024 * 1024, diskBytes = 2 * 1024 ** 3, now = Date.now }) {
  const store = createMediaCache({ dir, memoryBytes, diskBytes, maxAgeMs: KEEP_MS, now });

  async function load(hash) {
    // Only decides whether the summary is kept; without it nothing is.
    const facts = read(`/api/v1/block/${hash}`).then((found) => JSON.parse(found.body.toString('utf8'))).catch(() => null);
    const summary = await read(`/api/v1/block/${hash}/summary`);
    if (summary.status !== 200) {
      // Never 404: the store would remember that for minutes.
      throw Object.assign(new Error('no block summary'), { status: summary.status === 404 ? 502 : summary.status });
    }
    // The small read started first and is nearly always in. Nobody waits long for it.
    const block = await Promise.race([facts, new Promise((done) => setTimeout(done, FACTS_WAIT_MS, null))]);
    return { type: summary.type, body: await pack(summary.body), keep: wholeSummary(summary.body, block, now()) };
  }

  const get = (hash, options) => store.get(hash, () => load(hash), options);

  async function serve(request, response, hash) {
    const state = await store.known(hash) ? 'hit' : 'miss';
    let entry;
    try {
      entry = await get(hash);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      const status = error?.status >= 400 ? error.status : 502;
      response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      response.end(JSON.stringify({ error: 'upstream-unavailable' }));
      return;
    }
    const zipped = String(request.headers?.['accept-encoding'] || '').split(',')
      .some((part) => /^\s*gzip\s*(;\s*q=(1|0\.\d*[1-9]).*)?$/i.test(part));
    const body = zipped ? entry.body : await unpack(entry.body);
    if (response.headersSent || response.destroyed) return;
    const life = entry.kept === false ? 60 : Math.max(60, Math.floor((entry.at + KEEP_MS - now()) / 1000));
    response.writeHead(200, {
      'content-type': entry.type,
      'content-length': String(body.length),
      ...(zipped ? { 'content-encoding': 'gzip' } : {}),
      vary: 'Accept-Encoding',
      'cache-control': `public, max-age=${life}`,
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
      'x-api-cache': state,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  }

  return { serve, warm: (hash) => get(hash, { background: true }), trim: store.trim };
}
