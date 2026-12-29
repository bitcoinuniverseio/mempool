/**
 * On-chain art and protocol activity, read straight from our own node.
 *
 * The asset overlay depends on ord, which answers slowly while it catches up,
 * so every asset view used to sit empty. Everything here needs only the raw
 * bytes our Bitcoin node already serves in well under a second:
 *
 *   - Inscriptions: the ord envelope (OP_FALSE OP_IF "ord" ... OP_ENDIF) in a
 *     taproot script path spend. Content type and body are decoded exactly as
 *     ord does, so `<txid>i<n>` matches ord's inscription id.
 *   - Runes: the runestone (OP_RETURN OP_13) in an output. Etchings carry the
 *     new rune's name, spacers and symbol; mints carry the rune id.
 *   - BRC-20, TAP and Bitmap: an inscription whose body names that protocol.
 *
 * Nothing here guesses. Unknown or malformed data is skipped, never reported.
 */

import { createHash } from 'node:crypto';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

/** Content types served by the content route. Others are counted but not served. */
const SERVABLE = /^(image\/(png|jpeg|gif|webp|avif|svg\+xml|bmp)|text\/plain|application\/json|text\/html|text\/markdown|text\/css|application\/javascript|text\/javascript|audio\/(mpeg|wav|ogg|mp4)|video\/(mp4|webm)|model\/gltf-binary|font\/(woff2?|ttf|otf))$/;
const IMAGE = /^image\/(png|jpeg|gif|webp|avif|svg\+xml|bmp)$/;
const BODY_MAX = 4 * 1024 * 1024;

// ---------------------------------------------------------------- bytes

class Reader {
  constructor(buf, at = 0) {
    this.buf = buf;
    this.at = at;
  }
  need(n) {
    if (this.at + n > this.buf.length) throw new RangeError('truncated');
  }
  u8() {
    this.need(1);
    return this.buf[this.at++];
  }
  skip(n) {
    this.need(n);
    this.at += n;
  }
  bytes(n) {
    this.need(n);
    const out = this.buf.subarray(this.at, this.at + n);
    this.at += n;
    return out;
  }
  varint() {
    const first = this.u8();
    if (first < 0xfd) return first;
    if (first === 0xfd) { this.need(2); const v = this.buf.readUInt16LE(this.at); this.at += 2; return v; }
    if (first === 0xfe) { this.need(4); const v = this.buf.readUInt32LE(this.at); this.at += 4; return v; }
    this.need(8);
    const v = Number(this.buf.readBigUInt64LE(this.at));
    this.at += 8;
    return v;
  }
}

function sha256d(buf) {
  return createHash('sha256').update(createHash('sha256').update(buf).digest()).digest();
}

/**
 * Parses one serialized transaction at the reader's position.
 * Returns the txid, every input's witness stack and every output's script.
 */
function readTransaction(r) {
  const start = r.at;
  r.skip(4);
  let segwit = false;
  if (r.buf[r.at] === 0x00 && r.buf[r.at + 1] === 0x01) {
    segwit = true;
    r.skip(2);
  }
  const bodyStart = r.at;
  const inputCount = r.varint();
  const inputs = [];
  for (let i = 0; i < inputCount; i++) {
    r.skip(36);
    r.skip(r.varint());
    r.skip(4);
    inputs.push({ witness: [] });
  }
  const outputCount = r.varint();
  const outputs = [];
  for (let i = 0; i < outputCount; i++) {
    r.skip(8);
    outputs.push({ script: r.bytes(r.varint()) });
  }
  const bodyEnd = r.at;
  if (segwit) {
    for (const input of inputs) {
      const items = r.varint();
      for (let j = 0; j < items; j++) input.witness.push(r.bytes(r.varint()));
    }
  }
  const lockStart = r.at;
  r.skip(4);
  const stripped = segwit
    ? Buffer.concat([r.buf.subarray(start, start + 4), r.buf.subarray(bodyStart, bodyEnd), r.buf.subarray(lockStart, lockStart + 4)])
    : r.buf.subarray(start, r.at);
  const txid = Buffer.from(sha256d(stripped)).reverse().toString('hex');
  return { txid, inputs, outputs };
}

export function parseTransaction(buf) {
  return readTransaction(new Reader(buf));
}

export function parseBlock(buf) {
  const r = new Reader(buf);
  r.skip(80);
  const count = r.varint();
  const txs = [];
  for (let i = 0; i < count; i++) txs.push(readTransaction(r));
  return txs;
}

// ---------------------------------------------------------------- script

