/**
 * The gateway's chain showcase: the collections, tokens, protocols, communities
 * and fresh art of Zcash and Dogecoin, served as one summary per chain so each
 * network's home page opens with its own culture rather than a fee table.
 *
 *   GET /api/v1/showcase/zcash       ZRC-721, ZRC-20, ZRunes and newest Zerdinals
 *   GET /api/v1/showcase/dogecoin    Doginals collections, DRC-20 and recent sales
 *   GET /api/v1/showcase/media/<id>  an image the summaries point at
 *
 * Where the data comes from:
 *   Zcash     our own metaprotocol indexer; collection art from the collection's
 *             own IPFS metadata, since ZRC-721 keeps its art off chain.
 *   Dogecoin  collection and token market numbers from doggy.market, the
 *             chain's main marketplace, labelled as such. Every Doginal's bytes
 *             come from our own node through ElectrumX: the inscription
 *             envelope is read from the reveal transaction's scriptSig and
 *             followed along the chain of spends until every piece is in.
 *
 * Media ids are opaque and only exist for sources a summary produced, so the
 * media route is not an open proxy. Summaries are rebuilt in the background
 * and served stale; the last ones and every image fetched are kept on disk so
 * a release never opens to an empty stage.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';
import { requestedWidth } from './media-cache.mjs';

const SHOWCASE_PATH = /^\/api\/v1\/showcase\/(?:(zcash|dogecoin)|media\/([0-9a-f]{24}))$/;
const SUMMARY_TTL_MS = 10 * 60_000;
const FETCH_TIMEOUT_MS = 12_000;
const MEDIA_BYTES_MAX = 6 * 1024 * 1024;
const MEMORY_MEDIA_MAX = 64 * 1024 * 1024;
const PIECE_CHAIN_MAX = 80;
const BLOCK_SCAN_MAX = 720;
const READ_DEADLINE_MS = 150_000;
const IMAGE_TYPE = /^image\/(png|jpe?g|gif|webp|avif|svg\+xml|bmp)$/;
const MIN_ART_BYTES = 200;
const URL_HOSTS = new Set([
  'gateway.pinata.cloud', 'ipfs.io', 'doggy.market', 'api.doggy.market', 'zecfruits-assets.pages.dev',
]);
const UA = 'UniverseExplorer/1.0 (+https://explorer.bitcoinuniverse.io)';

export function showcaseRouteFor(pathname) {
  const match = SHOWCASE_PATH.exec(pathname);
  if (!match) return null;
  return match[1] ? { kind: 'summary', chain: match[1] } : { kind: 'media', id: match[2] };
}

export function mediaId(source) {
  return createHash('sha256').update(source).digest('hex').slice(0, 24);
}

/** An ipfs:// or /ipfs/ reference as a gateway URL we fetch from; anything else unchanged. */
export function ipfsUrl(ref) {
  const text = String(ref || '').trim();
  // Public gateways throttle hard; every /ipfs/ path is read through one that answers.
  const path = /^https:\/\/[^/]+\/ipfs\/(.+)$/.exec(text);
  if (path) return `https://gateway.pinata.cloud/ipfs/${path[1]}`;
  if (text.startsWith('ipfs://')) return `https://gateway.pinata.cloud/ipfs/${text.slice(7).replace(/^ipfs\//, '')}`;
  if (/^(baf[a-z0-9]{50,}|Qm[1-9A-HJ-NP-Za-km-z]{44})/.test(text)) return `https://gateway.pinata.cloud/ipfs/${text}`;
  return text;
}

