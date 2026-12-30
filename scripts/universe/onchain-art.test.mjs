import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliCompressSync } from 'node:zlib';
import {
  parseBlock, parseTransaction, inscriptionsOf, reservedRuneName, runestoneOf, runeName, summarize, contentOf, transactionSummary, textProtocolOf,
} from './onchain-art.mjs';
import { artRouteFor, createArtService, loadHidden, loadSnapshot, mergeRecent, withoutHidden } from './art-service.mjs';
import { createMediaCache } from './media-cache.mjs';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// ------------------------------------------------------------ builders

const varint = (n) => (n < 0xfd ? Buffer.from([n]) : Buffer.from([0xfd, n & 0xff, n >> 8]));
function push(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (buf.length === 0) return Buffer.from([0x00]);
  if (buf.length <= 75) return Buffer.concat([Buffer.from([buf.length]), buf]);
  if (buf.length <= 255) return Buffer.concat([Buffer.from([0x4c, buf.length]), buf]);
  return Buffer.concat([Buffer.from([0x4d, buf.length & 0xff, buf.length >> 8]), buf]);
}
function envelope({ type, body, encoding, delegate }) {
  const parts = [Buffer.from([0x00, 0x63]), push('ord'), Buffer.from([0x51]), push(type)];
  if (encoding) parts.push(push(Buffer.from([9])), push(encoding));
  if (delegate) parts.push(push(Buffer.from([11])), push(Buffer.alloc(32, 1)));
  parts.push(Buffer.from([0x00]));
  for (let at = 0; at < body.length; at += 520) parts.push(push(body.subarray(at, at + 520)));
  parts.push(Buffer.from([0x68]));
  return Buffer.concat([Buffer.alloc(33, 2).fill(0x20, 0, 1), Buffer.from([0xac]), ...parts]);
}
function leb(n) {
  let v = BigInt(n);
  const out = [];
  do {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) byte |= 0x80;
    out.push(byte);
  } while (v > 0n);
  return out;
}
function runestone(fields) {
  const payload = Buffer.from(fields.flatMap(([tag, value]) => [...leb(tag), ...leb(value)]));
  return Buffer.concat([Buffer.from([0x6a, 0x5d]), push(payload)]);
}
function tx({ witnesses = [], outputs = [] }) {
  const inputs = witnesses.length ? witnesses : [[]];
  const parts = [Buffer.from([2, 0, 0, 0]), Buffer.from([0x00, 0x01]), varint(inputs.length)];
  inputs.forEach((_, i) => parts.push(Buffer.alloc(32, i + 7), Buffer.from([0, 0, 0, 0]), varint(0), Buffer.from([0xff, 0xff, 0xff, 0xff])));
  const outs = outputs.length ? outputs : [Buffer.from([0x51])];
  parts.push(varint(outs.length));
  for (const script of outs) parts.push(Buffer.alloc(8), varint(script.length), script);
  for (const stack of inputs) {
    parts.push(varint(stack.length));
    for (const item of stack) parts.push(varint(item.length), item);
  }
  parts.push(Buffer.alloc(4));
  return Buffer.concat(parts);
}
const control = Buffer.alloc(33, 0xc0);
const reveal = (...envelopes) => tx({ witnesses: envelopes.map((e) => [Buffer.alloc(64, 1), envelope(e), control]) });
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const block = (...txs) => Buffer.concat([Buffer.alloc(80), varint(txs.length), ...txs]);

// ------------------------------------------------------------ decoder

test('an image inscription is found and numbered the way ord numbers it', () => {
  const parsed = parseTransaction(reveal({ type: 'image/png', body: PNG }, { type: 'text/plain;charset=utf-8', body: Buffer.from('hello') }));
  const found = inscriptionsOf(parsed);
  assert.equal(found.length, 2);
  assert.equal(found[0].id, `${parsed.txid}i0`);
  assert.equal(found[1].id, `${parsed.txid}i1`);
  assert.equal(found[0].contentType, 'image/png');
  assert.deepEqual(found[0].body, PNG);
  assert.match(parsed.txid, /^[0-9a-f]{64}$/);
});

