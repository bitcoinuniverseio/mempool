/**
 * Reads protocol markers straight from a transaction's scripts.
 *
 * This is the fast lane of the live pulse. It needs only the base transaction
 * (inputs' witness and outputs' scripts), which our own node answers in
 * milliseconds, so the feed fills while the slower asset authority works.
 * Every marker here is a structural fact of the transaction, not a guess:
 *
 * - Runes: an output script that starts with OP_RETURN OP_13 (a runestone).
 * - Ordinals: a witness item that carries the inscription envelope
 *   OP_FALSE OP_IF "ord".
 * - BRC-20, TAP and Bitmap: an inscription whose body names that protocol.
 * - OP_RETURN: any other data carrier output.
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
const OP_RETURN_PREFIX = '6a';
const INSCRIPTION_ENVELOPE = '0063036f7264';
/** Bytes of an inscription body read for a protocol name; enough for any JSON header. */
const BODY_PEEK_BYTES = 1024;

export function detectProtocols(tx: BaseTransactionLike | null | undefined): DetectedProtocols {
  const ids = new Set<string>();
  const hints: string[] = [];

  let dataCarrier = false;
  for (const output of tx?.vout ?? []) {
    const script = (output?.scriptpubkey ?? '').toLowerCase();
    if (script.startsWith(RUNESTONE_PREFIX)) {
      ids.add('runes');
    } else if (script.startsWith(OP_RETURN_PREFIX)) {
      dataCarrier = true;
    }
  }
  if (ids.has('runes')) {
    hints.push('Runestone');
  } else if (dataCarrier) {
    ids.add('op_return');
    hints.push('Data output');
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