/** Where token `id`'s metadata lives, given a collection's meta pointer. */
export function metadataUrls(meta, id) {
  const base = ipfsUrl(meta);
  if (!/^https:\/\//.test(base) || base.endsWith('.json')) return [];
  const root = base.endsWith('/') ? base : `${base}/`;
  return [`${root}${id}.json`, `${root}${id}`];
}

// ---------------------------------------------------------------------------
// Doginals: read an inscription from Dogecoin transactions.

/** The pushes of a script, as { data } buffers or { num } small numbers. Stops at the first non-push. */
export function scriptPushes(script) {
  const out = [];
  let i = 0;
  while (i < script.length) {
    const op = script[i++];
    if (op === 0x00) { out.push({ data: Buffer.alloc(0) }); continue; }
    if (op >= 0x51 && op <= 0x60) { out.push({ num: op - 0x50 }); continue; }
    if (op === 0x4f) { out.push({ num: -1 }); continue; }
    let size;
    if (op <= 0x4b) size = op;
    else if (op === 0x4c) { size = script[i]; i += 1; }
    else if (op === 0x4d) { size = script.readUInt16LE(i); i += 2; }
    else if (op === 0x4e) { size = script.readUInt32LE(i); i += 4; }
    else break;
    if (size === undefined || i + size > script.length) break;
    out.push({ data: script.subarray(i, i + size) });
    i += size;
  }
  return out;
}

function pushNumber(push) {
  if (!push) return null;
  if (push.num !== undefined) return push.num;
  const data = push.data;
  if (data.length === 0) return 0;
  if (data.length > 4) return null;
  let value = 0;
  for (let k = data.length - 1; k >= 0; k -= 1) value = value * 256 + (k === data.length - 1 ? data[k] & 0x7f : data[k]);
  return data[data.length - 1] & 0x80 ? -value : value;
}

/**
 * Reads the pieces a scriptSig carries. For the reveal that opens the
 * inscription, pass state null: it must start with "ord", the piece count and
 * the content type. Returns the updated state: { type, remaining, chunks }.
 */
export function readEnvelope(scriptSig, state) {
  const pushes = scriptPushes(scriptSig);
  let i = 0;
  let next = state;
  if (!next) {
    if (!pushes[0]?.data || pushes[0].data.toString('latin1') !== 'ord') return null;
    const count = pushNumber(pushes[1]);
    const type = pushes[2]?.data?.toString('utf8');
    if (!Number.isInteger(count) || count < 1 || count > 10_000 || !type) return null;
    next = { type, remaining: count, chunks: [] };
    i = 3;
  } else {
    next = { ...next, chunks: next.chunks.slice() };
  }
  while (next.remaining > 0 && i + 1 < pushes.length) {
    if (pushNumber(pushes[i]) !== next.remaining - 1 || !pushes[i + 1].data) break;
    next.chunks.push(pushes[i + 1].data);
    next.remaining -= 1;
    i += 2;
  }
  return next;
}

/** A newline-delimited JSON-RPC client for our ElectrumX; reconnects on demand. */
export function createElectrum({ host, port, timeoutMs = 15_000, parse = JSON.parse }) {
  let socket = null;
  let buffer = '';
  let nextId = 1;
  const pending = new Map();

  function fail(error) {
    for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(error); }
    pending.clear();
    socket?.destroy();
    socket = null;
    buffer = '';
  }

  function connect() {
    if (socket) return socket;
    socket = net.createConnection({ host, port });
    socket.setEncoding('utf8');
    socket.setKeepAlive(true, 30_000);
    socket.on('data', (chunk) => {
      buffer += chunk;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        let message;
        try { message = parse(line); } catch { continue; }
        const entry = pending.get(message.id);
        if (!entry) continue;
        pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.error) entry.reject(new Error(String(message.error.message || 'electrum error')));
        else entry.resolve(message.result);
      }
    });
    socket.on('error', fail);
    socket.on('close', () => fail(new Error('electrum closed')));
    socket.unref();
    return socket;
  }

  return {
    call(method, params) {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('electrum timeout')); }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        connect().write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
    close() { fail(new Error('closed')); },
  };
}

function dsha(buf) {
  return createHash('sha256').update(createHash('sha256').update(buf).digest()).digest();
}

/**
 * The transactions of a raw Dogecoin block, reduced to what following a piece
 * chain needs. Dogecoin blocks merge-mined with Litecoin carry an AuxPoW proof
 * between the header and the transactions; it is skipped.
 */