test('a body split over many pushes is joined', () => {
  const big = Buffer.alloc(1500, 7);
  const [ins] = inscriptionsOf(parseTransaction(reveal({ type: 'image/webp', body: big })));
  assert.equal(ins.body.length, 1500);
});

test('content is decoded and typed, brotli bodies included', () => {
  const body = Buffer.from('{"p":"brc-20","op":"mint","tick":"ordi","amt":"1000"}');
  const parsed = parseTransaction(reveal({ type: 'application/json', body: brotliCompressSync(body), encoding: 'br' }));
  const found = contentOf(parsed, 0);
  assert.equal(found.type, 'application/json; charset=utf-8');
  assert.deepEqual(found.body, body);
  assert.equal(contentOf(parsed, 1), null);
});

test('a delegate or an unservable type is not served', () => {
  const delegated = contentOf(parseTransaction(reveal({ type: 'image/png', body: PNG, delegate: true })), 0);
  assert.deepEqual(delegated, { delegate: `${'01'.repeat(32)}i0` });
  assert.equal(contentOf(parseTransaction(reveal({ type: 'application/x-evil', body: PNG })), 0), null);
});

test('a key path spend and a plain script are not inscriptions', () => {
  assert.equal(inscriptionsOf(parseTransaction(tx({ witnesses: [[Buffer.alloc(64, 1)]] }))).length, 0);
  assert.equal(inscriptionsOf(parseTransaction(tx({ witnesses: [[Buffer.alloc(64, 1), Buffer.from([0x51, 0xac]), control]] }))).length, 0);
});

test('rune names follow the protocol, spacers included', () => {
  assert.equal(runeName(0n), 'A');
  assert.equal(runeName(25n), 'Z');
  assert.equal(runeName(26n), 'AA');
});

test('an etching gives the new rune name and symbol, a mint its id', () => {
  // "UNCOMMON•GOODS": rune number from the name, spacer after the 8th letter.
  const n = [...'UNCOMMONGOODS'].reduce((acc, ch, i) => (i === 0 ? BigInt(ch.charCodeAt(0) - 65) : (acc + 1n) * 26n + BigInt(ch.charCodeAt(0) - 65)), 0n);
  const etch = runestoneOf(parseTransaction(tx({ outputs: [runestone([[2, 1], [4, n], [3, 1 << 7], [5, 0x29C9]])] })));
  assert.equal(etch.kind, 'etch');
  assert.equal(etch.name, 'UNCOMMON•GOODS');
  assert.equal(etch.symbol, '⧉');
  const mint = runestoneOf(parseTransaction(tx({ outputs: [runestone([[20, 1], [20, 0]])] })));
  assert.deepEqual(mint, { kind: 'mint', mint: '1:0' });
  assert.equal(runestoneOf(parseTransaction(tx({ outputs: [Buffer.from([0x6a, 0x04, 1, 2, 3, 4])] }))), null);
});

test('text protocols are recognised and anything else is not', () => {
  assert.deepEqual(textProtocolOf(Buffer.from('980925.bitmap')), { protocol: 'bitmap', label: '980925.bitmap' });
  assert.deepEqual(textProtocolOf(Buffer.from('{"p":"brc-20","op":"transfer","tick":"ordi","amt":"5"}')), { protocol: 'brc20', op: 'transfer', tick: 'ordi', amt: '5' });
  assert.deepEqual(textProtocolOf(Buffer.from('{"p":"tap","op":"token-transfer","tick":"dmt-nat","amt":"1"}')), { protocol: 'tap', op: 'transfer', tick: 'dmt-nat', amt: '1' });
  assert.deepEqual(textProtocolOf(Buffer.from('satoshi.sats')), { protocol: 'names', label: 'satoshi.sats' });
  assert.equal(textProtocolOf(Buffer.from('{"p":"brc-20"}')), null);
  assert.equal(textProtocolOf(Buffer.from('just words')), null);
});

