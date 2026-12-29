/**
 * The gateway's on-chain art routes. Every read comes from our own node
 * through the explorer backend; nothing here calls a third party.
 *
 *   GET /api/v1/art/recent             art and activity of the last blocks
 *   GET /api/v1/art/block/<hash>       one block's art and activity
 *   GET /api/v1/art/tx/<txid>          one transaction's inscriptions and runestone
 *   GET /api/v1/art/content/<txid>i<n> the inscription's content bytes
 *   GET /api/v1/art/etching/<txid>     a rune's picture: its etching's first inscription, if that is an image
 *
 * Summaries of confirmed blocks never change, so they are kept by hash. The
 * recent list is rebuilt when the tip moves and read ahead so no visitor waits.
 * With a snapshot file, the last recent list is saved and served again after a
 * restart while the first rebuild runs, so a release never shows an empty wall.
 */

import { createHash } from 'node:crypto';
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { requestedWidth } from './media-cache.mjs';
import { contentOf, parseBlock, parseTransaction, reservedRuneName, runestoneOf, summarize, transactionSummary } from './onchain-art.mjs';

const ART_PATH = /^\/api\/v1\/art\/(recent|block\/([0-9a-f]{64})|tx\/([0-9a-f]{64})|content\/([0-9a-f]{64})i(\d{1,5})|etching\/([0-9a-f]{64}))$/;
const RECENT_BLOCKS = 24;
const BLOCK_CACHE_MAX = 256;
const CONTENT_BYTES_MAX = 48 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const RUNE_NAMES_MAX = 4096;
const NO_ART_MAX = 4096;
const RUNE_ID = /^(\d{1,7}):(\d{1,6})$/;
// The first rune, set by the protocol itself rather than by an etching.
const FIXED_RUNES = { '1:0': { name: 'UNCOMMON•GOODS', symbol: '⧉' } };

export function artRouteFor(pathname) {
  const match = ART_PATH.exec(pathname);
  if (!match) return null;
  if (match[1] === 'recent') return { kind: 'recent' };
  if (match[2]) return { kind: 'block', hash: match[2] };
  if (match[3]) return { kind: 'tx', txid: match[3] };
  if (match[6]) return { kind: 'etching', txid: match[6], index: 0 };
  return { kind: 'content', txid: match[4], index: Number(match[5]) };
}

/** The saved recent list, if it is at most a day old; otherwise null. */
export function loadSnapshot(file, nowMs = Date.now()) {
  if (!file) return null;
  try {
    const at = statSync(file).mtimeMs;
    if (nowMs - at > 24 * 3600_000) return null;
    const body = JSON.parse(readFileSync(file, 'utf8'));
    return body && Array.isArray(body.blocks) && Array.isArray(body.images) ? { at, body } : null;
  } catch {
    return null;
  }
}

function saveSnapshot(file, body) {
  if (!file) return;
  try {
    writeFileSync(`${file}.tmp`, JSON.stringify(body));
    renameSync(`${file}.tmp`, file);
  } catch {
    // A snapshot is only a head start; the live list is unaffected.
  }
}

/**
 * Reads the hidden list: one inscription id (<txid>i<n>) or content sha256 per line, '#' starts a comment.
 * An operator adds a line to take art off every wall and stop serving its bytes. Missing file: nothing hidden.
 */
export function loadHidden(file) {
  const hidden = new Set();
  if (!file) return hidden;
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { return hidden; }
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim().toLowerCase();
    if (/^[0-9a-f]{64}(i\d{1,5})?$/.test(line)) hidden.add(line);
  }
  return hidden;
}

/** Drops hidden art from a summary without touching the cached original. */
export function withoutHidden(body, hidden) {
  if (!hidden.size || !body) return body;
  const keep = (item) => !hidden.has(String(item?.id || '').toLowerCase());
  const out = { ...body };
  if (Array.isArray(body.images)) out.images = body.images.filter(keep);
  if (Array.isArray(body.inscriptions)) out.inscriptions = body.inscriptions.filter(keep);
  return out;
}

