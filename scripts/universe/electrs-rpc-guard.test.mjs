import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import { createElectrsRpcGuard } from './electrs-rpc-guard.mjs';

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

const withGuard = async (handler, options, run) => {
  const node = http.createServer(handler);
  const nodePort = await listen(node);
  const guard = createElectrsRpcGuard({ upstream: `http://127.0.0.1:${nodePort}`, firstDelayMs: 5, maxDelayMs: 10, ...options });
  const port = await listen(guard);
  try {
    await run((method) => fetch(`http://127.0.0.1:${port}/`, {
      method: 'POST',
      headers: { authorization: 'Basic dGVzdDp0ZXN0', 'content-type': 'application/json' },
      body: JSON.stringify({ method, params: [], id: 1 }),
    }));
  } finally {
    for (const server of [guard, node]) {
      server.closeAllConnections();
      server.close();
    }
  }
};

test('a busy node is retried until it answers', async () => {
  let calls = 0;
  await withGuard((request, response) => {
    calls++;
    assert.equal(request.headers.authorization, 'Basic dGVzdDp0ZXN0');
    request.resume();
    response.writeHead(calls < 4 ? 503 : 200);
    response.end(calls < 4 ? 'busy' : '{"result":"tip"}');
  }, {}, async (call) => {
    const response = await call('getbestblockhash');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { result: 'tip' });
    assert.equal(calls, 4);
  });
});

test('a dropped connection is retried', async () => {
  let calls = 0;
  await withGuard((request, response) => {
    calls++;
    if (calls === 1) {
      request.socket.destroy();
      return;
    }
    response.end('{"result":1}');
  }, {}, async (call) => {
    assert.equal((await call('getblockcount')).status, 200);
    assert.equal(calls, 2);
  });
});

test('an RPC error from the node passes straight through', async () => {
  let calls = 0;
  await withGuard((request, response) => {
    calls++;
    response.writeHead(500, { 'content-type': 'application/json' });
    response.end('{"error":{"code":-5}}');
  }, {}, async (call) => {
    const response = await call('getrawtransaction');
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: { code: -5 } });
    assert.equal(calls, 1);
  });
});

test('a broadcast the node may have seen is not sent twice', async () => {
  let calls = 0;
  await withGuard((request) => {
    calls++;
    request.socket.destroy();
  }, {}, async (call) => {
    assert.equal((await call('sendrawtransaction')).status, 502);
    assert.equal(calls, 1);
  });
});

test('the last answer is returned once the hold time is over', async () => {
  await withGuard((request, response) => {
    response.writeHead(503);
    response.end('busy');
  }, { holdMs: 40 }, async (call) => {
    assert.equal((await call('getblockcount')).status, 503);
  });
});

test('the bare request electrs writes is understood, twice on one connection', async () => {
  const node = http.createServer((request, response) => {
    request.resume();
    response.end('{"result":1}\n');
  });
  const guard = createElectrsRpcGuard({ upstream: `http://127.0.0.1:${await listen(node)}` });
  const socket = net.connect(await listen(guard), '127.0.0.1');
  const ask = () => new Promise((resolve, reject) => {
    let text = '';
    const take = (chunk) => {
      text += chunk;
      if (text.endsWith('}\n')) {
        socket.off('data', take);
        resolve(text);
      }
    };
    socket.on('data', take);
    socket.once('error', reject);
    const body = '{"method":"getblockcount","params":[],"id":1}';
    socket.write(`POST / HTTP/1.1\nAuthorization: Basic dGVzdDp0ZXN0\nContent-Length: ${body.length}\n\n${body}`);
  });
  try {
    for (let round = 0; round < 2; round++) {
      const text = await ask();
      assert.match(text, /^HTTP\/1\.1 200 OK\r\n/);
      assert.match(text, /\r\nContent-Length: 13\r\n/);
    }
  } finally {
    socket.destroy();
    for (const server of [guard, node]) {
      server.closeAllConnections();
      server.close();
    }
  }
});