/** Script instructions: { op, data } where data is set for pushes (OP_0 pushes an empty buffer). */
function* instructions(script) {
  let at = 0;
  while (at < script.length) {
    const op = script[at++];
    if (op === 0x00) { yield { op, data: Buffer.alloc(0) }; continue; }
    if (op >= 0x01 && op <= 0x4b) {
      if (at + op > script.length) return;
      yield { op, data: script.subarray(at, at + op) };
      at += op;
      continue;
    }
    if (op >= 0x4c && op <= 0x4e) {
      const width = op === 0x4c ? 1 : op === 0x4d ? 2 : 4;
      if (at + width > script.length) return;
      const len = width === 1 ? script[at] : width === 2 ? script.readUInt16LE(at) : script.readUInt32LE(at);
      at += width;
      if (at + len > script.length) return;
      yield { op, data: script.subarray(at, at + len) };
      at += len;
      continue;
    }
    // OP_1NEGATE and OP_1..OP_16 push a small number, which ord reads as a one-byte push.
    if (op === 0x4f) { yield { op, data: Buffer.from([0x81]) }; continue; }
    if (op >= 0x51 && op <= 0x60) { yield { op, data: Buffer.from([op - 0x50]) }; continue; }
    yield { op, data: null };
  }
}

/** The tapscript of a script path spend, or null. */
function tapscriptOf(witness) {
  if (!witness || witness.length < 2) return null;
  const hasAnnex = witness.length >= 3 && witness[witness.length - 1][0] === 0x50;
  return witness[witness.length - (hasAnnex ? 3 : 2)] || null;
}

/** Every ord envelope in a script, in order. */
function envelopesIn(script) {
  const ops = [...instructions(script)];
  const found = [];
  for (let i = 0; i + 2 < ops.length; i++) {
    if (!(ops[i].op === 0x00 && ops[i + 1].op === 0x63 && ops[i + 2].data && ops[i + 2].data.toString('latin1') === 'ord')) continue;
    const pushes = [];
    let j = i + 3;
    let closed = false;
    for (; j < ops.length; j++) {
      if (ops[j].op === 0x68) { closed = true; break; }
      if (!ops[j].data) break;
      pushes.push(ops[j].data);
    }
    if (closed) found.push(fieldsOf(pushes));
    i = j;
  }
  return found;
}

/** The inscription id a delegate field names: a reversed txid and an optional little-endian index. */
function delegateId(value) {
  if (!value || value.length < 32 || value.length > 36) return null;
  const txid = Buffer.from(value.subarray(0, 32)).reverse().toString('hex');
  let index = 0;
  for (let i = value.length - 1; i >= 32; i--) index = index * 256 + value[i];
  return `${txid}i${index}`;
}

function fieldsOf(pushes) {
  const fields = new Map();
  let body = null;
  for (let k = 0; k < pushes.length; k++) {
    const tag = pushes[k];
    if (tag.length === 0) {
      body = Buffer.concat(pushes.slice(k + 1));
      break;
    }
    const value = pushes[k + 1];
    if (value === undefined) break;
    const key = tag.length === 1 ? tag[0] : -1;
    if (key >= 0) {
      if (!fields.has(key)) fields.set(key, []);
      fields.get(key).push(value);
    }
    k++;
  }
  const first = (key) => (fields.get(key) || [])[0];
  const contentType = first(1) ? first(1).toString('utf8').trim().toLowerCase() : '';
  const encoding = first(9) ? first(9).toString('utf8').trim().toLowerCase() : '';
  const metaprotocol = first(7) ? first(7).toString('utf8').trim() : '';
  const delegate = delegateId(first(11));
  return { contentType, encoding, metaprotocol, delegate, body: body || Buffer.alloc(0) };
}

/** Every inscription a transaction reveals, numbered as ord numbers them. */
export function inscriptionsOf(tx) {
  const out = [];
  let index = 0;
  for (const input of tx.inputs) {
    const script = tapscriptOf(input.witness);
    if (!script) continue;
    for (const envelope of envelopesIn(script)) {
      out.push({ id: `${tx.txid}i${index}`, txid: tx.txid, index, ...envelope });
      index++;
    }
  }
  return out;
}

/** The decoded body of an inscription, or null when it cannot be decoded within limits. */
export function decodedBody(inscription) {
  const { encoding, body } = inscription;
  try {
    if (!encoding) return body;
    if (encoding === 'br') return brotliDecompressSync(body, { maxOutputLength: BODY_MAX });
    if (encoding === 'gzip') return gunzipSync(body, { maxOutputLength: BODY_MAX });
  } catch {
    return null;
  }
  return null;
}

// ---------------------------------------------------------------- runes

function leb128s(payload) {
  const values = [];
  let value = 0n;
  let shift = 0n;
  for (const byte of payload) {
    value |= BigInt(byte & 0x7f) << shift;
    if (byte & 0x80) {
      shift += 7n;
      if (shift > 126n) return null;
    } else {
      values.push(value);
      value = 0n;
      shift = 0n;
    }
  }
  return shift === 0n ? values : null;
}