export function parseDogeBlock(raw) {
  let at = 0;
  const varint = () => {
    const first = raw[at++];
    if (first < 0xfd) return first;
    if (first === 0xfd) { const v = raw.readUInt16LE(at); at += 2; return v; }
    if (first === 0xfe) { const v = raw.readUInt32LE(at); at += 4; return v; }
    const v = Number(raw.readBigUInt64LE(at)); at += 8; return v;
  };
  const tx = () => {
    const begin = at;
    at += 4;
    const inputs = varint();
    let first = null;
    for (let k = 0; k < inputs; k += 1) {
      const prev = Buffer.from(raw.subarray(at, at + 32)).reverse().toString('hex');
      const vout = raw.readUInt32LE(at + 32);
      at += 36;
      const length = varint();
      if (k === 0) first = { prev, vout, scriptSig: raw.subarray(at, at + length) };
      at += length + 4;
    }
    const outputs = varint();
    let out0 = null;
    for (let k = 0; k < outputs; k += 1) {
      at += 8;
      const length = varint();
      if (k === 0) out0 = raw.subarray(at, at + length);
      at += length;
    }
    at += 4;
    return { txid: dsha(raw.subarray(begin, at)).reverse().toString('hex'), ...first, out0 };
  };
  const version = raw.readUInt32LE(0);
  at = 80;
  if (version & 0x100) {
    tx();
    at += 32;
    for (let branch = 0; branch < 2; branch += 1) { const n = varint(); at += 32 * n + 4; }
    at += 80;
  }
  const count = varint();
  const txs = [];
  for (let k = 0; k < count; k += 1) txs.push(tx());
  return txs;
}

/** A read-only client for our Dogecoin node's loopback RPC bridge. */
export function createDogeRpc({ url, auth, fetchImpl = fetch }) {
  const header = `Basic ${Buffer.from(auth).toString('base64')}`;
  const blocks = new Map();
  async function call(method, params) {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: header },
      body: JSON.stringify({ jsonrpc: '1.0', id: 1, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.status !== 200) throw new Error(`rpc ${response.status}`);
    const body = await response.json();
    if (body.error) throw new Error('rpc error');
    return body.result;
  }
  return {
    call,
    async block(hash) {
      const hit = blocks.get(hash);
      if (hit) return hit;
      const txs = parseDogeBlock(Buffer.from(await call('getblock', [hash, false]), 'hex'));
      const header = await call('getblockheader', [hash, true]);
      const entry = { txs, next: header.nextblockhash || null };
      blocks.set(hash, entry);
      if (blocks.size > 48) blocks.delete(blocks.keys().next().value);
      return entry;
    },
  };
}

/** The transaction spending output 0 of `txid`, searched from block `blockhash` on. */
async function spenderInBlocks(rpc, txid, blockhash, steps, deadline = Infinity) {
  let hash = blockhash;
  for (let step = 0; hash && step < steps && Date.now() < deadline; step += 1) {
    const { txs, next } = await rpc.block(hash);
    const found = txs.find(t => t.prev === txid && t.vout === 0);
    if (found) return { ...found, blockhash: hash };
    hash = next;
  }
  return null;
}

/** The same search through ElectrumX's address history, for when no RPC is configured. */
async function spenderInHistory(electrum, txid, out0, height) {
  const scripthash = Buffer.from(createHash('sha256').update(out0).digest()).reverse().toString('hex');
  const history = (await electrum.call('blockchain.scripthash.get_history', [scripthash])) || [];
  const near = history
    .filter(e => e.tx_hash !== txid && (e.height <= 0 || !height || e.height >= height))
    .sort((a, b) => (a.height <= 0 ? Infinity : a.height) - (b.height <= 0 ? Infinity : b.height))
    .slice(0, 12);
  for (const entry of near) {
    const candidate = await electrum.call('blockchain.transaction.get', [entry.tx_hash, true]);
    if (candidate.vin?.[0]?.txid === txid && candidate.vin[0].vout === 0) {
      return {
        txid: entry.tx_hash,
        scriptSig: Buffer.from(candidate.vin[0].scriptSig?.hex || '', 'hex'),
        out0: Buffer.from(candidate.vout?.[0]?.scriptPubKey?.hex || '', 'hex'),
        height: entry.height,
        blockhash: candidate.blockhash || null,
      };
    }
  }
  return null;
}

/**
 * A Doginal's { type, body }, read from our own node: the reveal's scriptSig
 * opens the envelope, and while pieces remain, the transaction spending its
 * first output carries the next ones.
 */
