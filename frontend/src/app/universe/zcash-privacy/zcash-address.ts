import { blake2b } from '@noble/hashes/blake2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bech32, bech32m, createBase58check, hex } from '@scure/base';

/**
 * What a Zcash address says about itself, read in the browser.
 *
 * A private address has no public balance, so there is nothing to look up. But
 * its text still proves that it was copied whole, and a unified address (u1)
 * lists the ways it can be paid. When one of them is a public t address, that
 * part can be looked up. Nothing here is sent anywhere, and no key is asked
 * for or accepted.
 */

export type ZcashNetwork = 'mainnet' | 'testnet' | 'regtest';
export type ZcashReceiverKind = 'p2pkh' | 'p2sh' | 'sapling' | 'orchard' | 'unknown';

export interface ZcashReceiver {
  readonly kind: ZcashReceiverKind;
  readonly typecode: number;
  /** The address of a public receiver on its own, which the chain can answer for. */
  readonly transparentAddress: string | null;
}

export type ZcashAddress =
  | { readonly state: 'valid'; readonly kind: 'transparent' | 'transparent-only' | 'sapling' | 'unified' | 'sprout'; readonly network: ZcashNetwork; readonly receivers: readonly ZcashReceiver[] }
  /** Looks like a Zcash address, but a character is wrong or missing. */
  | { readonly state: 'damaged' }
  /** Whole, but it needs something this page does not know. It must not be paid blindly. */
  | { readonly state: 'needs-newer-software' }
  /** A key that can read or spend. It is not kept, shown or read any further. */
  | { readonly state: 'is-a-key' }
  | { readonly state: 'not-zcash' };

const base58 = createBase58check(sha256);
const NETWORKS: readonly { network: ZcashNetwork; unified: string; sapling: string; tex: string }[] = [
  { network: 'mainnet', unified: 'u', sapling: 'zs', tex: 'tex' },
  { network: 'testnet', unified: 'utest', sapling: 'ztestsapling', tex: 'textest' },
  { network: 'regtest', unified: 'uregtest', sapling: 'zregtestsapling', tex: 'texregtest' },
];
/** Test networks share their first bytes, so those read as testnet. */
const BASE58: Readonly<Record<string, { kind: 'p2pkh' | 'p2sh' | 'sprout'; network: ZcashNetwork; bytes: number }>> = {
  '1cb8': { kind: 'p2pkh', network: 'mainnet', bytes: 20 },
  '1cbd': { kind: 'p2sh', network: 'mainnet', bytes: 20 },
  '1d25': { kind: 'p2pkh', network: 'testnet', bytes: 20 },
  '1cba': { kind: 'p2sh', network: 'testnet', bytes: 20 },
  '169a': { kind: 'sprout', network: 'mainnet', bytes: 64 },
  '16b6': { kind: 'sprout', network: 'testnet', bytes: 64 },
};
const KEYS = /^(?:secret-|zxview|uview|uivk|zivk|SK[1-9A-HJ-NP-Za-km-z]{50}|ZiVK)/;
const SHAPE = /^(?:zs1|ztestsapling1|zregtestsapling1|u1|utest1|uregtest1|tex1|textest1|texregtest1)[0-9a-z]{20,}$/i;
const BASE58_SHAPE = /^(?:t[123mn][1-9A-HJ-NP-Za-km-z]{33}|z[ct][1-9A-HJ-NP-Za-km-z]{93})$/;
/** Room for every receiver known today and several unknown ones. */
const MAX_LENGTH = 1_024;
const PADDING = 16;
const LENGTHS: Readonly<Record<number, number>> = { 0: 20, 1: 20, 2: 43, 3: 43 };
const KINDS: readonly ZcashReceiverKind[] = ['p2pkh', 'p2sh', 'sapling', 'orchard'];

const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const xor = (a: Uint8Array, b: Uint8Array): Uint8Array => a.map((byte, i) => byte ^ b[i]);

function shortHash(round: number, input: Uint8Array, length: number): Uint8Array {
  return blake2b(input, { dkLen: length, personalization: Uint8Array.from([...text('UA_F4Jumble_H'), round, 0, 0]) });
}

function longHash(round: number, input: Uint8Array, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let part = 0; part * 64 < length; part++) {
    const block = blake2b(input, { dkLen: 64, personalization: Uint8Array.from([...text('UA_F4Jumble_G'), round, part & 0xff, part >> 8]) });
    out.set(block.subarray(0, Math.min(64, length - part * 64)), part * 64);
  }
  return out;
}

/** Undoes the mixing of ZIP 316, which spreads every byte over the whole address. */
function unjumble(mixed: Uint8Array): Uint8Array {
  const left = Math.min(64, Math.floor(mixed.length / 2));
  const c = mixed.slice(0, left);
  const d = mixed.slice(left);
  const y = xor(c, shortHash(1, d, left));
  const x = xor(d, longHash(1, y, d.length));
  const a = xor(y, shortHash(0, x, left));
  return Uint8Array.from([...a, ...xor(x, longHash(0, a, d.length))]);
}