test('a block summary counts art, tokens, new runes and mints', () => {
  const raw = block(
    tx({ witnesses: [[Buffer.alloc(32)]] }),
    reveal({ type: 'image/png', body: PNG }),
    reveal({ type: 'text/plain', body: Buffer.from('{"p":"brc-20","op":"mint","tick":"ordi","amt":"1"}') }),
    reveal({ type: 'text/plain', body: Buffer.from('{"p":"brc-20","op":"mint","tick":"ORDI","amt":"1"}') }),
    reveal({ type: 'text/plain', body: Buffer.from('980000.bitmap') }),
    tx({ outputs: [runestone([[20, 1], [20, 0]])] }),
    tx({ outputs: [runestone([[20, 1], [20, 0]])] }),
  );
  const txs = parseBlock(raw);
  assert.equal(txs.length, 7);
  const s = summarize(txs);
  assert.equal(s.counts.inscriptions, 4);
  assert.equal(s.counts.images, 1);
  assert.equal(s.counts.brc20, 2);
  assert.equal(s.counts.bitmap, 1);
  assert.equal(s.counts.runes, 2);
  assert.equal(s.images[0].type, 'image/png');
  assert.deepEqual(s.tokens.map((t) => [t.tick, t.count]), [['ordi', 2]]);
  assert.deepEqual(s.mints, [{ id: '1:0', count: 2 }]);
  assert.equal(s.labels[0].label, '980000.bitmap');
});

test('an Alkanes call is counted apart from rune moves, and its rune mint is kept', () => {
  // Both scripts are from mainnet blocks 980900 to 980936.
  const callOnly = Buffer.from('6a5d1f1600ff7f818ceca2d08bc0a88281d29590c0c12dff7fdd80c492c8d3f4d710', 'hex');
  const mintAndCall = Buffer.from('6a5d1214011400ff7f818cec82d08bc0a88281d215', 'hex');
  const txs = parseBlock(block(tx({ outputs: [callOnly] }), tx({ outputs: [mintAndCall] }), tx({ outputs: [runestone([[20, 1], [20, 0]])] })));
  assert.deepEqual(runestoneOf(txs[0]), { kind: 'runestone', alkanes: true, runeOps: false });
  const s = summarize(txs);
  assert.equal(s.counts.alkanes, 2);
  assert.equal(s.counts.runes, 2, 'the plain mint and the mint inside the call');
  assert.deepEqual(s.mints, [{ id: '1:0', count: 2 }]);
});

test('a transaction summary keeps short text and names token operations', () => {
  const s = transactionSummary(parseTransaction(reveal(
    { type: 'image/png', body: PNG },
    { type: 'text/plain', body: Buffer.from('gm') },
    { type: 'text/plain', body: Buffer.from('{"p":"brc-20","op":"deploy","tick":"pepe","max":"1"}') },
  )));
  assert.deepEqual(s.inscriptions.map((i) => i.kind), ['image', 'text', 'text']);
  assert.equal(s.inscriptions[1].text, 'gm');
  assert.equal(s.inscriptions[2].protocol, 'brc20');
  assert.equal(s.rune, null);
});

test('a truncated block is refused, not misread', () => {
  const raw = block(reveal({ type: 'image/png', body: PNG }));
  assert.throws(() => parseBlock(raw.subarray(0, raw.length - 10)), RangeError);
});

// ------------------------------------------------------------ service

test('art routes accept only well formed paths', () => {
  const h = 'ab'.repeat(32);
  assert.deepEqual(artRouteFor('/api/v1/art/recent'), { kind: 'recent' });
  assert.deepEqual(artRouteFor(`/api/v1/art/block/${h}`), { kind: 'block', hash: h });
  assert.deepEqual(artRouteFor(`/api/v1/art/tx/${h}`), { kind: 'tx', txid: h });
  assert.deepEqual(artRouteFor(`/api/v1/art/content/${h}i12`), { kind: 'content', txid: h, index: 12 });
  assert.equal(artRouteFor(`/api/v1/art/content/${h}`), null);
  assert.deepEqual(artRouteFor(`/api/v1/art/etching/${h}`), { kind: 'etching', txid: h, index: 0 });
  assert.equal(artRouteFor(`/api/v1/art/etching/${h}i0`), null);
  assert.equal(artRouteFor('/api/v1/art/block/xyz'), null);
  assert.equal(artRouteFor('/api/v1/artwork'), null);
});

