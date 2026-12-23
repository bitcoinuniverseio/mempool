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
    }), port, guard);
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
    switchAfterMs: 3_000,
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

/**
 * The client in electrs v3.3.0, src/daemon.rs: Connection::send, Connection::recv
 * and Daemon::retry_request_batch. It reads line by line, needs a line feed at
 * the end of the body, and after a connection error sends the same request again.
 */
class ElectrsClient {
  connections = 0;
  sends = 0;

  constructor(port) { this.port = port; }

  connect() {
    this.connections++;
    this.socket = net.connect(this.port, '127.0.0.1');
    this.lines = [];
    this.rest = '';
    this.closed = false;
    this.socket.on('data', (chunk) => {
      const parts = (this.rest + chunk).split('\n');
      this.rest = parts.pop();
      this.lines.push(...parts.map((line) => line.replace(/\r$/, '')));
      this.wake?.();
    });
    this.socket.on('error', () => undefined);
    this.socket.on('close', () => { this.closed = true; this.wake?.(); });
  }

  async line() {
    while (!this.lines.length && !this.closed) { await new Promise((resolve) => { this.wake = resolve; }); }
    if (!this.lines.length) { throw Object.assign(new Error('disconnected'), { connection: true }); }
    return this.lines.shift();
  }

  async receive() {
    const status = await this.line();
    const headers = {};
    for (let inHeader = true, line = await this.line(); ; line = await this.line()) {
      if (!line) {
        inHeader = false;
      } else if (inHeader) {
        const [name, value] = line.split(': ', 2);
        headers[name] = value;
      } else {
        if (Number(headers['Content-Length']) - 1 !== Buffer.byteLength(line)) {
          throw Object.assign(new Error('wrong length'), { connection: true });
        }
        if (status === 'HTTP/1.1 200 OK' || status === 'HTTP/1.1 500 Internal Server Error') { return JSON.parse(line); }
        throw new Error(`${status}: ${line}`);
      }
    }
  }

  async request(method, params = []) {
    const body = JSON.stringify([{ method, params, id: 1 }]);
    for (;;) {
      if (!this.socket) { this.connect(); }
      try {
        this.sends++;
        this.socket.write(`POST / HTTP/1.1\nAuthorization: Basic dGVzdDp0ZXN0\nContent-Length: ${body.length}\n\n${body}`);
        return await this.receive();
      } catch (error) {
        if (!error.connection) { throw error; }
        this.socket = null;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    }
  }
}

/** Runs electrs' own client through the guard. A hang fails the test instead of stopping it. */
const withElectrs = (handler, options, run) => {
  let client;
  const work = withGuard(handler, { holdMs: 60, ...options }, async (_call, port, guard) => {
    client = new ElectrsClient(port);
    try {
      const hang = new Promise((_, reject) => { setTimeout(() => reject(new Error('electrs is still waiting')), 20_000).unref(); });
      await Promise.race([run(client, guard), hang]);
    } finally {
      client.socket?.destroy();
    }
  });
  return work;
};
const answerWith = (response, status, body) => { response.writeHead(status); response.end(body); };

for (const [state, fail] of [
  ['answers 503 without a line feed', (request, response) => answerWith(response, 503, 'Work queue depth exceeded')],
  ['drops every connection', (request) => request.socket.destroy()],
  ['never answers', () => undefined],
]) {
  test(`a read outlasts a node that ${state} for longer than the hold time`, async () => {
    let down = true;
    let gaveUp = 0;
    await withElectrs((request, response) => {
      request.resume();
      if (down) { fail(request, response); return; }
      response.end('[{"result":981341,"error":null,"id":1}]\n');
    }, { attemptTimeoutMs: 400, holdMs: 600, log: (line) => { if (line.startsWith('gave up') && ++gaveUp === 2) { down = false; } } }, async (client) => {
      assert.equal((await client.request('getblockcount'))[0].result, 981341);
      assert.ok(gaveUp >= 2);
      // One clean reconnect for each time the guard gave up, and the last one is kept.
      assert.equal(client.connections, gaveUp + 1);
      assert.equal((await client.request('getblockcount'))[0].result, 981341);
      assert.equal(client.connections, gaveUp + 1);
    });
  });
}

test('an attempt that trickles forever ends with the hold time', async () => {
  let calls = 0;
  await withElectrs((request, response) => {
    request.resume();
    if (++calls > 1) { response.end('[{"result":1}]\n'); return; }
    const drip = setInterval(() => response.write(' '), 10);
    response.on('close', () => clearInterval(drip));
  }, { attemptTimeoutMs: 500, holdMs: 200 }, async (client) => {
    assert.equal((await client.request('getblockcount'))[0].result, 1);
  });
});

for (const [name, status, body, seen] of [
  ['no line feed', 403, 'forbidden', 'forbidden'],
  ['no body at all', 401, '', 'status 401'],
  ['several lines', 404, 'not\r\nfound\r\n', 'not found'],
]) {
  test(`an error with ${name} reaches electrs at once`, async () => {
    await withElectrs((request, response) => { request.resume(); answerWith(response, status, body); }, {}, async (client) => {
      await assert.rejects(client.request('getblockcount'), new RegExp(`${status} .*: ${seen}$`));
      assert.equal(client.sends, 1);
    });
  });
}

for (const [state, reply] of [
  ['the connection drops', (request) => request.socket.destroy()],
  ['nothing comes back', () => undefined],
  ['a relay answers 502', (request, response) => answerWith(response, 502, 'bad gateway')],
  ['a relay answers 504', (request, response) => answerWith(response, 504, '')],
  ['a relay answers 503', (request, response) => answerWith(response, 503, 'unavailable')],
]) {
  for (const method of ['sendrawtransaction', 'submitpackage']) {
    test(`${method} reaches the node once when ${state}`, async () => {
      let calls = 0;
      await withElectrs((request, response) => { calls++; request.resume(); reply(request, response); }, { attemptTimeoutMs: 1_500, holdMs: 10_000 }, async (client) => {
        await assert.rejects(client.request(method, ['00']), /502 .*broadcast result unknown/);
        assert.deepEqual([calls, client.sends, client.connections], [1, 1, 1]);
      });
    });
  }
}

test('a broadcast the node refused to read is retried, then ends with a final answer', async () => {
  let calls = 0;
  const busy = (until) => (request, response) => {
    calls++;
    request.resume();
    if (calls > until) { response.end('[{"result":"txid"}]\n'); return; }
    answerWith(response, 503, 'Work queue depth exceeded');
  };
  await withElectrs(busy(2), { holdMs: 10_000 }, async (client) => {
    assert.equal((await client.request('sendrawtransaction', ['00']))[0].result, 'txid');
    assert.deepEqual([calls, client.sends], [3, 1]);
  });
  await withElectrs(busy(Infinity), {}, async (client) => {
    await assert.rejects(client.request('sendrawtransaction', ['00']), /503 .*not broadcast/);
    assert.equal(client.sends, 1);
  });
});

test('stopping the guard answers a waiting broadcast instead of dropping it', async () => {
  let calls = 0;
  await withElectrs((request, _response) => { calls++; request.resume(); }, {}, async (client, guard) => {
    const waiting = assert.rejects(client.request('sendrawtransaction', ['00']), /502 .*broadcast result unknown/);
    while (!calls) { await new Promise((resolve) => setTimeout(resolve, 5)); }
    guard.settleBroadcasts();
    await waiting;
    assert.deepEqual([calls, client.sends], [1, 1]);
  });
});
