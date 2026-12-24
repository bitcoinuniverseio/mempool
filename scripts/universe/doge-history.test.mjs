import test from 'node:test';
import assert from 'node:assert/strict';
import { addressScripthash, createHistory, koinu, parseExact } from './doge-history.mjs';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const H = 'c'.repeat(64);
const ADDRESS = 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L';

const TXS = {
  [A]: { txid: A, size: 250, blockhash: H, confirmations: 3, blocktime: 1_700_000_000,
    vin: [{ txid: B, vout: 1, scriptSig: { hex: '00' } }],
    vout: [
      { n: 0, value: '129999999999.99999999', scriptPubKey: { type: 'pubkeyhash', hex: '51', addresses: [ADDRESS] } },
      { n: 1, value: '0.00000000', scriptPubKey: { type: 'nulldata', hex: '6a' } },
    ] },
  [B]: { txid: B, size: 90, vin: [{ coinbase: '01' }],
    vout: [{ n: 0, value: '1.00000000', scriptPubKey: {} }, { n: 1, value: '130000000000.00000000', scriptPubKey: { addresses: [ADDRESS] } }] },
};
const reply = ([method, first]) => {
  if (method === 'getrawtransaction') return TXS[first] || Object.assign(new Error('x'), { code: -5 });
  if (method === 'gettxout') return null;
  if (method === 'getblockheader') return { height: 77 };
  if (method === 'getblockchaininfo') return { chain: 'main', blocks: 100, headers: 100, bestblockhash: H, initialblockdownload: false };
  throw new Error(method);
};
const node = {
  all: async calls => calls.map(reply),
  one: async (...call) => { const r = reply(call); if (r instanceof Error) throw Object.assign(r, { status: 404 }); return r; },
};
const electrum = {
  call: async (method) => ({
    'blockchain.headers.subscribe': { height: 99 },
    'blockchain.scripthash.get_balance': { confirmed: '12999999999999999999', unconfirmed: '-5' },
    'blockchain.scripthash.get_history': [{ tx_hash: B, height: 5 }, { tx_hash: A, height: 77 }, { tx_hash: H, height: 0 }],
    'blockchain.scripthash.listunspent': [{ tx_hash: A, tx_pos: 0, height: 77, value: '9' }],
  })[method],
};
const answer = createHistory({ node, electrum });

test('amounts past 2^53 keep every digit', () => {
  assert.equal(parseExact('{"value":129999999999.99999999}').value, '129999999999.99999999');
  assert.equal(koinu('129999999999.99999999'), '12999999999999999999');
  assert.equal(koinu('3'), '300000000');
  assert.throws(() => koinu('1e-8'));
});

test('only a real mainnet address has an index key', () => {
  assert.match(addressScripthash(ADDRESS), /^[0-9a-f]{64}$/);
  assert.equal(addressScripthash(`${ADDRESS.slice(0, -1)}M`), null);
  assert.equal(addressScripthash('bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh'), null);
});

test('a transaction resolves its inputs, fee and height, and data outputs are not called spent', async () => {
  const tx = await answer(`/api/v2/tx/${A}`);
  assert.equal(tx.blockHeight, 77);
  assert.equal(tx.fees, '1');
  assert.deepEqual([tx.vin[0].value, tx.vin[0].addresses], ['13000000000000000000', [ADDRESS]]);
  assert.deepEqual(tx.vout.map(o => o.spent), [true, false]);
});

test('waiting and unknown transactions are not confirmed history', async () => {
  await assert.rejects(answer(`/api/v2/tx/${B}`), { status: 404 });
  await assert.rejects(answer(`/api/v2/tx/${H}`), { status: 404 });
});

test('an address lists newest first and pages', async () => {
  const first = await answer(`/api/v2/address/${ADDRESS}?page=1&pageSize=2`);
  assert.deepEqual([first.txids, first.totalPages, first.txs, first.unconfirmedTxs], [[H, A], 2, 2, 1]);
  assert.equal(first.balance, '12999999999999999999');
  assert.equal((await answer(`/api/v2/utxo/${ADDRESS}`))[0].confirmations, 24);
});

test('the status names the lagging height', async () => {
  const status = await answer('/api/v2');
  assert.deepEqual([status.blockbook.inSync, status.blockbook.bestHeight, status.backend.blocks], [true, 99, 100]);
});

test('a long history is read once, survives a timeout, and is kept', async () => {
  let reads = 0;
  const slow = { call: (method, params) => {
    if (method !== 'blockchain.scripthash.get_history') return electrum.call(method, params);
    reads += 1;
    return reads === 1 ? Promise.reject(new Error('electrum timeout')) : electrum.call(method, params);
  } };
  const read = createHistory({ node, electrum: slow });
  await Promise.all([read(`/api/v2/address/${ADDRESS}`), read(`/api/v2/address/${ADDRESS}`)]);
  await read(`/api/v2/address/${ADDRESS}?page=1`);
  assert.equal(reads, 2);
});
