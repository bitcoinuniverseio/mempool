#!/usr/bin/env node
/**
 * Confirmed Dogecoin history from our own node and ElectrumX.
 *
 * The explorer's overlay reads blocks, transactions and addresses from a
 * service speaking the few Blockbook routes it uses. Our Dogecoin node keeps
 * every block with a transaction index, and our ElectrumX keeps every address,
 * so those routes are answered from the two of them and nothing is indexed
 * twice. Loopback only, read only, no dependencies.
 *
 *   GET /api/v2                    how far the node and the address index are
 *   GET /api/v2/block/<id>?page=   a block and a page of its transaction ids
 *   GET /api/v2/tx/<txid>          a confirmed transaction, inputs resolved
 *   GET /api/v2/address/<addr>     balance and a page of history, newest first
 *   GET /api/v2/utxo/<addr>        unspent outputs
 */
import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createElectrum } from './chain-showcase.mjs';

const TXID = /^[0-9a-f]{64}$/;
const BLOCK_PAGE = 1000;
const RPC_BATCH = 100;
/** Blocks the address index may trail the node by and still count as in sync. */
const SYNC_SLACK = 2;
const HISTORY_ATTEMPTS = 6;
/** The overlay gives up at 25 s and the gateway at 30. */
const READ_LIMIT_MS = 22_000;
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const missing = () => new HttpError(404, 'not found');

/** Amounts pass 2^53 on Dogecoin, so they stay the digits the source sent. */
const EXACT_KEYS = new Set(['value', 'confirmed', 'unconfirmed']);
export function parseExact(text) {
  return JSON.parse(text, (key, value, context) =>
    (typeof value === 'number' && EXACT_KEYS.has(key) ? context.source : value));
}

/** Whole DOGE as the node writes it ("12.50000000") to koinu ("1250000000"). */
export function koinu(amount) {
  const match = /^(\d+)(?:\.(\d{1,8}))?$/.exec(String(amount));
  if (!match) throw new Error('unreadable amount');
  return BigInt(match[1] + (match[2] || '').padEnd(8, '0')).toString();
}

const sha256 = data => createHash('sha256').update(data).digest();

/** The ElectrumX key of a mainnet address, or null when it is not one. */
export function addressScripthash(address) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{26,40}$/.test(address)) return null;
  let number = 0n;
  for (const char of address) number = number * 58n + BigInt(BASE58.indexOf(char));
  const hex = number.toString(16).padStart(50, '0');
  if (hex.length !== 50) return null;
  const raw = Buffer.from(hex, 'hex');
  if (!sha256(sha256(raw.subarray(0, 21))).subarray(0, 4).equals(raw.subarray(21))) return null;
  const hash = raw.subarray(1, 21).toString('hex');
  const script = raw[0] === 0x1e ? `76a914${hash}88ac` : raw[0] === 0x16 ? `a914${hash}87` : null;
  return script && Buffer.from(sha256(Buffer.from(script, 'hex'))).reverse().toString('hex');
}

/** Batched JSON-RPC to the node. A rejected login ends the process, so systemd restarts it with the current cookie. */
export function createNode({ url, auth, fetchImpl = fetch, onUnauthorized = () => process.exit(75) }) {
  const authorization = `Basic ${Buffer.from(auth).toString('base64')}`;
  async function send(calls) {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization },
      body: JSON.stringify(calls.map(([method, ...params], id) => ({ id, method, params }))),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status === 401) { onUnauthorized(); throw new Error('node login rejected'); }
    if (response.status !== 200) throw new Error(`node ${response.status}`);
    return parseExact(await response.text());
  }
  /** One entry per call: the result, or an Error carrying the node's code. */
  async function all(calls) {
    const chunks = [];
    for (let at = 0; at < calls.length; at += RPC_BATCH) chunks.push(calls.slice(at, at + RPC_BATCH));
    const out = [];
    for (let at = 0; at < chunks.length; at += 4) {
      const replies = await Promise.all(chunks.slice(at, at + 4).map(send));
      for (const reply of replies) {
        for (const { result, error } of reply) {
          out.push(error ? Object.assign(new Error('node error'), { code: error.code }) : result);
        }
      }
    }
    return out;
  }
  async function one(...call) {
    const [result] = await all([call]);
    if (result instanceof Error) throw [-5, -8].includes(result.code) ? missing() : result;
    return result;
  }
  return { all, one };
}

function remember(map, key, value, limit) {
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
  return value;
}

const pageFrom = (value, fallback, max) => {
  if (value === null) return fallback;
  if (!/^[1-9]\d{0,8}$/.test(value)) throw new HttpError(400, 'bad page');
  return Math.min(max, Number(value));
};