export function runeName(n, spacers = 0n) {
  let v = n + 1n;
  let name = '';
  while (v > 0n) {
    name = String.fromCharCode(65 + Number((v - 1n) % 26n)) + name;
    v = (v - 1n) / 26n;
  }
  let spaced = '';
  for (let i = 0; i < name.length; i++) {
    spaced += name[i];
    if (i < name.length - 1 && (spacers >> BigInt(i)) & 1n) spaced += '•';
  }
  return spaced;
}

/** First reserved rune number: etchings that pick no name get one from their block and position. */
const RESERVED_RUNE = 6402364363415443603228541259936211926n;

/** The name ord gives an etching that names no rune: from its block height and position. */
export function reservedRuneName(height, index) {
  return runeName(RESERVED_RUNE + ((BigInt(height) << 32n) | BigInt(index)));
}

/** The runestone in a transaction: etching name and symbol, mint id, or null. */
export function runestoneOf(tx) {
  for (const output of tx.outputs) {
    const s = output.script;
    if (s.length < 2 || s[0] !== 0x6a || s[1] !== 0x5d) continue;
    const pushes = [];
    for (const ins of instructions(s.subarray(2))) {
      if (!ins.data) return { kind: 'runestone' };
      pushes.push(ins.data);
    }
    const ints = leb128s(Buffer.concat(pushes));
    if (!ints) return { kind: 'runestone' };
    const fields = new Map();
    let body = false;
    for (let i = 0; i + 1 < ints.length; i += 2) {
      const tag = ints[i];
      if (tag === 0n) { body = true; break; }
      if (!fields.has(tag)) fields.set(tag, []);
      fields.get(tag).push(ints[i + 1]);
    }
    const flags = (fields.get(2n) || [0n])[0];
    const out = { kind: 'runestone' };
    // Tag 16383 carries Alkanes protostones. A stone with nothing else but the
    // pointer (tag 22) moves no runes, so it counts as Alkanes only.
    if (fields.has(16383n)) {
      out.alkanes = true;
      out.runeOps = body || [...fields.keys()].some((tag) => tag !== 16383n && tag !== 22n);
    }
    if (flags & 1n) {
      out.kind = 'etch';
      const rune = (fields.get(4n) || [])[0];
      if (rune !== undefined && rune < 26n ** 28n) out.name = runeName(rune, (fields.get(3n) || [0n])[0]);
      const symbol = (fields.get(5n) || [])[0];
      if (symbol !== undefined && symbol <= 0x10ffffn) {
        try { out.symbol = String.fromCodePoint(Number(symbol)); } catch { /* not a character */ }
      }
    }
    const mint = fields.get(20n);
    if (mint && mint.length >= 2) {
      if (out.kind === 'runestone') out.kind = 'mint';
      out.mint = `${mint[0]}:${mint[1]}`;
    }
    return out;
  }
  return null;
}

// ---------------------------------------------------------------- protocols

function kindOf(contentType) {
  const base = contentType.split(';')[0].trim();
  if (IMAGE.test(base)) return 'image';
  if (base === 'text/html') return 'html';
  if (base === 'text/plain' || base === 'text/markdown') return 'text';
  if (base === 'application/json') return 'json';
  if (base.startsWith('audio/')) return 'audio';
  if (base.startsWith('video/')) return 'video';
  if (base.startsWith('model/')) return '3d';
  return 'other';
}

/** BRC-20, TAP, Bitmap or a short name, read from a small text body. */
export function textProtocolOf(body) {
  if (!body || body.length > 2048) return null;
  const text = body.toString('utf8').trim();
  if (/^\d{1,7}\.bitmap$/i.test(text)) return { protocol: 'bitmap', label: text.toLowerCase() };
  if (text.startsWith('{')) {
    try {
      const json = JSON.parse(text);
      const p = String(json?.p || '').toLowerCase();
      const op = String(json?.op || '').toLowerCase();
      const tick = String(json?.tick ?? '').slice(0, 32);
      const amt = json?.amt !== undefined ? String(json.amt).slice(0, 40) : json?.max !== undefined ? String(json.max).slice(0, 40) : null;
      if (p === 'brc-20' && tick && /^(deploy|mint|transfer)$/.test(op)) return { protocol: 'brc20', op, tick, ...(amt ? { amt } : {}) };
      if (p === 'tap' && tick) return { protocol: 'tap', op: op.replace(/^token-/, ''), tick, ...(amt ? { amt } : {}) };
    } catch {
      return null;
    }
    return null;
  }
  if (/^[\p{L}\p{N}_-]{1,40}\.(sats|btc|x|unisat|ord|xbt|bitter)$/iu.test(text)) return { protocol: 'names', label: text.toLowerCase() };
  return null;
}