function compactSize(bytes: Uint8Array, at: number): { value: number; next: number } | null {
  const first = bytes[at];
  if (first === undefined) { return null; }
  if (first < 0xfd) { return { value: first, next: at + 1 }; }
  const width = first === 0xfd ? 2 : first === 0xfe ? 4 : 0;
  if (!width || at + 1 + width > bytes.length) { return null; }
  let value = 0;
  for (let i = width; i > 0; i--) { value = value * 256 + bytes[at + i]; }
  // A number written longer than needed is not allowed.
  return value < (width === 2 ? 0xfd : 0x10000) ? null : { value, next: at + 1 + width };
}

function transparentAddress(kind: 'p2pkh' | 'p2sh', network: ZcashNetwork, hash: Uint8Array): string {
  const prefix = Object.keys(BASE58).find(key => BASE58[key].kind === kind && BASE58[key].network === (network === 'mainnet' ? 'mainnet' : 'testnet'))!;
  return base58.encode(Uint8Array.from([...hex.decode(prefix), ...hash]));
}

function readUnified(value: string, prefix: string, network: ZcashNetwork): ZcashAddress {
  const mixed = bech32m.fromWords(bech32m.decode(value as `${string}1${string}`, MAX_LENGTH).words);
  if (mixed.length < 48) { return { state: 'damaged' }; }
  const plain = unjumble(mixed);
  const padding = new Uint8Array(PADDING);
  padding.set(text(prefix));
  if (plain.slice(-PADDING).some((byte, i) => byte !== padding[i])) { return { state: 'damaged' }; }
  const body = plain.slice(0, -PADDING);
  const receivers: ZcashReceiver[] = [];
  let last = -1;
  for (let at = 0; at < body.length;) {
    const type = compactSize(body, at);
    const size = type && compactSize(body, type.next);
    if (!type || !size || size.next + size.value > body.length || type.value <= last) { return { state: 'damaged' }; }
    const data = body.slice(size.next, size.next + size.value);
    at = size.next + size.value;
    last = type.value;
    if (type.value >= 0xe0 && type.value <= 0xfc) { return { state: 'needs-newer-software' }; }
    const kind = KINDS[type.value] ?? 'unknown';
    if (kind !== 'unknown' && data.length !== LENGTHS[type.value]) { return { state: 'damaged' }; }
    receivers.push({ kind, typecode: type.value, transparentAddress: kind === 'p2pkh' || kind === 'p2sh' ? transparentAddress(kind, network, data) : null });
  }
  const has = (kind: ZcashReceiverKind) => receivers.some(receiver => receiver.kind === kind);
  // The rules ask for a private receiver, and for one public receiver at most.
  if (!receivers.length || (has('p2pkh') && has('p2sh')) || receivers.every(receiver => receiver.transparentAddress !== null)) { return { state: 'damaged' }; }
  return { state: 'valid', kind: 'unified', network, receivers };
}

function readBech32(value: string): ZcashAddress {
  const prefix = value.slice(0, value.lastIndexOf('1'));
  const entry = NETWORKS.find(item => [item.unified, item.sapling, item.tex].includes(prefix));
  if (!entry) { return { state: 'damaged' }; }
  if (prefix === entry.unified) { return readUnified(value, prefix, entry.network); }
  const sapling = prefix === entry.sapling;
  const coder = sapling ? bech32 : bech32m;
  const data = coder.fromWords(coder.decode(value as `${string}1${string}`, MAX_LENGTH).words);
  if (data.length !== (sapling ? 43 : 20)) { return { state: 'damaged' }; }
  return sapling
    ? { state: 'valid', kind: 'sapling', network: entry.network, receivers: [{ kind: 'sapling', typecode: 2, transparentAddress: null }] }
    : { state: 'valid', kind: 'transparent-only', network: entry.network, receivers: [{ kind: 'p2pkh', typecode: 0, transparentAddress: transparentAddress('p2pkh', entry.network, data) }] };
}

function readBase58(value: string): ZcashAddress {
  const bytes = base58.decode(value);
  const entry = BASE58[hex.encode(bytes.slice(0, 2))];
  if (!entry || bytes.length !== entry.bytes + 2) { return { state: 'damaged' }; }
  return entry.kind === 'sprout'
    ? { state: 'valid', kind: 'sprout', network: entry.network, receivers: [] }
    : { state: 'valid', kind: 'transparent', network: entry.network, receivers: [{ kind: entry.kind, typecode: entry.kind === 'p2pkh' ? 0 : 1, transparentAddress: value }] };
}

export function inspectZcashAddress(input: string): ZcashAddress {
  const value = (input ?? '').trim();
  if (KEYS.test(value)) { return { state: 'is-a-key' }; }
  if (value.length > MAX_LENGTH) { return { state: 'not-zcash' }; }
  try {
    // Capitals are allowed when every letter is one, as in a QR code.
    if (SHAPE.test(value)) { return value === value.toLowerCase() || value === value.toUpperCase() ? readBech32(value.toLowerCase()) : { state: 'damaged' }; }
    if (BASE58_SHAPE.test(value)) { return readBase58(value); }
  } catch {
    return { state: 'damaged' };
  }
  return { state: 'not-zcash' };
}
