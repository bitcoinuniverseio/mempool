/**
 * Reads protocol markers straight from a transaction's scripts.
 *
 * This is the fast lane of the live pulse. It needs only the base transaction
 * (inputs' witness and outputs' scripts), which our own node answers in
 * milliseconds, so the feed fills while the slower asset authority works.
 * Every marker here is a structural fact of the transaction, not a guess:
 *
 * - Runes: an output script that starts with OP_RETURN OP_13 (a runestone).
 * - Alkanes: a runestone that carries the protocol field (tag 16383), which
 *   holds Alkanes protostones.
 * - Ordinals: a witness item that carries the inscription envelope
 *   OP_FALSE OP_IF "ord".
 * - BRC-20, TAP and Bitmap: an inscription whose body names that protocol.
 *
 * A plain OP_RETURN output is not reported: it is not a protocol by itself,
 * and the registry's `op_return` id names OP-20, which these bytes do not prove.
 */

export interface BaseTransactionLike {
  readonly txid?: string;
  readonly status?: { readonly confirmed?: boolean };
  readonly vin?: ReadonlyArray<{ readonly witness?: readonly string[] }>;
  readonly vout?: ReadonlyArray<{ readonly scriptpubkey?: string }>;
}

export interface DetectedProtocols {
  readonly protocolIds: readonly string[];
  /** A short plain-language description of what the markers show, or '' when nothing was found. */
  readonly hint: string;
}

const RUNESTONE_PREFIX = '6a5d';
/** Runestone field that carries protostones (Alkanes). */
const PROTOCOL_TAG = 16383;
const POINTER_TAG = 22;
const INSCRIPTION_ENVELOPE = '0063036f7264';
/** Bytes of an inscription body read for a protocol name; enough for any JSON header. */
const BODY_PEEK_BYTES = 1024;

export function detectProtocols(tx: BaseTransactionLike | null | undefined): DetectedProtocols {
  const ids = new Set<string>();
  const hints: string[] = [];

  for (const output of tx?.vout ?? []) {
    const script = (output?.scriptpubkey ?? '').toLowerCase();
    if (script.startsWith(RUNESTONE_PREFIX)) {
      const tags = runestoneTags(script);
      if (tags.includes(PROTOCOL_TAG)) {
        ids.add('alkanes');
        hints.push('Alkanes');
      }
      // Anything besides protostones and the pointer is a rune operation
      // (an etching, a mint or transfers), which an Alkanes call may also carry.
      if (!tags.includes(PROTOCOL_TAG) || tags.some(tag => tag !== PROTOCOL_TAG && tag !== POINTER_TAG)) {
        ids.add('runes');
        hints.push('Runestone');
      }
      break;
    }
  }

  for (const input of tx?.vin ?? []) {
    for (const item of input?.witness ?? []) {
      const hex = (item ?? '').toLowerCase();
      const at = hex.indexOf(INSCRIPTION_ENVELOPE);
      if (at < 0) {continue;}
      ids.add('ordinals');
      const body = asciiOf(hex.slice(at, at + BODY_PEEK_BYTES * 2));
      const meta = metaProtocol(body);
      if (meta) {
        ids.add(meta.id);
        hints.push(meta.hint);
      } else {
        hints.push('Inscription');
      }
    }
  }

  return { protocolIds: [...ids].sort(), hint: [...new Set(hints)].join(', ') };
}

function metaProtocol(body: string): { id: string; hint: string } | null {
  const protocol = /"p"\s*:\s*"([a-z0-9-]+)"/i.exec(body)?.[1]?.toLowerCase();
  const op = /"op"\s*:\s*"([a-z-]+)"/i.exec(body)?.[1]?.toLowerCase();
  const verb = op ? op.charAt(0).toUpperCase() + op.slice(1) : 'Inscription';
  if (protocol === 'brc-20') {return { id: 'brc20', hint: `BRC-20 ${verb.toLowerCase()}` };}
  if (protocol === 'tap') {return { id: 'tap', hint: `TAP ${verb.toLowerCase()}` };}
  if (/(?:^|[^0-9a-z])\d{1,7}\.bitmap/i.test(body)) {return { id: 'bitmap', hint: 'Bitmap' };}
  return null;
}

/** Printable ASCII of a hex string; other bytes become spaces so patterns cannot join across them. */
function asciiOf(hex: string): string {
  let out = '';
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const code = parseInt(hex.slice(i, i + 2), 16);
    out += code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : ' ';
  }
  return out;
}

/**
 * The field tags of a runestone, in order, ending with 0 when a body follows.
 * The payload is the data pushes after OP_RETURN OP_13, read as LEB128
 * integers in tag and value pairs. Returns [] for anything malformed.
 */
export function runestoneTags(scriptHex: string): number[] {
  const bytes = hexBytes(scriptHex);
  if (bytes.length < 2 || bytes[0] !== 0x6a || bytes[1] !== 0x5d) {return [];}
  const payload: number[] = [];
  let i = 2;
  while (i < bytes.length) {
    const op = bytes[i++];
    let size = -1;
    if (op >= 0x01 && op <= 0x4b) {size = op;}
    else if (op === 0x4c && i < bytes.length) {size = bytes[i++];}
    else if (op === 0x4d && i + 1 < bytes.length) {size = bytes[i] | (bytes[i + 1] << 8); i += 2;}
    if (size < 0 || i + size > bytes.length) {return [];}
    for (let k = 0; k < size; k++) {payload.push(bytes[i + k]);}
    i += size;
  }
  const ints: number[] = [];
  let value = 0;
  let shift = 0;
  for (const byte of payload) {
    // Tags are small; a value past 2^53 is clamped, which keeps tag positions right.
    value += (byte & 0x7f) * Math.pow(2, shift);
    shift += 7;
    if (!(byte & 0x80)) {
      ints.push(value);
      value = 0;
      shift = 0;
    }
    if (shift > 128) {return [];}
  }
  const tags: number[] = [];
  for (let t = 0; t < ints.length; t += 2) {
    // Tag 0 starts the body (transfers); it is reported once, then reading stops.
    tags.push(ints[t]);
    if (ints[t] === 0) {break;}
  }
  return tags;
}

function hexBytes(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) {out.push(parseInt(hex.slice(i, i + 2), 16));}
  return out;
}

