#!/usr/bin/env node
/**
 * Loopback guard between the address index (electrs) and the owned Bitcoin
 * node. electrs exits on a single 503 and then needs about 16 minutes to warm
 * up again, so a one second node hiccup became a long address outage. The guard
 * holds the request and retries it instead. Credentials pass through untouched
 * and are never logged.
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const RETRY_STATUSES = new Set([429, 502, 503, 504]);
const MAX_REQUEST_BYTES = 32 * 1024 * 1024;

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

/** One upstream attempt. `sent` tells whether the node may have seen it. */
const attempt = (upstream, agent, request, body, timeoutMs) => new Promise((resolve, reject) => {
  let sent = false;
  const fail = (error) => reject(Object.assign(error, { sent }));
  const outgoing = http.request({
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
  firstDelayMs = 250,
  maxDelayMs = 5_000,
  maxSockets = 32,
  log = () => undefined,
}) => {
  const upstream = new URL(upstreamUrl);
  const agent = new http.Agent({ keepAlive: true, maxSockets });
  // electrs writes its own minimal HTTP: bare line feeds and no Host header.
  // The guard listens on loopback only, so accepting that is safe.
  const server = http.createServer({ insecureHTTPParser: true, requireHostHeader: false }, async (request, response) => {
    let gone = false;
    response.on('close', () => { gone = !response.writableFinished; });
    const answer = (status, type, payload) => {
      if (!gone) {
        // electrs matches header names by exact case.
        response.writeHead(status, { 'Content-Type': type || 'application/json', 'Content-Length': payload.length });
        response.end(payload);
      }
    };
    let body;
    try {
      body = await readBody(request, MAX_REQUEST_BYTES);
    } catch {
      answer(413, 'text/plain', Buffer.from('request too large'));
      return;
    }
    // A broadcast the node may already have taken is never sent twice.
    const broadcast = body.includes('"sendrawtransaction"') || body.includes('"submitpackage"');
    const startedAt = Date.now();
    let delay = firstDelayMs;
    for (let tries = 1; !gone; tries++) {
      let reason;
      let last;
      try {
        last = await attempt(upstream, agent, request, body, attemptTimeoutMs);
        if (!RETRY_STATUSES.has(last.status)) {
          if (tries > 1) {
            log(`recovered after ${tries} tries in ${Date.now() - startedAt} ms`);
          }
          answer(last.status, last.type, last.payload);
          return;
        }
        reason = `status ${last.status}`;
      } catch (error) {
        reason = error.code || error.message;
        if (broadcast && error.sent) {
          answer(502, 'text/plain', Buffer.from('broadcast result unknown'));
          return;
        }
      }
      if (Date.now() - startedAt + delay > holdMs) {
        log(`gave up after ${tries} tries: ${reason}`);
        answer(last?.status ?? 503, last?.type ?? 'text/plain', last?.payload ?? Buffer.from('node unavailable'));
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
  return server;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const upstream = process.env.UNIVERSE_ELECTRS_RPC_UPSTREAM || 'http://127.0.0.1:28332';
  const port = Number(process.env.UNIVERSE_ELECTRS_RPC_GUARD_PORT || 28352);
  const server = createElectrsRpcGuard({ upstream, log: (line) => console.log(line) });
  server.listen(port, '127.0.0.1', () => console.log(`electrs RPC guard on 127.0.0.1:${port}`));
  process.on('SIGTERM', () => { server.close(); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5_000).unref(); });
}
