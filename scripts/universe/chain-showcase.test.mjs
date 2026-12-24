import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  createShowcaseService, ipfsUrl, mediaId, metadataUrls, parseDogeBlock, readDoginal, readEnvelope,
  scriptPushes, showcaseRouteFor,
} from './chain-showcase.mjs';

function push(data) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (buf.length === 0) return Buffer.from([0x00]);
  if (buf.length <= 0x4b) return Buffer.concat([Buffer.from([buf.length]), buf]);
  if (buf.length <= 0xff) return Buffer.concat([Buffer.from([0x4c, buf.length]), buf]);
  const size = Buffer.alloc(2);
  size.writeUInt16LE(buf.length);
  return Buffer.concat([Buffer.from([0x4d]), size, buf]);
}
const num = (n) => (n === 0 ? Buffer.from([0x00]) : n <= 16 ? Buffer.from([0x50 + n]) : push(Buffer.from([n])));
const sig = push(Buffer.alloc(71, 7));
const redeem = push(Buffer.alloc(40, 9));

test('routes', () => {
  assert.deepEqual(showcaseRouteFor('/api/v1/showcase/zcash'), { kind: 'summary', chain: 'zcash' });
  assert.deepEqual(showcaseRouteFor('/api/v1/showcase/dogecoin'), { kind: 'summary', chain: 'dogecoin' });
  assert.deepEqual(showcaseRouteFor('/api/v1/showcase/media/0123456789abcdef01234567'), { kind: 'media', id: '0123456789abcdef01234567' });
  assert.equal(showcaseRouteFor('/api/v1/showcase/bitcoin'), null);
  assert.equal(showcaseRouteFor('/api/v1/showcase/media/../../etc'), null);
  assert.equal(mediaId('doge:x').length, 24);
});

test('ipfs references read through one gateway', () => {
  assert.equal(ipfsUrl('ipfs://bafyabc/1.png'), 'https://gateway.pinata.cloud/ipfs/bafyabc/1.png');
  assert.equal(ipfsUrl('https://ipfs.io/ipfs/bafyabc/1.png'), 'https://gateway.pinata.cloud/ipfs/bafyabc/1.png');
  assert.deepEqual(metadataUrls('https://example.org/meta/', 7), ['https://example.org/meta/7.json', 'https://example.org/meta/7']);
  assert.deepEqual(metadataUrls('ipfs://bafy/collection.json', 7), []);
});

test('script pushes and the Doginals envelope', () => {
  const script = Buffer.concat([push('ord'), num(3), push('image/png'), num(2), push('aa'), num(1), push('bb'), sig, redeem]);
  const pushes = scriptPushes(script);
  assert.equal(pushes[0].data.toString(), 'ord');
  assert.equal(pushes[1].num, 3);
  const opened = readEnvelope(script, null);
  assert.equal(opened.type, 'image/png');
  assert.equal(opened.remaining, 1);
  assert.equal(Buffer.concat(opened.chunks).toString(), 'aabb');
  const next = readEnvelope(Buffer.concat([num(0), push('cc'), sig, redeem]), opened);
  assert.equal(next.remaining, 0);
  assert.equal(Buffer.concat(next.chunks).toString(), 'aabbcc');
  assert.equal(opened.chunks.length, 2, 'the earlier state is not changed');
  assert.equal(readEnvelope(Buffer.concat([push('nope'), num(1)]), null), null);
});

function rawTx(prevTxid, vout, scriptSig, outScript) {
  const parts = [Buffer.from([1, 0, 0, 0]), Buffer.from([1]), Buffer.from(prevTxid, 'hex').reverse()];
  const index = Buffer.alloc(4);
  index.writeUInt32LE(vout);
  parts.push(index, Buffer.from([scriptSig.length]), scriptSig, Buffer.from([0xff, 0xff, 0xff, 0xff]));
  parts.push(Buffer.from([1]), Buffer.alloc(8, 1), Buffer.from([outScript.length]), outScript, Buffer.alloc(4));
  return Buffer.concat(parts);
}
const txidOf = (raw) => createHash('sha256').update(createHash('sha256').update(raw).digest()).digest().reverse().toString('hex');