export async function readDoginal(electrum, inscriptionId, rpc = null) {
  const match = /^([0-9a-f]{64})i0$/.exec(inscriptionId);
  if (!match) throw new Error('bad id');
  const reveal = await electrum.call('blockchain.transaction.get', [match[1], true]);
  let state = readEnvelope(Buffer.from(reveal.vin?.[0]?.scriptSig?.hex || '', 'hex'), null);
  if (!state) throw new Error('no envelope');
  const deadline = Date.now() + READ_DEADLINE_MS;
  let current = {
    txid: match[1],
    out0: Buffer.from(reveal.vout?.[0]?.scriptPubKey?.hex || '', 'hex'),
    blockhash: reveal.blockhash || null,
    height: null,
  };
  for (let hop = 0; state.remaining > 0; hop += 1) {
    if (hop >= PIECE_CHAIN_MAX) throw new Error('piece chain too long');
    // Pieces usually follow within a block or two. Some minters waited for
    // confirmations between pieces, so the next one can be hours later; an
    // address too busy for ElectrumX to list leaves only the block scan.
    let spender = rpc && current.blockhash ? await spenderInBlocks(rpc, current.txid, current.blockhash, 3) : null;
    if (!spender && current.out0.length) {
      spender = await spenderInHistory(electrum, current.txid, current.out0, current.height).catch(() => null);
    }
    if (!spender && rpc && current.blockhash) {
      spender = await spenderInBlocks(rpc, current.txid, current.blockhash, BLOCK_SCAN_MAX, deadline);
    }
    if (!spender) throw new Error('piece chain broken');
    const before = state.remaining;
    state = readEnvelope(spender.scriptSig, state);
    if (state.remaining === before) throw new Error('no pieces in continuation');
    current = { blockhash: current.blockhash, height: current.height, ...spender };
  }
  return { type: state.type.split(';')[0].trim().toLowerCase(), body: Buffer.concat(state.chunks) };
}

// ---------------------------------------------------------------------------

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A big decimal string divided by 10^decimals, as a float good enough for display. */
function scaled(value, decimals) {
  const text = String(value ?? '');
  if (!/^\d+$/.test(text)) return null;
  const d = Number(decimals) || 0;
  if (!d) return Number(text);
  const whole = text.length > d ? text.slice(0, text.length - d) : '0';
  const frac = text.padStart(d + 1, '0').slice(-d).slice(0, 6);
  return Number(`${whole}.${frac}`);
}

function hostAllowed(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && URL_HOSTS.has(parsed.host);
  } catch {
    return false;
  }
}

function cleanUrl(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

async function limitAll(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      try { out[index] = await fn(items[index], index); } catch { out[index] = null; }
    }
  });
  await Promise.all(workers);
  return out;
}

