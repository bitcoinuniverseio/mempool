#!/usr/bin/env node
/**
 * Loopback guard between the address index (electrs) and the owned Bitcoin
 * node. electrs exits on a single 503 and then needs about 16 minutes to warm
 * up again, so a one second node hiccup became a long address outage. The guard
 * holds the request and retries it instead. Credentials pass through untouched
 * and are never logged.
 *
 * It also remembers confirmed transactions, which never change. In light mode
 * electrs reads every transaction on an address page from the node, then every
 * transaction that funded it, one after another. The funding ones are fetched
 * ahead, side by side, as soon as the first arrives.
 *
 * With a second relay it changes over when one stalls, then stays with the one
 * that answered.
 *
 * electrs (v3.3.0, src/daemon.rs) reads a reply line by line on one connection:
 * - The body must be one line that ends in a line feed. Without the line feed
 *   it waits for the rest of the line until the connection closes.
 * - A closed connection makes it reconnect after three seconds and send the same
 *   request again, whatever that request was. A complete error does not.
 * So a read that runs out of time gets its connection closed, and a broadcast
 * always gets a complete answer.
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const RETRY_STATUSES = new Set([429, 502, 503, 504]);
const MAX_REQUEST_BYTES = 32 * 1024 * 1024;

/** Core sends this before it looks at the request, so nothing was broadcast. */
const NEVER_READ = 'Work queue depth exceeded';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readBody = async (stream, limit = Infinity) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) {
      throw new Error('body too large');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

/** The body as the single line electrs can read to its end. */
const oneLine = (payload, status) => {
  const end = payload.indexOf('\n');
  if (end > 0 && end === payload.length - 1 && payload[end - 1] !== 13) {
    return payload;
  }
  if (end < 0 && payload.length && payload.at(-1) !== 13) {
    return Buffer.concat([payload, Buffer.from('\n')]);
  }
  return Buffer.from(`${payload.toString('utf8').trim().replace(/[\r\n]+/g, ' ') || `status ${status}`}\n`);
};

/** `getrawtransaction [txid, false, blockhash]`, the read of a confirmed transaction. */
export function confirmedRead(body) {
  if (body.length > 512 || !body.includes('"getrawtransaction"')) {
    return null;
  }
  try {
    const { method, params, id } = JSON.parse(body.toString('utf8'));
    const [txid, verbose, blockHash] = Array.isArray(params) ? params : [];
    const hash = /^[0-9a-f]{64}$/;
    return method === 'getrawtransaction' && !verbose && hash.test(txid) && hash.test(blockHash) ? { txid, id } : null;
  } catch {
    return null;
  }
}

/** The ids of the transactions a raw transaction spends from, or none where it cannot be read. */
export function fundingTxids(hex, limit = 60) {
  const raw = Buffer.from(hex, 'hex');
  let at = 4;
  const compact = () => {
    const first = raw.readUInt8(at++);
    if (first < 0xfd) { return first; }
    const size = first === 0xfd ? 2 : 4;
    if (first === 0xff) { throw new RangeError('count too large'); }
    at += size;
    return raw.readUIntLE(at - size, size);
  };
  try {
    if (raw[4] === 0 && raw[5] === 1) { at = 6; }
    const count = compact();
    const txids = new Set();
    for (let i = 0; i < count && txids.size < limit; i++) {
      const txid = Buffer.from(raw.subarray(at, at + 32)).reverse().toString('hex');
      at += 36;
      const script = compact();
      at += script + 4;
      if (at > raw.length) { return []; }
      if (!/^0{64}$/.test(txid)) { txids.add(txid); }
    }
    return [...txids];
  } catch {
    return [];
  }
}

/** Raw transactions by id, the oldest dropped first once the size limit is met. */
class TransactionCache {
  #entries = new Map();
  #bytes = 0;

  constructor(maxBytes) {
    this.maxBytes = maxBytes;
  }

  get(txid) {
    const hex = this.#entries.get(txid);
    if (hex !== undefined) {
      this.#entries.delete(txid);
      this.#entries.set(txid, hex);
    }
    return hex;
  }

  set(txid, hex) {
    if (this.#entries.has(txid) || hex.length > this.maxBytes / 100) {
      return;
    }
    this.#entries.set(txid, hex);
    this.#bytes += hex.length;
    for (const [oldest, value] of this.#entries) {
      if (this.#bytes <= this.maxBytes) { break; }
      this.#entries.delete(oldest);
      this.#bytes -= value.length;
    }
  }
}

/**
 * One upstream attempt. `sent` tells whether the node may have seen it.
 * `timeoutMs` limits silence, `deadlineMs` the whole attempt, including the wait
 * for a free socket.
 */
const attempt = (upstream, agent, request, body, timeoutMs, deadlineMs) => new Promise((resolve, reject) => {
  let sent = false;
  let outgoing;
  const deadline = setTimeout(() => outgoing?.destroy(new Error('upstream took too long')), deadlineMs);
  const fail = (error) => {
    clearTimeout(deadline);
    reject(Object.assign(error, { sent }));
  };
  outgoing = http.request({
    host: upstream.hostname,
    port: upstream.port,
    method: request.method,
    path: request.url,
    agent,
    headers: {
      'content-type': request.headers['content-type'] || 'application/json',
      'content-length': body.length,
      host: upstream.host,
      ...(request.headers.authorization ? { authorization: request.headers.authorization } : {}),
    },
  }, (incoming) => {
    readBody(incoming).then((payload) => {
      const declared = Number(incoming.headers['content-length']);
      if (!incoming.complete || (Number.isFinite(declared) && declared !== payload.length)) {
        fail(new Error('response cut short'));
        return;
      }
      clearTimeout(deadline);
      resolve({ status: incoming.statusCode, type: incoming.headers['content-type'], payload });
    }, fail);
  });
  outgoing.setTimeout(timeoutMs, () => outgoing.destroy(new Error('upstream timed out')));
  outgoing.on('error', fail);
  outgoing.on('socket', (socket) => {
    if (socket.connecting) {
      socket.once('connect', () => { sent = true; });
    } else {
      sent = true;
    }
  });
  outgoing.end(body);
});

export const createElectrsRpcGuard = ({
  upstream: upstreamUrl,
  holdMs = 8 * 60_000,
  attemptTimeoutMs = 120_000,
  switchAfterMs = 20_000,
  firstDelayMs = 250,
  maxDelayMs = 5_000,
  maxSockets = 32,
  cacheBytes = 384 * 1024 * 1024,
  prefetchLimit = 6,
  log = () => undefined,
}) => {
  const upstreams = upstreamUrl.split(',').map((url) => new URL(url.trim()));
  let current = 0;
  const agent = new http.Agent({ keepAlive: true, maxSockets });
  const cache = new TransactionCache(cacheBytes);
  const inFlight = new Map();
  const queue = [];
  let prefetching = 0;
  /** Answers every broadcast still waiting, for when the guard has to stop. */
  const broadcasts = new Set();

  const rawResult = ({ status, payload }) => {
    if (status !== 200) { return null; }
    try {
      const { result, error } = JSON.parse(payload.toString('utf8'));
      return !error && typeof result === 'string' && /^(?:[0-9a-f]{2})+$/.test(result) ? result : null;
    } catch {
      return null;
    }
  };

  /** Fetches queued funding transactions. A failure is left for electrs to ask for itself. */
  const pump = () => {
    while (prefetching < prefetchLimit && queue.length) {
      const { txid, headers } = queue.shift();
      const entry = inFlight.get(txid);
      if (!entry) { continue; }
      entry.started = true;
      const body = Buffer.from(JSON.stringify({ method: 'getrawtransaction', params: [txid, false], id: 0 }));
      prefetching++;
      attempt(upstreams[current], agent, { method: 'POST', url: '/', headers }, body, 20_000, 60_000)
        .then(rawResult, () => null)
        .then((hex) => {
          if (hex) { cache.set(txid, hex); }
          prefetching--;
          entry.done(hex);
          inFlight.delete(txid);
          pump();
        });
    }
  };

  const prefetchFunding = (hex, headers) => {
    for (const txid of fundingTxids(hex)) {
      if (queue.length >= 600) { return; }
      if (inFlight.has(txid) || cache.get(txid) !== undefined) { continue; }
      let done;
      const promise = new Promise((resolve) => { done = resolve; });
      inFlight.set(txid, { promise, done, started: false });
      queue.push({ txid, headers: { authorization: headers.authorization } });
    }
    pump();
  };

  // electrs writes its own minimal HTTP: bare line feeds and no Host header.
  // The guard listens on loopback only, so accepting that is safe.
  const server = http.createServer({ insecureHTTPParser: true, requireHostHeader: false }, async (request, response) => {
    let gone = false;
    response.on('close', () => { gone = true; });
    const answer = (status, type, payload) => {
      if (!gone && !response.headersSent) {
        // electrs matches header names by exact case.
        const line = oneLine(payload, status);
        response.writeHead(status, { 'Content-Type': type || 'application/json', 'Content-Length': line.length });
        response.end(line);
      }
    };
    let body;
    try {
      body = await readBody(request, MAX_REQUEST_BYTES);
    } catch {
      answer(413, 'text/plain', Buffer.from('request too large'));
      return;
    }
    const confirmed = confirmedRead(body);
    if (confirmed) {
      const ahead = inFlight.get(confirmed.txid);
      if (ahead && !ahead.started) {
        // Still waiting its turn: electrs needs it now, so it is read directly.
        inFlight.delete(confirmed.txid);
      }
      const hex = cache.get(confirmed.txid) ?? (ahead?.started ? await ahead.promise : null);
      if (hex) {
        answer(200, 'application/json', Buffer.from(JSON.stringify({ result: hex, error: null, id: confirmed.id }) + '\n'));
        return;
      }
    }
    // A broadcast the node may already have taken is never sent twice.
    const broadcast = body.includes('"sendrawtransaction"') || body.includes('"submitpackage"');
    const unknown = () => answer(502, 'text/plain', Buffer.from('broadcast result unknown'));
    if (broadcast) {
      const stop = () => { unknown(); gone = true; };
      broadcasts.add(stop);
      response.on('close', () => broadcasts.delete(stop));
    }
    const startedAt = Date.now();
    let delay = firstDelayMs;
    for (let tries = 1; !gone; tries++) {
      let reason;
      let last;
      const used = current;
      // Each relay gets one short try. After that a slow answer is worth waiting for.
      const patience = !broadcast && upstreams.length > 1 && tries <= upstreams.length ? switchAfterMs : attemptTimeoutMs;
      try {
        last = await attempt(upstreams[used], agent, request, body, Math.min(patience, attemptTimeoutMs),
          Math.max(1_000, holdMs - (Date.now() - startedAt)));
        if (!RETRY_STATUSES.has(last.status)) {
          if (tries > 1) {
            log(`recovered after ${tries} tries in ${Date.now() - startedAt} ms`);
          }
          answer(last.status, last.type, last.payload);
          const hex = confirmed && rawResult(last);
          if (hex) {
            cache.set(confirmed.txid, hex);
            prefetchFunding(hex, request.headers);
          }
          return;
        }
        reason = `status ${last.status}`;
        if (broadcast && !last.payload.includes(NEVER_READ)) {
          unknown();
          return;
        }
      } catch (error) {
        reason = error.code || error.message;
        if (broadcast && error.sent) {
          unknown();
          return;
        }
      }
      if (current === used) {
        current = (used + 1) % upstreams.length;
      }
      if (Date.now() - startedAt + delay > holdMs) {
        log(`gave up after ${tries} tries: ${reason}`);
        if (broadcast) {
          answer(503, 'text/plain', Buffer.from('not broadcast, node unavailable'));
        } else {
          request.socket.destroy();
        }
        return;
      }
      if (tries === 1) {
        log(`holding a request: ${reason}`);
      }
      await wait(delay);
      delay = Math.min(delay * 2, maxDelayMs);
    }
  });
  // electrs keeps idle connections open and treats a closed one as a failure.
  server.keepAliveTimeout = 0;
  server.requestTimeout = 0;
  server.headersTimeout = 0;
  server.timeout = 0;
  server.settleBroadcasts = () => { for (const stop of [...broadcasts]) { stop(); } };
  return server;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const upstream = process.env.UNIVERSE_ELECTRS_RPC_UPSTREAM || 'http://127.0.0.1:28332';
  const port = Number(process.env.UNIVERSE_ELECTRS_RPC_GUARD_PORT || 28352);
  const server = createElectrsRpcGuard({ upstream, log: (line) => console.log(line) });
  server.listen(port, '127.0.0.1', () => console.log(`electrs RPC guard on 127.0.0.1:${port}`));
  process.on('SIGTERM', () => { server.settleBroadcasts(); server.close(); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5_000).unref(); });
}