function fakeResponse() {
  const res = { status: 0, headers: {}, body: null, headersSent: false, destroyed: false };
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; res.headersSent = true; };
  res.end = (body) => { res.body = body; };
  return res;
}

test('the service serves content with a sandbox and reads each block once', async () => {
  const revealTx = reveal({ type: 'image/png', body: PNG });
  const txid = parseTransaction(revealTx).txid;
  const raw = block(tx({ witnesses: [[Buffer.alloc(32)]] }), revealTx);
  const hash = 'cd'.repeat(32);
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url.pathname);
    const ok = (body, type = 'application/json') => new Response(body, { status: 200, headers: { 'content-type': type } });
    if (url.pathname === `/api/v1/tx/${txid}/hex`) return ok(revealTx.toString('hex'), 'text/plain');
    if (url.pathname === `/api/v1/block/${hash}/raw`) return ok(raw, 'application/octet-stream');
    if (url.pathname === `/api/v1/block/${hash}`) return ok(JSON.stringify({ height: 900000 }));
    if (url.pathname === '/api/v1/blocks') return ok(JSON.stringify([{ id: hash, height: 900000 }]));
    if (url.pathname === '/api/v1/blocks/899999') return ok(JSON.stringify([]));
    return new Response('nope', { status: 404 });
  };
  const service = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl });

  const content = fakeResponse();
  await service.serve({ method: 'GET' }, content, { kind: 'content', txid, index: 0 });
  assert.equal(content.status, 200);
  assert.equal(content.headers['content-type'], 'image/png');
  assert.match(content.headers['content-security-policy'], /sandbox/);
  assert.match(content.headers['cache-control'], /immutable/);
  assert.deepEqual(content.body, PNG);

  const missing = fakeResponse();
  await service.serve({ method: 'GET' }, missing, { kind: 'content', txid, index: 3 });
  assert.equal(missing.status, 404);

  const first = fakeResponse();
  const second = fakeResponse();
  await Promise.all([
    service.serve({ method: 'GET' }, first, { kind: 'block', hash }),
    service.serve({ method: 'GET' }, second, { kind: 'block', hash }),
  ]);
  const summary = JSON.parse(first.body);
  assert.equal(summary.height, 900000);
  assert.equal(summary.images[0].id, `${txid}i0`);
  assert.equal(calls.filter((p) => p.endsWith('/raw')).length, 1);

  const recent = fakeResponse();
  await service.serve({ method: 'GET' }, recent, { kind: 'recent' });
  const body = JSON.parse(recent.body);
  assert.equal(body.images[0].height, 900000);
  assert.equal(calls.filter((p) => p.endsWith('/raw')).length, 1, 'the recent list reuses the cached block');

  const down = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl: async () => { throw new Error('down'); } });
  const failed = fakeResponse();
  await down.serve({ method: 'GET' }, failed, { kind: 'recent' });
  assert.equal(failed.status, 502);
  assert.equal(failed.headers['cache-control'], 'no-store');
});