export function createShowcaseService({
  zcashIndexer = 'http://127.0.0.1:8790/zcash-metaprotocols/',
  electrum = null,
  dogeRpc = null,
  stateDir = null,
  fetchImpl = fetch,
  now = Date.now,
  isHidden = () => false,
  /** (id, { type, body }, width) => a smaller copy, when the gateway can make one. */
  resize = null,
} = {}) {
  const zcashBase = zcashIndexer.endsWith('/') ? zcashIndexer : `${zcashIndexer}/`;
  const mediaDir = stateDir ? join(stateDir, 'showcase-media') : null;
  if (mediaDir) { try { mkdirSync(mediaDir, { recursive: true }); } catch { /* memory only */ } }

  const sources = new Map(); // media id -> source
  const summaries = new Map(); // chain -> { at, body }
  const building = new Map();
  const memory = new Map(); // media id -> { type, body }
  let memoryBytes = 0;
  const mediaInflight = new Map();
  const missing = new Map(); // media id -> retry-after ms

  for (const chain of ['zcash', 'dogecoin']) {
    const saved = readSnapshot(chain);
    if (saved) {
      summaries.set(chain, { at: 0, body: saved.body });
      for (const [id, source] of Object.entries(saved.sources || {})) sources.set(id, source);
    }
  }

  function snapshotFile(chain) {
    return stateDir ? join(stateDir, `showcase-${chain}.json`) : null;
  }

  function readSnapshot(chain) {
    const file = snapshotFile(chain);
    if (!file) return null;
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      return saved && saved.body ? saved : null;
    } catch {
      return null;
    }
  }

  function writeSnapshot(chain, body, used) {
    const file = snapshotFile(chain);
    if (!file) return;
    try {
      writeFileSync(`${file}.tmp`, JSON.stringify({ body, sources: used }));
      renameSync(`${file}.tmp`, file);
    } catch {
      // The live summary is unaffected.
    }
  }

  async function getJson(url, timeoutMs = FETCH_TIMEOUT_MS) {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json', 'user-agent': UA },
    });
    if (response.status !== 200) throw new Error(`upstream ${response.status}`);
    return response.json();
  }

  function media(source, used) {
    if (!source) return null;
    if (source.startsWith('url:') && !hostAllowed(source.slice(4))) return null;
    const id = mediaId(source);
    sources.set(id, source);
    if (used) used[id] = source;
    return `/api/v1/showcase/media/${id}`;
  }

  // ---- Zcash --------------------------------------------------------------

  async function zcashItemArt(collection, item, used) {
    for (const url of metadataUrls(collection.meta, item.token_id)) {
      try {
        const meta = await getJson(url, 6_000);
        const ref = meta.image || meta.img || meta.image_url;
        const resolved = ref ? ipfsUrl(ref) : null;
        return {
          image: resolved && hostAllowed(resolved) ? media(`url:${resolved}`, used) : null,
          website: cleanUrl(meta.external_url || meta.website || meta.url),
          x: cleanUrl(meta.twitter || meta.x),
        };
      } catch {
        // Try the next form of the URL.
      }
    }
    return null;
  }

  async function zcashArtFor(collection, items, used) {
    const picks = items.slice(0, 6);
    if (!picks.length) return { art: [], links: { website: null, x: null } };
    // One item first: if its metadata host does not answer, the rest would not either.
    const first = await zcashItemArt(collection, picks[0], used);
    const rest = first ? await limitAll(picks.slice(1), 5, item => zcashItemArt(collection, item, used)) : [];
    const found = [first, ...rest];
    const art = [];
    picks.forEach((item, index) => {
      let image = found[index]?.image || null;
      if (!image && IMAGE_TYPE.test(String(item.content_type || ''))) image = media(`zcash:${item.inscription_id}`, used);
      if (image) art.push({ id: item.inscription_id, tokenId: String(item.token_id), image });
    });
    const meta = found.find(f => f && (f.website || f.x)) || {};
    return { art, links: { website: meta.website || null, x: meta.x || null } };
  }

  async function buildZcash() {
    const used = {};
    const [collections, tokens, runes, newest] = await Promise.all([
      getJson(new URL('nft-collections?sort=minted&order=desc&limit=50', zcashBase)),
      getJson(new URL('tokens?sort=holders&limit=12', zcashBase)),
      getJson(new URL('zrunes?sort=holders&limit=8', zcashBase)).catch(() => null),
      getJson(new URL('inscriptions?order=newest&media=image&kind=artifact&limit=100', zcashBase)).catch(() => null),
    ]);
    const live = (collections.items || []).filter(c => toNumber(c.minted) > 0 && !/\btest/i.test(c.collection));
    const built = await limitAll(live.slice(0, 8), 3, async (c) => {
      const items = await getJson(new URL(`nft-collections/${encodeURIComponent(c.collection_key)}/items?limit=8`, zcashBase))
        .then(r => r.items || []).catch(() => []);
      const { art, links } = await zcashArtFor(c, items, used);
      const supply = toNumber(c.supply);
      const minted = toNumber(c.minted);
      return {
        id: c.collection_key,
        name: c.collection,
        image: art[0]?.image || null,
        art: art.slice(0, 6),
        supply,
        minted,
        progress: supply ? Math.min(1, minted / supply) : null,
        protocol: 'zrc-721',
        website: links.website,
        x: links.x,
        deployHeight: toNumber(c.deploy_height),
      };
    });
    const collectionRows = built.filter(Boolean);
    const tokenRows = (tokens.items || []).map((t) => {
      const zord = t.rulesets?.zord || {};
      const decimals = Number(t.decimals) || 0;
      const max = scaled(zord.max_supply, decimals);
      const minted = scaled(zord.minted, decimals);
      return {
        id: t.tick_key || t.tick,
        tick: t.tick,
        image: null,
        holders: toNumber(zord.holders),
        supply: max,
        minted,
        progress: max ? Math.min(1, (minted || 0) / max) : null,
        status: zord.status || null,
        protocol: 'zrc-20',
      };
    });
    const runeRows = (runes?.items || []).map(r => ({
      id: r.id,
      tick: r.display_name || r.name,
      symbol: r.symbol || null,
      holders: toNumber(r.holders),
      supply: scaled(r.supply, r.divisibility),
      progress: r.minted_percent !== null && r.minted_percent !== undefined ? Math.min(1, Number(r.minted_percent) / 100) : null,
      status: r.mint_open ? 'minting' : 'minted',
      protocol: 'zrunes',
    }));
    // Skip single-pixel / flat-colour stubs (a 1x1 PNG is ~70 bytes) and exact
    // repeats of the same content, so the wall shows distinct artwork.
    const seenContent = new Set();
    const art = (newest?.items || [])
      .filter(i => IMAGE_TYPE.test(String(i.content_type || '')) && !isHidden(i.id))
      .filter(i => i.content_length === null || i.content_length === undefined || Number(i.content_length) >= MIN_ART_BYTES)
      .filter(i => {
        const key = i.content_hash || i.id;
        if (seenContent.has(key)) return false;
        seenContent.add(key);
        return true;
      })
      .slice(0, 60)
      .map(i => ({ id: i.id, image: media(`zcash:${i.id}`, used), height: toNumber(i.genesis_height), label: null, price: null }));
    // Collection art fills the wall when the newest inscriptions are few.
    for (const c of collectionRows) {
      for (const a of c.art.slice(1)) {
        if (art.length >= 24) break;
        art.push({ id: a.id, image: a.image, height: null, label: `${c.name} #${a.tokenId}`, price: null });
      }
    }
    return {
      body: {
        chain: 'zcash',
        updatedAt: new Date(now()).toISOString(),
        source: { name: 'Universe Zcash indexer', ownNode: true },
        stats: {
          collections: collectionRows.length,
          tokens: toNumber(tokens.total),
          runes: toNumber(runes?.total),
          inscriptions: toNumber(newest?.items?.[0]?.sequence),
        },
        collections: collectionRows,
        tokens: tokenRows,
        runes: runeRows,
        art,
        artKind: 'newest',
      },
      used,
    };
  }

  // ---- Dogecoin -----------------------------------------------------------

  function dogeImage(url, used) {
    const text = String(url || '');
    const insc = /\/inscriptions\/([0-9a-f]{64}i0)\/content/.exec(text) || /^([0-9a-f]{64}i0)$/.exec(text);
    if (insc) return media(`doge:${insc[1]}`, used);
    return hostAllowed(text) ? media(`url:${text}`, used) : null;
  }

  async function buildDogecoin() {
    const used = {};
    const [nfts, tokens] = await Promise.all([
      getJson('https://api.doggy.market/nfts/trending', 20_000),
      getJson('https://api.doggy.market/token/trending', 20_000),
    ]);
    const list = Array.isArray(nfts) ? nfts : [];
    const top = list.filter(n => n?.collection?.collectionId && n.collection.image).slice(0, 40);
    const collectionRows = top.map(n => ({
      id: n.collection.collectionId,
      name: n.collection.name,
      image: electrum || !/\/inscriptions\//.test(n.collection.image) ? dogeImage(n.collection.image, used) : null,
      supply: toNumber(n.supply ?? n.collection.supply),
      owners: toNumber(n.owners),
      floor: toNumber(n.floorPrice) !== null ? n.floorPrice / 1e8 : null,
      volume: toNumber(n.volume) !== null ? n.volume / 1e8 : null,
      volume30d: toNumber(n.volume30d) !== null ? n.volume30d / 1e8 : null,
      change7d: toNumber(n.change7d),
      protocol: 'doginals',
      website: cleanUrl(n.collection.websiteUrl),
      x: cleanUrl(n.collection.twitterUrl),
      market: `https://doggy.market/nfts/${encodeURIComponent(n.collection.collectionId)}`,
      description: String(n.collection.description || '').slice(0, 160) || null,
    }));
    const art = [];
    if (electrum) {
      for (const n of top) {
        for (const sale of (n.recentlySold || []).slice(0, 3)) {
          if (!/^image\//.test(String(sale.contentType || '')) || !/^[0-9a-f]{64}i0$/.test(sale.inscriptionId)) continue;
          if (isHidden(sale.inscriptionId)) continue;
          art.push({
            id: sale.inscriptionId,
            image: media(`doge:${sale.inscriptionId}`, used),
            label: n.collection.name,
            number: toNumber(sale.inscriptionNumber),
            price: toNumber(sale.price) !== null ? sale.price / 1e8 : null,
            at: sale.listedAt || null,
          });
        }
      }
      art.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    }
    const tokenList = Array.isArray(tokens?.data) ? tokens.data : [];
    const tokenRows = tokenList
      .filter(t => t?.tick)
      .sort((a, b) => (toNumber(b.holders) || 0) - (toNumber(a.holders) || 0))
      .slice(0, 50)
      .map(t => {
        const max = toNumber(t.max);
        const minted = toNumber(t.mintedAmt);
        return {
          id: t.tick,
          tick: String(t.tick).toUpperCase(),
          image: t.pic ? dogeImage(t.pic, used) : null,
          holders: toNumber(t.holders),
          supply: max,
          minted,
          progress: max ? Math.min(1, (minted || 0) / max) : null,
          price: toNumber(t.lastPrice ?? t.floorPrice) !== null ? (t.lastPrice ?? t.floorPrice) / 1e8 : null,
          change24h: toNumber(t.change24h),
          protocol: 'drc-20',
          website: cleanUrl(t.websiteUrl),
          x: cleanUrl(t.twitterUrl),
        };
      });
    await dropDeadImages(tokenRows, used);
    return {
      body: {
        chain: 'dogecoin',
        updatedAt: new Date(now()).toISOString(),
        source: { name: 'doggy.market', url: 'https://doggy.market', ownNode: false, artFromOwnNode: Boolean(electrum) },
        stats: {
          collections: list.length || null,
          tokens: toNumber(tokens?.total),
          runes: null,
          inscriptions: null,
        },
        collections: collectionRows,
        tokens: tokenRows,
        runes: [],
        art: art.slice(0, 60),
        artKind: 'sales',
      },
      used,
    };
  }

  function rebuild(chain) {
    let pending = building.get(chain);
    if (pending) return pending;
    pending = (chain === 'zcash' ? buildZcash() : buildDogecoin())
      .then(({ body, used }) => {
        summaries.set(chain, { at: now(), body });
        writeSnapshot(chain, body, used);
        warmMedia(Object.keys(used));
        return body;
      })
      .finally(() => building.delete(chain));
    building.set(chain, pending);
    return pending;
  }

  async function summary(chain) {
    const hit = summaries.get(chain);
    if (hit) {
      if (now() - hit.at > SUMMARY_TTL_MS) rebuild(chain).catch(() => {});
      return hit.body;
    }
    return rebuild(chain);
  }

  // ---- Media --------------------------------------------------------------

  function remember(id, found) {
    memory.set(id, found);
    memoryBytes += found.body.length;
    while (memoryBytes > MEMORY_MEDIA_MAX && memory.size > 1) {
      const [oldId, old] = memory.entries().next().value;
      memory.delete(oldId);
      memoryBytes -= old.body.length;
    }
  }

  function fromDisk(id) {
    if (!mediaDir) return null;
    try {
      const type = readFileSync(join(mediaDir, `${id}.type`), 'utf8').trim();
      const body = readFileSync(join(mediaDir, id));
      return IMAGE_TYPE.test(type) ? { type, body } : null;
    } catch {
      return null;
    }
  }

  function toDisk(id, found) {
    if (!mediaDir) return;
    try {
      writeFileSync(join(mediaDir, `${id}.tmp`), found.body);
      renameSync(join(mediaDir, `${id}.tmp`), join(mediaDir, id));
      writeFileSync(join(mediaDir, `${id}.type`), found.type);
    } catch {
      // Served from memory this time.
    }
  }

  async function fetchSource(source) {
    if (source.startsWith('doge:')) {
      if (!electrum) throw new Error('no node');
      return readDoginal(electrum, source.slice(5), dogeRpc);
    }
    const url = source.startsWith('zcash:')
      ? new URL(`inscriptions/${source.slice(6)}/content`, zcashBase)
      : source.slice(4);
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': UA } });
    if (response.status !== 200) throw new Error(`upstream ${response.status}`);
    const length = Number(response.headers.get('content-length') || 0);
    if (length > MEDIA_BYTES_MAX) throw new Error('too large');
    const body = Buffer.from(await response.arrayBuffer());
    let type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPE.test(type)) type = sniff(body) || type;
    return { type, body };
  }

  function mediaFor(id) {
    const hot = memory.get(id);
    if (hot) return Promise.resolve(hot);
    const disk = fromDisk(id);
    if (disk) { remember(id, disk); return Promise.resolve(disk); }
    const source = sources.get(id);
    if (!source) return Promise.resolve(null);
    if ((missing.get(id) || 0) > now()) return Promise.resolve(null);
    let pending = mediaInflight.get(id);
    if (!pending) {
      pending = fetchSource(source)
        .then((found) => {
          if (!found || !IMAGE_TYPE.test(found.type) || !found.body.length || found.body.length > MEDIA_BYTES_MAX) {
            missing.set(id, now() + 6 * 3600_000);
            return null;
          }
          remember(id, found);
          toDisk(id, found);
          return found;
        })
        .catch(() => { missing.set(id, now() + 10 * 60_000); return null; })
        .finally(() => mediaInflight.delete(id));
      mediaInflight.set(id, pending);
    }
    return pending;
  }

  /**
   * Fetch each row's image once while the summary is built and clear the ones
   * whose source refuses us (doggy.market answers 403 for DRC-20 logos), so the
   * page draws its monogram at once instead of asking for a picture that fails.
   */
  async function dropDeadImages(rows, used) {
    await limitAll(rows.filter(row => row.image), 4, async (row) => {
      const id = String(row.image).split('/').pop();
      const found = await mediaFor(id).catch(() => null);
      if (!found) {
        row.image = null;
        if (used) delete used[id];
      }
    });
  }

  function warmMedia(ids) {
    limitAll(ids, 2, id => mediaFor(id)).catch(() => {});
  }

  async function serve(request, response, route) {
    try {
      if (route.kind === 'media') {
        const source = sources.get(route.id);
        const hiddenId = source && /^(doge|zcash):/.test(source) ? source.split(':')[1] : null;
        let found = hiddenId && isHidden(hiddenId) ? null : await mediaFor(route.id);
        const width = requestedWidth(request.url);
        if (found && resize && width) found = await resize(route.id, found, width).catch(() => found);
        if (response.headersSent || response.destroyed) return;
        if (!found) {
          response.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' });
          response.end(request.method === 'HEAD' ? undefined : '{"error":"not-found"}');
          return;
        }
        response.writeHead(200, {
          'content-type': found.type,
          'content-length': String(found.body.length),
          'cache-control': /^(doge|zcash):/.test(source || '') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
          'content-security-policy': "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; sandbox",
          'x-content-type-options': 'nosniff',
          'cross-origin-resource-policy': 'same-origin',
        });
        response.end(request.method === 'HEAD' ? undefined : found.body);
        return;
      }
      const body = await summary(route.chain);
      if (response.headersSent || response.destroyed) return;
      const json = Buffer.from(JSON.stringify(body));
      response.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(json.length),
        'cache-control': 'public, max-age=60',
        'x-content-type-options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : json);
    } catch {
      if (response.headersSent || response.destroyed) return;
      response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      response.end('{"error":"upstream-unavailable"}');
    }
  }

  function warm() {
    const tick = () => {
      for (const chain of ['zcash', 'dogecoin']) {
        const hit = summaries.get(chain);
        if (!hit || now() - hit.at > SUMMARY_TTL_MS) rebuild(chain).catch(() => {});
      }
      // Images that failed earlier get another try once their back-off ends.
      warmMedia(Array.from(sources.keys()));
    };
    const timer = setInterval(tick, SUMMARY_TTL_MS / 2);
    timer.unref();
    tick();
  }

  return { serve, warm, summary, mediaFor, rebuild };
}

function sniff(body) {
  if (body.length < 4) return null;
  if (body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47) return 'image/png';
  if (body[0] === 0xff && body[1] === 0xd8) return 'image/jpeg';
  if (body.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (body.subarray(0, 4).toString('latin1') === 'RIFF' && body.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  const head = body.subarray(0, 256).toString('utf8').trimStart();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml';
  return null;
}
