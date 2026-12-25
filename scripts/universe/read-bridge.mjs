#!/usr/bin/env node
/**
 * Stands in front of a second explorer backend while the real one restarts.
 *
 * The database allows one backend at a time, so the second one runs with
 * DATABASE.ENABLED=false. Without a database some features keep their data in
 * memory: an entry saved there would be lost, and a list that is not empty
 * would look empty. The second backend therefore gets only what is listed
 * below. Everything else goes to the real one, and while that is down gets a
 * 503 that says nothing was saved.
 *
 *   gateway :8099 -> read-bridge :8998 -> second backend :8997 (listed reads, sends)
 *                                      -> real backend   :8996 (everything else)
 *
 * The listed reads stay with the second backend also after the real one is
 * back: it starts listening before its fees and its history of replaced
 * transactions are complete. The gateway goes back to the real one once they are.
 *
 * It listens on loopback only, never asks twice, and holds no state.
 *
 *   node scripts/universe/read-bridge.mjs --listen=8998 --backend=8997 --primary=8996
 */
import http from 'node:http';
import net from 'node:net';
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
  // Kept in memory and on its own copy of the cache folder.
  `tx/${HASH}/(?:rbf|cached)`, 'replacements', 'fullrbf/replacements',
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

export function createBridge({ backendPort, primaryPort, backendHost = '127.0.0.1' }) {
  const server = http.createServer((request, response) => {
    const refuse = () => {
      request.resume();
      response.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store', 'retry-after': '120' });
      response.end(request.method === 'HEAD' ? undefined : REFUSAL);
    };
    const listed = allowed(request.method, request.url);
    if (!listed && !primaryPort) { refuse(); return; }
    const upstream = http.request({ host: backendHost, port: listed ? backendPort : primaryPort, method: request.method, path: request.url, headers: request.headers }, answer => {
      response.writeHead(answer.statusCode, answer.headers);
      answer.pipe(response);
      answer.on('error', () => response.destroy());
    });
    upstream.on('error', failure => {
      if (response.headersSent) { response.destroy(); return; }
      // Nobody is listening there yet, so the request certainly did not arrive.
      if (!listed && failure.code === 'ECONNREFUSED') { refuse(); return; }
      // A write that broke off may have arrived, so this must not read as a refusal.
      const writes = request.method !== 'GET' && request.method !== 'HEAD';
      const error = !writes ? 'The Explorer backend could not be reached.'
        : listed ? 'No clear answer. If this was a payment, look up the transaction ID before you pay again.'
          : 'No clear answer. Check whether it was saved before you try again.';
      response.writeHead(writes ? 503 : 502, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify({ code: 'upstream-unavailable', error }));
    });
    response.on('close', () => { if (!response.writableFinished) upstream.destroy(); });
    request.pipe(upstream);
  });
  // The live socket also carries what the database would have to answer. The page reconnects by itself.
  server.on('upgrade', (request, socket, head) => {
    const refuse = () => socket.end('HTTP/1.1 503 Service Unavailable\r\nRetry-After: 120\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    socket.on('error', () => socket.destroy());
    if (!primaryPort) { refuse(); return; }
    let joined = false;
    const upstream = net.connect(primaryPort, backendHost, () => {
      joined = true;
      const lines = [`${request.method} ${request.url} HTTP/1.1`];
      for (let i = 0; i < request.rawHeaders.length; i += 2) lines.push(`${request.rawHeaders[i]}: ${request.rawHeaders[i + 1]}`);
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length) upstream.write(head);
      upstream.pipe(socket); socket.pipe(upstream);
    });
    upstream.on('error', () => { if (joined) socket.destroy(); else refuse(); });
    upstream.on('close', () => { if (joined) socket.destroy(); });
    socket.on('close', () => upstream.destroy());
  });
  return server;
}

function port(name) {
  const value = Number(process.argv.find(argument => argument.startsWith(`--${name}=`))?.split('=')[1]);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new Error(`--${name}=<port> is required`);
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const listen = port('listen'); const backendPort = port('backend'); const primaryPort = port('primary');
  if (new Set([listen, backendPort, primaryPort]).size !== 3) throw new Error('The bridge and the two backends need three different ports');
  const server = createBridge({ backendPort, primaryPort });
  server.listen(listen, '127.0.0.1', () => console.log(`Read bridge 127.0.0.1:${listen} -> 127.0.0.1:${backendPort}, the rest -> 127.0.0.1:${primaryPort}`));
  process.on('SIGTERM', () => { server.close(() => process.exit(0)); server.closeIdleConnections(); });
}