test('a piece chain across a block, read through the node', async () => {
  const funding = 'f'.repeat(64);
  const out = Buffer.from('76a914' + '11'.repeat(20) + '88ac', 'hex');
  const reveal = rawTx(funding, 0, Buffer.concat([push('ord'), num(2), push('image/png'), num(1), push('first'), sig, redeem]), out);
  const revealId = txidOf(reveal);
  const piece = rawTx(revealId, 0, Buffer.concat([num(0), push('second'), sig, redeem]), out);
  const coinbase = rawTx('0'.repeat(64), 0xffffffff, Buffer.from([1, 1]), out);
  const header = Buffer.alloc(80);
  header.writeUInt32LE(0x00620004, 0);
  const block = Buffer.concat([header, Buffer.from([3]), coinbase, reveal, piece]);

  const txs = parseDogeBlock(block);
  assert.equal(txs.length, 3);
  assert.equal(txs[1].txid, revealId);
  assert.equal(txs[2].prev, revealId);
  assert.equal(txs[2].vout, 0);

  const electrum = {
    async call(method, params) {
      assert.equal(method, 'blockchain.transaction.get');
      assert.equal(params[0], revealId);
      return {
        txid: revealId,
        blockhash: 'b'.repeat(64),
        vin: [{ scriptSig: { hex: txs[1].scriptSig.toString('hex') } }],
        vout: [{ scriptPubKey: { hex: out.toString('hex') } }],
      };
    },
  };
  const rpc = { async block(hash) { assert.equal(hash, 'b'.repeat(64)); return { txs, next: null }; } };
  const found = await readDoginal(electrum, `${revealId}i0`, rpc);
  assert.equal(found.type, 'image/png');
  assert.equal(found.body.toString(), 'firstsecond');
  await assert.rejects(readDoginal(electrum, 'not-an-id', rpc));
});

test('summaries and media only serve what a summary produced', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000', 'hex');
  const fetchImpl = async (url) => {
    const href = String(url);
    const json = (body) => ({ status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body });
    if (href.includes('nft-collections?')) return json({ items: [{ collection_key: 'zgods', collection: 'ZGODS', supply: '10', minted: '5', meta: 'ipfs://bafymeta' }, { collection_key: 't', collection: 'TEST ONE', supply: '1', minted: '1', meta: '' }] });
    if (href.includes('/items?')) return json({ items: [{ token_id: '0', inscription_id: 'a'.repeat(64) + 'i0', content_type: 'application/json' }] });
    if (href.includes('bafymeta/0.json')) return json({ img: 'https://ipfs.io/ipfs/bafyart/0.png', website: 'https://zgods.xyz', twitter: 'https://x.com/zgods' });
    if (href.includes('tokens?')) return json({ total: '1', items: [{ tick: 'ZERO', tick_key: '7a65726f', decimals: '0', rulesets: { zord: { holders: '9', max_supply: '100', minted: '50' } } }] });
    if (href.includes('zrunes?')) return json({ items: [] });
    if (href.includes('inscriptions?')) return json({ items: [
      { id: 'c'.repeat(64) + 'i0', content_type: 'image/png', content_length: '2900', content_hash: 'h1', genesis_height: '7', sequence: '42' },
      { id: 'd'.repeat(64) + 'i0', content_type: 'image/png', content_length: '69', content_hash: 'h2', genesis_height: '7', sequence: '41' },
      { id: 'e'.repeat(64) + 'i0', content_type: 'image/png', content_length: '2900', content_hash: 'h1', genesis_height: '6', sequence: '40' },
    ] });
    if (href.includes('bafyart/0.png') || href.includes('/content')) {
      return { status: 200, headers: new Headers({ 'content-type': 'image/png', 'content-length': String(png.length) }), arrayBuffer: async () => png };
    }
    return { status: 404, headers: new Headers(), json: async () => ({}) };
  };
  const service = createShowcaseService({ fetchImpl, now: () => 1_000 });
  const body = await service.summary('zcash');
  assert.deepEqual(body.collections.map(c => c.name), ['ZGODS'], 'test collections are left out');
  assert.equal(body.collections[0].website, 'https://zgods.xyz/');
  assert.equal(body.tokens[0].progress, 0.5);
  assert.equal(body.stats.inscriptions, 42);
  assert.deepEqual(body.art.filter(a => !a.label).map(a => a.id), ['c'.repeat(64) + 'i0'], 'flat-colour stubs and repeated content are skipped');
  const cover = await service.mediaFor(body.collections[0].image.split('/').pop());
  assert.equal(cover.type, 'image/png');
  assert.equal(await service.mediaFor('0'.repeat(24)), null, 'unknown media ids are not fetched');
});

test('Dogecoin token logos the source refuses are dropped, not served as broken images', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000', 'hex');
  const fetchImpl = async (url) => {
    const href = String(url);
    const json = (body) => ({ status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body });
    if (href.endsWith('/nfts/trending')) return json([]);
    if (href.endsWith('/token/trending')) return json({ total: 2, data: [
      { tick: 'dogx', pic: 'https://doggy.market/drc-20/dogx.png', holders: 10, max: 100, mintedAmt: 100, lastPrice: 4000 },
      { tick: 'bank', pic: 'https://doggy.market/nfts/bank.png', holders: 5, max: 100, mintedAmt: 50 },
    ] });
    if (href.includes('/drc-20/')) return { status: 403, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
    if (href.includes('/nfts/bank.png')) return { status: 200, headers: new Headers({ 'content-type': 'image/png', 'content-length': String(png.length) }), arrayBuffer: async () => png };
    return { status: 404, headers: new Headers(), json: async () => ({}) };
  };
  const service = createShowcaseService({ fetchImpl, now: () => 1_000, electrum: null });
  const body = await service.summary('dogecoin');
  assert.deepEqual(body.tokens.map(t => [t.tick, Boolean(t.image)]), [['DOGX', false], ['BANK', true]]);
});