export function createHistory({ node, electrum, release = 'local', now = Date.now }) {
  const outputs = new Map(); // txid -> [{ value, addresses }]
  const heights = new Map(); // block hash -> height
  const histories = new Map(); // scripthash -> read
  let tip = null;

  const slimOutputs = tx => tx.vout.map(out => ({
    value: koinu(out.value),
    addresses: out.scriptPubKey?.addresses?.slice(0, 16) || [],
  }));

  async function readTip() {
    if (tip && now() - tip.at < 2_000) return tip;
    const chain = await node.one('getblockchaininfo');
    return (tip = { at: now(), height: chain.blocks, hash: chain.bestblockhash, chain: chain.chain, syncing: chain.initialblockdownload === true || chain.headers - chain.blocks > SYNC_SLACK });
  }

  async function status() {
    const [node_, index] = await Promise.all([readTip(), electrum.call('blockchain.headers.subscribe', [])]);
    const lag = node_.height - index.height;
    return {
      blockbook: {
        coin: 'Dogecoin', decimals: 8, version: 'universe-doge-history', gitCommit: release,
        inSync: !node_.syncing && lag <= SYNC_SLACK, initialSync: node_.syncing, inSyncMempool: lag <= SYNC_SLACK,
        bestHeight: Math.min(index.height, node_.height),
      },
      backend: { chain: node_.chain, blocks: node_.height, bestBlockHash: node_.hash },
    };
  }

  async function block(id, page) {
    const hash = TXID.test(id) ? id : /^\d{1,9}$/.test(id) ? await node.one('getblockhash', Number(id)) : null;
    if (!hash) throw missing();
    const found = await node.one('getblock', hash);
    if (found.confirmations < 1) throw missing();
    remember(heights, hash, found.height, 5_000);
    const totalPages = Math.max(1, Math.ceil(found.tx.length / BLOCK_PAGE));
    if (page > totalPages) throw missing();
    return {
      page, totalPages, itemsOnPage: BLOCK_PAGE,
      hash, height: found.height, confirmations: found.confirmations, size: found.size, time: found.time,
      previousBlockHash: found.previousblockhash, nextBlockHash: found.nextblockhash,
      merkleRoot: found.merkleroot, version: found.version, nonce: String(found.nonce), bits: found.bits,
      difficulty: String(found.difficulty), txCount: found.tx.length,
      tx: found.tx.slice((page - 1) * BLOCK_PAGE, page * BLOCK_PAGE),
    };
  }

  async function transaction(txid) {
    if (!TXID.test(txid)) throw missing();
    const tx = await node.one('getrawtransaction', txid, true);
    // Waiting payments belong to the overlay's own mempool view.
    if (!tx.blockhash || !(tx.confirmations > 0)) throw missing();

    const own = remember(outputs, txid, slimOutputs(tx), 20_000);
    const parents = [...new Set(tx.vin.filter(i => i.txid && !outputs.has(i.txid)).map(i => i.txid))];
    const read = new Map(tx.vin.filter(i => i.txid && outputs.has(i.txid)).map(i => [i.txid, outputs.get(i.txid)]));
    const [parentTxs, unspent, height] = await Promise.all([
      node.all(parents.map(id => ['getrawtransaction', id, true])),
      node.all(tx.vout.map(out => ['gettxout', txid, out.n, true])),
      heights.get(tx.blockhash) ?? node.one('getblockheader', tx.blockhash).then(h => remember(heights, tx.blockhash, h.height, 5_000)),
    ]);
    parentTxs.forEach((parent, i) => {
      if (parent instanceof Error) throw parent;
      read.set(parents[i], remember(outputs, parents[i], slimOutputs(parent), 20_000));
    });

    let paidIn = 0n;
    const vin = tx.vin.map((input, n) => {
      if (input.coinbase !== undefined) return { n, coinbase: input.coinbase || '00' };
      const spent = read.get(input.txid)?.[input.vout];
      if (!spent) throw new Error('input not found');
      paidIn += BigInt(spent.value);
      return { n, txid: input.txid, vout: input.vout, value: spent.value, addresses: spent.addresses, hex: input.scriptSig?.hex };
    });
    let paidOut = 0n;
    const vout = tx.vout.map((out, n) => {
      paidOut += BigInt(own[n].value);
      if (unspent[n] instanceof Error) throw unspent[n];
      return {
        n: out.n, value: own[n].value, addresses: own[n].addresses, hex: out.scriptPubKey?.hex,
        // A data output never enters the unspent set, which is not the same as being spent.
        spent: unspent[n] === null && out.scriptPubKey?.type !== 'nulldata',
      };
    });
    const coinbase = vin.some(input => input.coinbase !== undefined);
    return {
      txid, blockHash: tx.blockhash, blockHeight: height, blockTime: tx.blocktime, confirmations: tx.confirmations,
      size: tx.size, fees: coinbase ? '0' : (paidIn - paidOut).toString(), vin, vout,
    };
  }

  /**
   * A long history is thousands of scattered disk reads and can outlast one
   * ElectrumX request. Every attempt leaves more of it in memory, so the read
   * goes on after a reader has given up, and the next visit finds it done.
   */
  function historyOf(key) {
    const known = histories.get(key);
    if (known && (known.pending || now() - known.at < 60_000)) return known.read;
    const entry = { pending: true, at: 0, read: null };
    entry.read = (async () => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          return await electrum.call('blockchain.scripthash.get_history', [key]);
        } catch (error) {
          if (attempt >= HISTORY_ATTEMPTS) throw error;
        }
      }
    })();
    entry.read.then(
      () => { entry.pending = false; entry.at = now(); },
      () => { if (histories.get(key) === entry) histories.delete(key); },
    );
    histories.delete(key);
    remember(histories, key, entry, 2_000);
    return entry.read;
  }

  const within = (promise, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('still reading')), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

  const keyOf = (address) => {
    const key = addressScripthash(address);
    if (!key) throw missing();
    return key;
  };

  async function address(value, page, pageSize) {
    const key = keyOf(value);
    const [balance, history] = await Promise.all([
      electrum.call('blockchain.scripthash.get_balance', [key]),
      within(historyOf(key), READ_LIMIT_MS),
    ]);
    // Confirmed first to last, then waiting payments: newest first is the reverse.
    const ids = history.map(entry => entry.tx_hash).reverse();
    const waiting = history.filter(entry => entry.height <= 0).length;
    const totalPages = Math.max(1, Math.ceil(ids.length / pageSize));
    return {
      page, totalPages, itemsOnPage: pageSize, address: value,
      balance: String(balance.confirmed), unconfirmedBalance: String(balance.unconfirmed),
      unconfirmedTxs: waiting, txs: ids.length - waiting,
      txids: ids.slice((page - 1) * pageSize, page * pageSize),
    };
  }

  async function utxos(value) {
    const [{ height }, list] = await Promise.all([
      readTip(), electrum.call('blockchain.scripthash.listunspent', [keyOf(value)]),
    ]);
    return list.map(out => ({
      txid: out.tx_hash, vout: out.tx_pos, value: String(out.value), address: value,
      ...(out.height > 0 ? { height: out.height } : {}),
      confirmations: out.height > 0 ? Math.max(1, height - out.height + 1) : 0,
    }));
  }

  return async function answer(target) {
    const url = new URL(target, 'http://local');
    const [, api, version, kind, id, extra] = url.pathname.split('/').map(decodeURIComponent);
    if (api !== 'api' || version !== 'v2' || extra !== undefined) throw missing();
    const page = pageFrom(url.searchParams.get('page'), 1, 1e8);
    if (!kind) return status();
    if (!id) throw missing();
    if (kind === 'block') return block(id, page);
    if (kind === 'tx') return transaction(id);
    if (kind === 'address') return address(id, page, pageFrom(url.searchParams.get('pageSize'), 50, 1_000));
    if (kind === 'utxo') return utxos(id);
    throw missing();
  };
}

export function createServer(answer) {
  return http.createServer((request, response) => {
    const send = (status, body) => {
      const text = JSON.stringify(body);
      response.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
      response.end(text);
    };
    if (request.method !== 'GET') return send(405, { error: 'read only' });
    Promise.resolve().then(() => answer(request.url)).then(body => send(200, body), (error) => {
      const status = error instanceof HttpError ? error.status : error instanceof URIError ? 400 : 503;
      if (status === 503) console.error(`${request.url.split('?')[0]}: ${error.message}`);
      send(status, { error: status === 503 ? 'unavailable' : error.message });
    });
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  const auth = readFileSync(path.join(env.CREDENTIALS_DIRECTORY || '', 'rpc.cookie'), 'utf8').trim();
  const answer = createHistory({
    node: createNode({ url: env.DOGE_NODE_URL || 'http://127.0.0.1:22598/', auth }),
    electrum: createElectrum({
      host: '127.0.0.1', port: Number(env.DOGE_ELECTRUM_PORT || 50021), timeoutMs: 35_000, parse: parseExact,
    }),
    release: env.DOGE_HISTORY_RELEASE || 'local',
  });
  createServer(answer).listen(Number(env.DOGE_HISTORY_PORT || 19138), '127.0.0.1');
}
