import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import test from 'node:test';
import { confirmedRead, createElectrsRpcGuard, fundingTxids } from './electrs-rpc-guard.mjs';

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

const withGuard = async (handler, options, run) => {
  const node = http.createServer(handler);
  const nodePort = await listen(node);
  const guard = createElectrsRpcGuard({ upstream: `http://127.0.0.1:${nodePort}`, firstDelayMs: 5, maxDelayMs: 10, ...options });
  const port = await listen(guard);
  try {
    await run((method, params = []) => fetch(`http://127.0.0.1:${port}/`, {
      method: 'POST',
      headers: { authorization: 'Basic dGVzdDp0ZXN0', 'content-type': 'application/json' },
      body: JSON.stringify({ method, params, id: 1 }),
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

const BLOCK = 'b'.repeat(64);
const id = (digit) => digit.repeat(64);
/** A legacy transaction spending output 0 of each given id. */
const spending = (...txids) => '02000000' + txids.length.toString(16).padStart(2, '0')
  + txids.map((txid) => Buffer.from(txid, 'hex').reverse().toString('hex') + '0000000000ffffffff').join('') + '0000000000';

test('funding ids are read from both transaction forms, and never from a coinbase', () => {
  assert.deepEqual(fundingTxids(spending(id('a'), id('c'))), [id('a'), id('c')]);
  assert.deepEqual(fundingTxids(spending(id('a')).replace('02000000', '020000000001')), [id('a')]);
  assert.deepEqual(fundingTxids(spending(id('0'))), []);
  assert.deepEqual(fundingTxids('0200'), []);
});

test('only a read of a confirmed transaction is remembered', () => {
  const read = (params, method = 'getrawtransaction') => confirmedRead(Buffer.from(JSON.stringify({ method, params, id: 7 })));
  assert.deepEqual(read([id('a'), false, BLOCK]), { txid: id('a'), id: 7 });
  assert.equal(read([id('a'), false]), null);
  assert.equal(read([id('a'), true, BLOCK]), null);
  assert.equal(read([id('a'), false, BLOCK], 'getblock'), null);
});

test('funding transactions are fetched ahead once, and nothing further back', async () => {
  const asked = [];
  const chain = { [id('1')]: spending(id('2'), id('3')), [id('2')]: spending(id('4')), [id('3')]: spending(id('5')) };
  await withGuard(async (request, response) => {
    let text = '';
    for await (const chunk of request) { text += chunk; }
    const { params, id: requestId } = JSON.parse(text);
    asked.push(params[0]);
    response.end(JSON.stringify({ result: chain[params[0]], error: null, id: requestId }) + '\n');
  }, {}, async (call) => {
    const read = async (txid) => (await call('getrawtransaction', [txid, false, BLOCK])).json();
    assert.deepEqual(await read(id('1')), { result: chain[id('1')], error: null, id: 1 });
    assert.equal((await read(id('2'))).result, chain[id('2')]);
    assert.equal((await read(id('3'))).result, chain[id('3')]);
    assert.equal((await read(id('1'))).result, chain[id('1')]);
    assert.deepEqual(asked.sort(), [id('1'), id('2'), id('3')]);
  });
});

test('a failed read ahead is asked for again', async () => {
  let failed = 0;
  await withGuard(async (request, response) => {
    let text = '';
    for await (const chunk of request) { text += chunk; }
    const { params } = JSON.parse(text);
    if (params[0] === id('2') && failed++ === 0) {
      response.writeHead(500);
      response.end('{"result":null,"error":{"code":-5}}');
      return;
    }
    response.end(JSON.stringify({ result: spending(id('2')), error: null, id: 1 }) + '\n');
  }, {}, async (call) => {
    await call('getrawtransaction', [id('1'), false, BLOCK]);
    assert.equal((await call('getrawtransaction', [id('2'), false, BLOCK])).status, 200);
    assert.equal(failed, 2);
  });
});

test('a stalled relay is left for the second one, which is then kept', async () => {
  const seen = { stalled: 0, healthy: 0 };
  const stalled = http.createServer((request) => { seen.stalled++; request.resume(); });
  const healthy = http.createServer((request, response) => { seen.healthy++; request.resume(); response.end('{"result":1}'); });
  const ports = [await listen(stalled), await listen(healthy)];
  const guard = createElectrsRpcGuard({
    upstream: ports.map((port) => `http://127.0.0.1:${port}`).join(','),
    firstDelayMs: 5,
    switchAfterMs: 50,
  });
  const port = await listen(guard);
  const call = () => fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: '{"method":"getblockcount","id":1}' });
  try {
    assert.equal((await call()).status, 200);
    assert.equal((await call()).status, 200);
    assert.deepEqual(seen, { stalled: 1, healthy: 2 });
  } finally {
    for (const server of [guard, stalled, healthy]) {
      server.closeAllConnections();
      server.close();
    }
  }
});