test('the last recent list is saved and served after a restart while the backend is down', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'art-snap-'));
  const snapshotFile = join(dir, 'art-recent.json');
  const hash = 'ef'.repeat(32);
  const raw = block(tx({ witnesses: [[Buffer.alloc(32)]] }), reveal({ type: 'image/png', body: PNG }));
  const fetchImpl = async (url) => {
    const ok = (body, type = 'application/json') => new Response(body, { status: 200, headers: { 'content-type': type } });
    if (url.pathname === `/api/v1/block/${hash}/raw`) return ok(raw, 'application/octet-stream');
    if (url.pathname === `/api/v1/block/${hash}`) return ok(JSON.stringify({ height: 900001 }));
    if (url.pathname === '/api/v1/blocks') return ok(JSON.stringify([{ id: hash, height: 900001 }]));
    if (url.pathname === '/api/v1/blocks/900000') return ok(JSON.stringify([]));
    return new Response('nope', { status: 404 });
  };
  const first = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl, snapshotFile });
  const built = fakeResponse();
  await first.serve({ method: 'GET' }, built, { kind: 'recent' });
  assert.equal(built.status, 200);
  assert.ok(existsSync(snapshotFile), 'the list is saved');

  const restarted = createArtService({
    backend: new URL('http://backend.invalid'),
    fetchImpl: async () => { throw new Error('down'); },
    snapshotFile,
  });
  const served = fakeResponse();
  await restarted.serve({ method: 'GET' }, served, { kind: 'recent' });
  assert.equal(served.status, 200);
  assert.equal(JSON.parse(served.body).images[0].height, 900001);
  assert.equal(loadSnapshot(join(dir, 'missing.json')), null);
  assert.equal(loadSnapshot(snapshotFile, Date.now() + 2 * 24 * 3600_000), null, 'a day-old list is not served');
  rmSync(dir, { recursive: true, force: true });
});

test('a rune id is named from its own etching, read once', async () => {
  // "ABC" etched at height 900100, second transaction in the block.
  const n = [...'ABC'].reduce((acc, ch, i) => (i === 0 ? BigInt(ch.charCodeAt(0) - 65) : (acc + 1n) * 26n + BigInt(ch.charCodeAt(0) - 65)), 0n);
  const etching = tx({ outputs: [runestone([[2, 1], [4, n], [5, 0x41]])] });
  const etchTxid = parseTransaction(etching).txid;
  const minting = tx({ outputs: [runestone([[20, 900100], [20, 1]])] });
  const mintTxid = parseTransaction(minting).txid;
  const hash = 'ef'.repeat(32);
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url.pathname);
    const ok = (body, type = 'application/json') => new Response(body, { status: 200, headers: { 'content-type': type } });
    if (url.pathname === '/api/v1/block-height/900100') return ok(hash, 'text/plain');
    if (url.pathname === `/api/v1/block/${hash}/txids`) return ok(JSON.stringify(['00'.repeat(32), etchTxid]));
    if (url.pathname === `/api/v1/tx/${etchTxid}/hex`) return ok(etching.toString('hex'), 'text/plain');
    if (url.pathname === `/api/v1/tx/${mintTxid}/hex`) return ok(minting.toString('hex'), 'text/plain');
    return new Response('nope', { status: 404 });
  };
  const service = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl });
  assert.deepEqual(await service.runeInfo('900100:1'), { name: 'ABC', symbol: 'A' });
  assert.deepEqual(await service.runeInfo('1:0'), { name: 'UNCOMMON•GOODS', symbol: '⧉' });
  assert.equal(await service.runeInfo('bad'), null);
  const summary = await service.txSummary(mintTxid);
  assert.deepEqual(summary.rune, { kind: 'mint', mint: '900100:1', name: 'ABC', symbol: 'A' });
  assert.equal(calls.filter((p) => p === '/api/v1/block-height/900100').length, 1, 'a name is read once');
});

test('an etching that names no rune gets its reserved name and id from its block and position', async () => {
  // Same layout as ord: Rune::reserved(0, 0) is 27 letter A.
  assert.equal(reservedRuneName(0, 0), 'A'.repeat(27));
  const etching = tx({ outputs: [runestone([[2, 1], [5, 0x24]])] });
  const txid = parseTransaction(etching).txid;
  const hash = 'cd'.repeat(32);
  const fetchImpl = async (url) => {
    const ok = (body, type = 'application/json') => new Response(body, { status: 200, headers: { 'content-type': type } });
    if (url.pathname === `/api/v1/tx/${txid}/hex`) return ok(etching.toString('hex'), 'text/plain');
    if (url.pathname === `/api/v1/tx/${txid}/status`) return ok(JSON.stringify({ confirmed: true, block_height: 980939, block_hash: hash }));
    if (url.pathname === `/api/v1/block/${hash}/txids`) return ok(JSON.stringify(['00'.repeat(32), 'aa'.repeat(32), txid]));
    return new Response('nope', { status: 404 });
  };
  const service = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl });
  const summary = await service.txSummary(txid);
  assert.deepEqual(summary.rune, { kind: 'etch', symbol: '$', id: '980939:2', name: reservedRuneName(980939, 2) });
  // Unconfirmed: no id yet, and the etching still shows.
  const pending = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl: async (url) => (url.pathname.endsWith('/status')
    ? new Response(JSON.stringify({ confirmed: false }), { status: 200 })
    : fetchImpl(url)) });
  assert.deepEqual((await pending.txSummary(txid)).rune, { kind: 'etch', symbol: '$' });
});