export function createArtService({ backend, fetchImpl = fetch, now = Date.now, snapshotFile = null, hiddenFile = null, media = null } = {}) {
  let hidden = loadHidden(hiddenFile);
  let hiddenCheckedAt = now();
  let hiddenMtime = 0;
  try { hiddenMtime = hiddenFile ? statSync(hiddenFile).mtimeMs : 0; } catch { /* no list yet */ }
  /** Picks up edits to the hidden list within 30 seconds, without a restart. */
  function hiddenNow() {
    if (hiddenFile && now() - hiddenCheckedAt > 30_000) {
      hiddenCheckedAt = now();
      let mtime = 0;
      try { mtime = statSync(hiddenFile).mtimeMs; } catch { /* removed */ }
      if (mtime !== hiddenMtime) { hiddenMtime = mtime; hidden = loadHidden(hiddenFile); }
    }
    return hidden;
  }
  const blocks = new Map();
  const blockInflight = new Map();
  const content = new Map();
  let contentBytes = 0;
  // Served as stale: the first visitor gets it at once and starts a rebuild.
  let recent = loadSnapshot(snapshotFile, now());
  if (recent) recent.at = 0;
  let recentInflight = null;
  const runeNames = new Map();
  // Etchings read from our node that carry no picture. A transaction never changes, so neither does this.
  const noArt = new Set();

  async function read(path, as = 'json') {
    const response = await fetchImpl(new URL(path, backend), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status === 404 || response.status === 400) {
      const error = new Error('not-found');
      error.status = 404;
      throw error;
    }
    if (response.status !== 200) throw new Error(`upstream ${response.status}`);
    if (as === 'json') return response.json();
    if (as === 'text') return (await response.text()).trim();
    return Buffer.from(await response.arrayBuffer());
  }

  function blockSummary(hash, height = null) {
    const hit = blocks.get(hash);
    if (hit) {
      blocks.delete(hash);
      blocks.set(hash, hit);
      return Promise.resolve(hit);
    }
    let pending = blockInflight.get(hash);
    if (!pending) {
      pending = (async () => {
        const raw = await read(`/api/v1/block/${hash}/raw`, 'buffer');
        const txs = parseBlock(raw);
        const summary = { hash, height, txCount: txs.length, ...summarize(txs) };
        if (summary.height === null) {
          try {
            summary.height = (await read(`/api/v1/block/${hash}`)).height ?? null;
          } catch {
            // The height is decoration; the summary stands without it.
          }
        }
        blocks.set(hash, summary);
        while (blocks.size > BLOCK_CACHE_MAX) blocks.delete(blocks.keys().next().value);
        return summary;
      })().finally(() => blockInflight.delete(hash));
      blockInflight.set(hash, pending);
    }
    return pending;
  }

  /**
   * A rune's name and symbol, read from its etching: the rune id is the
   * etching's block height and position. Etchings never change, so a name is
   * kept once read; a miss is kept too, so a bad id costs one read.
   */
  function runeInfo(id) {
    if (FIXED_RUNES[id]) return Promise.resolve(FIXED_RUNES[id]);
    const match = RUNE_ID.exec(id);
    if (!match) return Promise.resolve(null);
    let pending = runeNames.get(id);
    if (!pending) {
      pending = (async () => {
        const hash = await read(`/api/v1/block-height/${match[1]}`, 'text');
        const txids = await read(`/api/v1/block/${hash}/txids`);
        const txid = Array.isArray(txids) ? txids[Number(match[2])] : null;
        if (!txid) return null;
        const hex = await read(`/api/v1/tx/${txid}/hex`, 'text');
        const stone = runestoneOf(parseTransaction(Buffer.from(hex, 'hex')));
        if (stone?.kind !== 'etch') return null;
        return { name: stone.name || reservedRuneName(match[1], match[2]), symbol: stone.symbol || null };
      })().catch(() => {
        // A failed read is forgotten so a later request can try again.
        runeNames.delete(id);
        return null;
      });
      runeNames.set(id, pending);
      while (runeNames.size > RUNE_NAMES_MAX) runeNames.delete(runeNames.keys().next().value);
    }
    return pending;
  }

  async function nameMints(mints) {
    return Promise.all((mints || []).map(async (m) => {
      const info = await runeInfo(m.id);
      return info ? { ...m, name: info.name, symbol: info.symbol } : m;
    }));
  }

  async function buildRecent() {
    const tip = await read('/api/v1/blocks');
    const list = Array.isArray(tip) ? tip.slice() : [];
    if (list.length && list.length < RECENT_BLOCKS) {
      const lowest = Math.min(...list.map((b) => b.height));
      try {
        const older = await read(`/api/v1/blocks/${lowest - 1}`);
        if (Array.isArray(older)) list.push(...older);
      } catch {
        // Fewer blocks is still a useful answer.
      }
    }
    const chosen = list.sort((a, b) => b.height - a.height).slice(0, RECENT_BLOCKS);
    const summaries = [];
    for (const block of chosen) {
      try {
        summaries.push(await blockSummary(block.id, block.height));
      } catch {
        // One unreadable block does not hide the others.
      }
    }
    const merged = mergeRecent(summaries, now());
    merged.mints = await nameMints(merged.mints);
    return merged;
  }

  function refreshRecent() {
    if (!recentInflight) {
      recentInflight = buildRecent()
        .then((body) => {
          recent = { at: now(), body };
          saveSnapshot(snapshotFile, body);
          return body;
        })
        .finally(() => { recentInflight = null; });
    }
    return recentInflight;
  }

  /** The recent answer; a stale one is served while a fresh one builds. */
  function recentSummary() {
    if (recent && now() - recent.at < 60_000) return Promise.resolve(recent.body);
    if (recent) {
      refreshRecent().catch(() => {});
      return Promise.resolve(recent.body);
    }
    return refreshRecent();
  }

  const txidLists = new Map();
  /** A block's txids, kept for the last few blocks so etchings in one block cost one read. */
  function blockTxids(hash) {
    let pending = txidLists.get(hash);
    if (!pending) {
      pending = read(`/api/v1/block/${hash}/txids`).catch((error) => {
        txidLists.delete(hash);
        throw error;
      });
      txidLists.set(hash, pending);
      while (txidLists.size > 32) txidLists.delete(txidLists.keys().next().value);
    }
    return pending;
  }

  async function txSummary(txid) {
    const hex = await read(`/api/v1/tx/${txid}/hex`, 'text');
    const summary = transactionSummary(parseTransaction(Buffer.from(hex, 'hex')));
    if (summary.rune?.kind === 'etch') {
      // The rune id is the etching's block height and position; an etching
      // that names no rune gets its reserved name from the same two numbers.
      try {
        const status = await read(`/api/v1/tx/${txid}/status`);
        if (status?.confirmed && Number.isInteger(status.block_height) && /^[0-9a-f]{64}$/.test(status.block_hash || '')) {
          const txids = await blockTxids(status.block_hash);
          const index = Array.isArray(txids) ? txids.indexOf(txid) : -1;
          if (index >= 0) {
            summary.rune = { ...summary.rune, id: `${status.block_height}:${index}` };
            if (!summary.rune.name) summary.rune.name = reservedRuneName(status.block_height, index);
          }
        }
      } catch {
        // The etching still shows without its id.
      }
    }
    if (summary.rune?.mint && !summary.rune.name) {
      const info = await runeInfo(summary.rune.mint);
      if (info) summary.rune = { ...summary.rune, name: info.name, symbol: info.symbol };
    }
    return summary;
  }

  async function inscriptionContent(txid, index, depth = 0) {
    const key = `${txid}i${index}`;
    const hit = content.get(key);
    if (hit) return hit;
    const hex = await read(`/api/v1/tx/${txid}/hex`, 'text');
    let found = contentOf(parseTransaction(Buffer.from(hex, 'hex')), index);
    // The transaction itself says so; a delegate that could not be read proves nothing.
    const uninscribed = !found;
    if (found?.delegate && depth < 1) {
      const [, delegateTx, delegateIndex] = /^([0-9a-f]{64})i(\d+)$/.exec(found.delegate) || [];
      found = delegateTx ? await inscriptionContent(delegateTx, Number(delegateIndex), depth + 1).catch(() => null) : null;
    } else if (found?.delegate) {
      found = null;
    }
    if (!found) throw Object.assign(new Error('not-found'), { status: 404, uninscribed });
    content.set(key, found);
    contentBytes += found.body.length;
    while (contentBytes > CONTENT_BYTES_MAX && content.size > 1) {
      const [oldKey, old] = content.entries().next().value;
      content.delete(oldKey);
      contentBytes -= old.body.length;
    }
    return found;
  }

  /**
   * An inscription's bytes from the artwork cache, or from `load` the first
   * time. Hidden art is refused by id and by the hash of the full-size file.
   */
  async function visibleContent(id, { width = null, load, background = false }) {
    const list = hiddenNow();
    const refuse = () => {
      const error = new Error('hidden');
      error.status = 451;
      throw error;
    };
    if (list.has(id)) refuse();
    const key = `ord:${id}`;
    const full = media ? null : await load();
    if (list.size) {
      const whole = full || await media.get(key, load, { background });
      whole.sha256 ??= createHash('sha256').update(whole.body).digest('hex');
      if (list.has(whole.sha256)) refuse();
    }
    return full || media.get(key, load, { width, background });
  }

  /**
   * A rune's picture. Only an image counts: many etchings inscribe text or a
   * page, and some inscribe nothing. Both are a lasting answer, unlike a failed
   * read, which is thrown as it is so it can be tried again.
   */
  async function etchingImage(txid, width = null, background = false) {
    const none = () => Object.assign(new Error('no-artwork'), { status: 404, lasting: true });
    if (noArt.has(txid)) throw none();
    const remember = () => {
      noArt.add(txid);
      if (noArt.size > NO_ART_MAX) noArt.delete(noArt.values().next().value);
      return none();
    };
    const found = await visibleContent(`${txid}i0`, {
      width,
      background,
      load: () => inscriptionContent(txid, 0).catch((error) => { throw error.uninscribed ? remember() : error; }),
    });
    if (!/^image\//i.test(found.type)) throw remember();
    return found;
  }

  async function serve(request, response, route) {
    try {
      if (route.kind === 'content' || route.kind === 'etching') {
        const width = requestedWidth(request.url);
        const found = route.kind === 'etching'
          ? await etchingImage(route.txid, width)
          : await visibleContent(`${route.txid}i${route.index}`, { width, load: () => inscriptionContent(route.txid, route.index) });
        if (response.headersSent || response.destroyed) return;
        response.writeHead(200, {
          'content-type': found.type,
          'content-length': String(found.body.length),
          'cache-control': 'public, max-age=31536000, immutable',
          // Inscriptions are untrusted: no script, no network, no forms, even when opened directly.
          'content-security-policy': "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; font-src data:; media-src data: blob:; sandbox",
          'x-content-type-options': 'nosniff',
          'cross-origin-resource-policy': 'same-origin',
          'x-art-source': 'node',
        });
        response.end(request.method === 'HEAD' ? undefined : found.body);
        return;
      }
      const body = withoutHidden(route.kind === 'recent'
        ? await recentSummary()
        : route.kind === 'block'
          ? await blockSummary(route.hash)
          : await txSummary(route.txid), hiddenNow());
      if (response.headersSent || response.destroyed) return;
      const json = Buffer.from(JSON.stringify(body));
      response.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(json.length),
        'cache-control': route.kind === 'block' ? 'public, max-age=86400' : 'public, max-age=10',
        'x-content-type-options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : json);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      const status = error?.status === 404 || error?.status === 451 ? error.status : 502;
      response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': error?.lasting ? 'public, max-age=86400' : 'no-store',
      });
      response.end(JSON.stringify({ error: error?.lasting ? 'no-artwork' : status === 404 ? 'not-found' : status === 451 ? 'hidden' : 'upstream-unavailable' }));
    }
  }

  /** Rebuilds the recent list whenever the tip moves, so it is ready before anyone asks. */
  function warm(intervalMs = 20_000) {
    let lastTip = null;
    const tick = async () => {
      try {
        const hash = await read('/api/v1/blocks/tip/hash', 'text');
        if (!/^[0-9a-f]{64}$/.test(hash) || hash === lastTip) return;
        // A build that started before this tip may not include it, so wait for it and build again.
        if (recentInflight) await recentInflight.catch(() => {});
        await refreshRecent();
        lastTip = hash;
      } catch {
        // The next tick tries again.
      }
    };
    const timer = setInterval(tick, intervalMs);
    timer.unref?.();
    tick();
    return () => clearInterval(timer);
  }

  return { serve, warm, visibleContent, etchingImage, blockSummary, recentSummary, txSummary, inscriptionContent, runeInfo };
}