/**
 * The art and protocol activity of a list of parsed transactions.
 * `imageLimit` caps the gallery, newest-first order is the block's order.
 */
export function summarize(txs, imageLimit = 240) {
  const counts = { inscriptions: 0, images: 0, runes: 0, alkanes: 0, etchings: 0, brc20: 0, tap: 0, bitmap: 0, names: 0, text: 0, html: 0, other: 0 };
  const images = [];
  const etchings = [];
  const ticks = new Map();
  const mints = new Map();
  const labels = [];
  for (const tx of txs) {
    const stone = runestoneOf(tx);
    if (stone) {
      if (stone.alkanes) counts.alkanes++;
      if (!stone.alkanes || stone.runeOps) counts.runes++;
      if (stone.kind === 'etch') {
        counts.etchings++;
        if (stone.name && etchings.length < 24) etchings.push({ txid: tx.txid, name: stone.name, symbol: stone.symbol || null });
      }
      if (stone.mint) mints.set(stone.mint, (mints.get(stone.mint) || 0) + 1);
    }
    for (const ins of inscriptionsOf(tx)) {
      counts.inscriptions++;
      const kind = ins.delegate ? 'other' : kindOf(ins.contentType);
      if (kind === 'image') {
        counts.images++;
        if (images.length < imageLimit) images.push({ id: ins.id, type: ins.contentType.split(';')[0], size: ins.body.length });
        continue;
      }
      if (kind === 'text' || kind === 'json') {
        const meta = textProtocolOf(ins.encoding ? decodedBody(ins) : ins.body);
        if (meta && (meta.protocol === 'brc20' || meta.protocol === 'tap')) {
          counts[meta.protocol]++;
          const key = `${meta.protocol}:${meta.tick.toLowerCase()}:${meta.op}`;
          const row = ticks.get(key) || { protocol: meta.protocol, tick: meta.tick, op: meta.op, count: 0, id: ins.id };
          row.count++;
          ticks.set(key, row);
          continue;
        }
        if (meta) {
          counts[meta.protocol]++;
          if (labels.length < 24) labels.push({ id: ins.id, protocol: meta.protocol, label: meta.label });
          continue;
        }
        counts.text++;
        continue;
      }
      counts[kind === 'html' ? 'html' : 'other']++;
    }
  }
  const tokens = [...ticks.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  const runeMints = [...mints.entries()].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count).slice(0, 12);
  return { counts, images, etchings, tokens, mints: runeMints, labels };
}

/** The inscription `<txid>i<n>` in a parsed transaction, with its decoded body, or null. */
export function contentOf(tx, index) {
  const ins = inscriptionsOf(tx).find((item) => item.index === index);
  if (!ins) return null;
  if (ins.delegate) return { delegate: ins.delegate };
  const type = ins.contentType.split(';')[0].trim();
  if (!SERVABLE.test(type)) return null;
  const body = decodedBody(ins);
  if (!body || body.length > BODY_MAX) return null;
  const charset = /charset=/.test(ins.contentType) ? ins.contentType : (type.startsWith('text/') || type === 'application/json' ? `${type}; charset=utf-8` : type);
  return { type: charset, body };
}

/**
 * True when the transaction itself proves `<txid>i<n>` has no content: it
 * holds no ord envelope at all, or that one carries no body and no delegate.
 * False means only that this reader cannot tell.
 */
export function provesNoContent(tx, index) {
  const ins = inscriptionsOf(tx).find((item) => item.index === index);
  if (ins) return !ins.delegate && ins.body.length === 0;
  return !tx.inputs.some((input) => (input.witness || []).some((item) => item.includes('ord')));
}

/** Transaction summary: inscriptions (with kind), runestone and token operations. */
export function transactionSummary(tx) {
  const items = inscriptionsOf(tx).map((ins) => {
    const kind = ins.delegate ? 'delegate' : kindOf(ins.contentType);
    const row = { id: ins.id, type: ins.contentType.split(';')[0] || null, kind, size: ins.body.length };
    if (ins.delegate) row.delegate = ins.delegate;
    if (kind === 'text' || kind === 'json') {
      const body = ins.encoding ? decodedBody(ins) : ins.body;
      const meta = textProtocolOf(body);
      if (meta) Object.assign(row, meta);
      else if (body && body.length <= 280) row.text = body.toString('utf8');
    }
    if (ins.metaprotocol) row.metaprotocol = ins.metaprotocol.slice(0, 40);
    return row;
  });
  return { txid: tx.txid, inscriptions: items, rune: runestoneOf(tx) };
}
