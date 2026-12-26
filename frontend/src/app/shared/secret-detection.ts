/**
 * Shapes that must never be read as data.
 *
 * Key material names itself often enough to be caught: extended private
 * keys carry their version prefixes, WIF keys their version bytes, BIP38
 * passphrases begin 6P, and a recovery phrase is a long run of short words.
 * Anything matching is refused before it becomes a request, a log line, or
 * a stored entry, wherever the explorer accepts pasted text.
 */

const EXTENDED_KEY = /\b(xprv|yprv|zprv|vprv|tprv|uprv)[a-km-zA-HJ-NP-Z1-9]{20,}\b/;
const WIF_KEY = /\b[5KL][1-9A-HJ-NP-Za-km-z]{50,51}\b/;
const BIP38_PASSPHRASE = /\b6P[1-9A-HJ-NP-Za-km-z]{40,60}\b/;

/** True when the text looks like private key material. */
export function looksSecretLike(text: string): boolean {
  const value = (text ?? '').trim();
  if (!value) { return false; }

  if (EXTENDED_KEY.test(value)) { return true; }
  if (WIF_KEY.test(value)) { return true; }
  if (BIP38_PASSPHRASE.test(value)) { return true; }

  // A seed phrase: twelve or more space separated lowercase words, and
  // nothing else in the input.
  const words = value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (words.length >= 12 && words.every((word) => /^[a-z]{3,8}$/.test(word))) {
    return true;
  }
  return false;
}

/** Zcash spending and viewing keys, and private keys of test networks and Dogecoin. */
const NAMED_KEY = /^(?:secret-|zxview|uview|uivk|zivk)/i;
const OTHER_WIF = /^(?:[c9][1-9A-HJ-NP-Za-km-z]{50,51}|[6Q][1-9A-HJ-NP-Za-km-z]{50,51})$/;

/** True when the text is a key or a recovery phrase and has to be refused in words. */
export function isKeyMaterial(text: string): boolean {
  const value = (text ?? '').trim();
  return looksSecretLike(value) || NAMED_KEY.test(value) || OTHER_WIF.test(value);
}

/**
 * True when the text may turn into a key or a recovery phrase as it is typed.
 *
 * A search that asks the server on every pause would send a phrase word by
 * word long before it has twelve. So the start of a key and four plain words
 * in a row already stay in the browser. Nothing is lost: no address, id or
 * asset name looks like that.
 */
export function mayBecomeKeyMaterial(text: string): boolean {
  const value = (text ?? '').trim();
  if (isKeyMaterial(value)) { return true; }
  if (/^(?:[xyzvtu]prv|6P[1-9A-HJ-NP-Za-km-z]{8})/i.test(value)) { return true; }
  if (/^[5KLc9Q6][1-9A-HJ-NP-Za-km-z]{34,}$/.test(value) && !/^[0-9a-f]+$/.test(value)) { return true; }
  const words = value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  return words.length >= 4 && words.every(word => /^[a-z]{3,8}$/.test(word));
}