test('the recent list merges blocks newest first', () => {
  const merged = mergeRecent([
    { hash: 'a', height: 2, txCount: 1, counts: { images: 1 }, images: [{ id: 'x' }], etchings: [], tokens: [{ protocol: 'brc20', tick: 'ordi', op: 'mint', count: 2 }], mints: [{ id: '1:0', count: 3 }], labels: [] },
    { hash: 'b', height: 1, txCount: 1, counts: { images: 1 }, images: [{ id: 'y' }], etchings: [], tokens: [{ protocol: 'brc20', tick: 'ORDI', op: 'mint', count: 1 }], mints: [{ id: '1:0', count: 1 }], labels: [] },
  ], 0);
  assert.deepEqual(merged.images.map((i) => [i.id, i.height]), [['x', 2], ['y', 1]]);
  assert.equal(merged.counts.images, 2);
  assert.equal(merged.tokens[0].count, 3);
  assert.deepEqual(merged.mints, [{ id: '1:0', count: 4 }]);
});

test('hidden art is dropped from lists and its bytes are refused, by id or by content hash', async () => {
  const revealTx = reveal({ type: 'image/png', body: PNG });
  const txid = parseTransaction(revealTx).txid;
  const other = 'ef'.repeat(32);
  const dir = mkdtempSync(join(tmpdir(), 'art-hidden-'));
  const hiddenFile = join(dir, 'art-hidden.txt');
  try {
    writeFileSync(hiddenFile, `# pulled by an operator\n${other}i0  # by id\nnot a line\n${createHash('sha256').update(PNG).digest('hex').toUpperCase()}\n`);
    const hidden = loadHidden(hiddenFile);
    assert.equal(hidden.size, 2);
    assert.equal(loadHidden(join(dir, 'missing.txt')).size, 0);

    const body = { images: [{ id: `${other}i0` }, { id: `${txid}i0` }], blocks: [] };
    assert.deepEqual(withoutHidden(body, hidden).images.map((i) => i.id), [`${txid}i0`]);
    assert.equal(body.images.length, 2, 'the cached original is untouched');

    const fetchImpl = async (url) => url.pathname === `/api/v1/tx/${txid}/hex`
      ? new Response(revealTx.toString('hex'), { status: 200 })
      : new Response('nope', { status: 404 });
    const service = createArtService({ backend: new URL('http://backend.invalid'), fetchImpl, hiddenFile });
    const byHash = fakeResponse();
    await service.serve({ method: 'GET' }, byHash, { kind: 'content', txid, index: 0 });
    assert.equal(byHash.status, 451);
    assert.equal(byHash.headers['cache-control'], 'no-store');
    const byId = fakeResponse();
    await service.serve({ method: 'GET' }, byId, { kind: 'content', txid: other, index: 0 });
    assert.equal(byId.status, 451);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A node that knows the given transactions, and counts how often each is read. */
function etchingNode(txs) {
  const byId = new Map(txs.map((raw) => [parseTransaction(raw).txid, raw]));
  const node = { reads: new Map(), up: true };
  node.fetchImpl = async (url) => {
    const [, txid] = /^\/api\/v1\/tx\/([0-9a-f]{64})\/hex$/.exec(url.pathname) || [];
    node.reads.set(txid, (node.reads.get(txid) || 0) + 1);
    if (!node.up) return new Response('busy', { status: 503 });
    const raw = byId.get(txid);
    return raw ? new Response(raw.toString('hex')) : new Response('nope', { status: 404 });
  };
  node.ask = async (service, txid) => {
    const response = fakeResponse();
    await service.serve({ method: 'GET', url: `/api/v1/art/etching/${txid}?w=480` }, response, { kind: 'etching', txid, index: 0 });
    return response;
  };
  return node;
}

for (const cached of [false, true]) {
  const label = cached ? ' with the artwork cache' : '';
  const serviceFor = (node, hiddenFile = null) => createArtService({
    backend: new URL('http://backend.invalid'), fetchImpl: node.fetchImpl, hiddenFile, media: cached ? createMediaCache({}) : null,
  });

  test(`a rune's picture is its etching's first inscription${label}`, async () => {
    const raw = reveal({ type: 'image/png', body: PNG });
    const node = etchingNode([raw]);
    const found = await node.ask(serviceFor(node), parseTransaction(raw).txid);
    assert.equal(found.status, 200);
    assert.equal(found.headers['content-type'], 'image/png');
    assert.match(found.headers['content-security-policy'], /sandbox/);
    assert.deepEqual(found.body, PNG);
  });

  test(`an etching without a picture is a lasting miss, read once${label}`, async () => {
    // PUPS•WORLD•PEACE inscribed nothing; other etchings inscribed text or a page.
    const bare = tx({ outputs: [runestone([[2, 1]])] });
    const text = reveal({ type: 'text/plain;charset=utf-8', body: Buffer.from('gm') });
    const page = reveal({ type: 'text/html', body: Buffer.from('<p>gm</p>') });
    const node = etchingNode([bare, text, page]);
    const service = serviceFor(node);
    for (const raw of [bare, text, page]) {
      const { txid } = parseTransaction(raw);
      for (let i = 0; i < 2; i += 1) {
        const miss = await node.ask(service, txid);
        assert.equal(miss.status, 404);
        assert.equal(JSON.parse(miss.body).error, 'no-artwork');
        assert.equal(miss.headers['cache-control'], 'public, max-age=86400');
      }
      assert.equal(node.reads.get(txid), 1);
    }
  });

  test(`a failed or unknown read is never remembered as a rune without a picture${label}`, async () => {
    const raw = reveal({ type: 'image/png', body: PNG });
    const { txid } = parseTransaction(raw);
    const node = etchingNode([raw]);
    node.up = false;
    const down = await node.ask(serviceFor(node), txid);
    assert.equal(down.status, 502);
    assert.equal(down.headers['cache-control'], 'no-store');
    node.up = true;
    const service = serviceFor(node);
    assert.equal((await node.ask(service, txid)).status, 200);

    const unknown = await node.ask(service, 'ab'.repeat(32));
    assert.equal(unknown.status, 404);
    assert.equal(JSON.parse(unknown.body).error, 'not-found');
    assert.equal(unknown.headers['cache-control'], 'no-store');

    // A delegate that cannot be read may be readable later.
    const delegated = reveal({ type: 'image/png', body: PNG, delegate: true });
    const pending = etchingNode([delegated]);
    const later = await pending.ask(serviceFor(pending), parseTransaction(delegated).txid);
    assert.equal(JSON.parse(later.body).error, 'not-found');
    assert.equal(later.headers['cache-control'], 'no-store');
  });

  test(`hidden art stays hidden as a rune's picture${label}`, async () => {
    const raw = reveal({ type: 'image/png', body: PNG });
    const { txid } = parseTransaction(raw);
    const dir = mkdtempSync(join(tmpdir(), 'etching-hidden-'));
    try {
      const hiddenFile = join(dir, 'hidden.txt');
      writeFileSync(hiddenFile, `${txid}i0\n`);
      const node = etchingNode([raw]);
      assert.equal((await node.ask(serviceFor(node, hiddenFile), txid)).status, 451);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