/** One answer for the last blocks: newest art first, activity totals, top tokens and new runes. */
export function mergeRecent(summaries, at) {
  const counts = {};
  const images = [];
  const etchings = [];
  const tokenRows = new Map();
  const mintRows = new Map();
  const labels = [];
  for (const s of summaries) {
    for (const [key, value] of Object.entries(s.counts || {})) counts[key] = (counts[key] || 0) + value;
    for (const image of s.images || []) if (images.length < 96) images.push({ ...image, height: s.height });
    for (const etch of s.etchings || []) if (etchings.length < 24) etchings.push({ ...etch, height: s.height });
    for (const t of s.tokens || []) {
      const key = `${t.protocol}:${t.tick.toLowerCase()}:${t.op}`;
      const row = tokenRows.get(key) || { ...t, count: 0 };
      row.count += t.count;
      tokenRows.set(key, row);
    }
    for (const m of s.mints || []) mintRows.set(m.id, (mintRows.get(m.id) || 0) + m.count);
    for (const l of s.labels || []) if (labels.length < 24) labels.push({ ...l, height: s.height });
  }
  return {
    generatedAt: new Date(at).toISOString(),
    blocks: summaries.map((s) => ({ hash: s.hash, height: s.height, txCount: s.txCount, counts: s.counts, images: (s.images || []).length })),
    counts,
    images,
    etchings,
    tokens: [...tokenRows.values()].sort((a, b) => b.count - a.count).slice(0, 12),
    mints: [...mintRows.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    labels,
  };
}
