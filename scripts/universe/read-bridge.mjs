#!/usr/bin/env node
/**
 * Stands in front of a second explorer backend while the real one restarts.
 *
 * The database allows one backend at a time, so the second one runs with
 * DATABASE.ENABLED=false. Without a database some features keep their data in
 * memory: an entry saved there would be lost, and a list that is not empty
 * would look empty. This guard therefore lets through only what is listed
 * below. Everything else gets a 503 that says nothing was saved.
 *
 *   gateway :8099 -> read-bridge :8998 -> second backend :8997
 *
 * It listens on loopback only, never asks twice, and holds no state.
 *
 *   node scripts/universe/read-bridge.mjs --listen=8998 --backend=8997
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

const HASH = '[0-9a-fA-F]{64}';
const NAME = '[A-Za-z0-9]{1,128}';

/** Answered from the node, the address index and the mempool, never from the database. */
const READS = [
  'backend-info', 'fees/recommended', 'fees/precise', 'fees/mempool-blocks', 'difficulty-adjustment',
  'mempool', 'mempool/recent', 'mempool/txids', 'transaction-times', 'node/overview',
  'blocks/tip/height', 'blocks/tip/hash', 'block-height/\\d{1,8}',
  `block/${HASH}/(?:header|raw|txids|txs(?:/\\d{1,6})?)`,
  `tx/${HASH}(?:/(?:hex|status|merkle-proof|outspends))?`, 'txs/outspends',
  `(?:address|scripthash)/${NAME}(?:/(?:txs|utxo))?`, `validate-address/${NAME}`,
].map(path => new RegExp(`^/api/v1/${path}$`));

/** These go to the node or only calculate. Nothing about them is stored here. */
const POSTS = ['tx', 'txs/package', 'txs/test', 'prevouts'].map(path => new RegExp(`^/api/v1/${path}$`));

export function allowed(method, url) {
  let path;
  try { path = new URL(url, 'http://bridge').pathname; } catch { return false; }
  if (method === 'GET' || method === 'HEAD') return READS.some(rule => rule.test(path));
  return method === 'POST' && POSTS.some(rule => rule.test(path));
}

const REFUSAL = JSON.stringify({ code: 'temporarily-limited',
  error: 'This part of the Explorer is being updated. Nothing was saved. Try again in a few minutes.' });

export function createBridge({ backendPort, backendHost = '127.0.0.1' }) {
  const server = http.createServer((request, response) => {
    if (!allowed(request.method, request.url)) {
      request.resume();
      response.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store', 'retry-after': '120' });
      response.end(request.method === 'HEAD' ? undefined : REFUSAL);
      return;
    }
    const upstream = http.request({ host: backendHost, port: backendPort, method: request.method, path: request.url, headers: request.headers }, answer => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
      answer.on('error', () => response.destroy());
    });
    upstream.on('error', () => {
      if (response.headersSent) { response.destroy(); return; }
      // A send that broke off may have arrived, so this must not read as a refusal.
      const error = request.method === 'POST'
        ? 'No clear answer. If this was a payment, look up the transaction ID before you pay again.'
        : 'The Explorer backend could not be reached.';
      response.writeHead(request.method === 'POST' ? 503 : 502, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify({ code: 'upstream-unavailable', error }));
    });
    response.on('close', () => { if (!response.writableFinished) upstream.destroy(); });
    request.pipe(upstream);
  });
  // The live socket also carries what the database would have to answer. The page reconnects by itself.
  server.on('upgrade', (_request, socket) => {
    socket.on('error', () => socket.destroy());
    socket.end('HTTP/1.1 503 Service Unavailable\r\nRetry-After: 120\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });
  return server;
}

function port(name) {
  const value = Number(process.argv.find(argument => argument.startsWith(`--${name}=`))?.split('=')[1]);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new Error(`--${name}=<port> is required`);
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const listen = port('listen'); const backendPort = port('backend');
  if (listen === backendPort) throw new Error('The bridge cannot stand in front of itself');
  const server = createBridge({ backendPort });
  server.listen(listen, '127.0.0.1', () => console.log(`Read bridge 127.0.0.1:${listen} -> 127.0.0.1:${backendPort}`));
  process.on('SIGTERM', () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
}
