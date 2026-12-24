/**
 * Words the generic sentence-case rule would get wrong. Everything else is
 * derived, so a field the overlay adds later still reads as English without
 * anyone having to add it here first.
 */
const KNOWN_WORDS: Record<string, string> = {
  txid: 'transaction id',
  txids: 'transaction ids',
  utxos: 'unspent outputs',
  vout: 'output index',
  vin: 'input index',
  drc20: 'DRC-20',
  zrc20: 'ZRC-20',
  id: 'ID',
  ids: 'IDs',
  hash: 'hash',
  ipfs: 'IPFS',
  json: 'JSON',
  url: 'URL',
  uri: 'URI',
  zip317: 'ZIP-317',
  tor: 'Tor',
  vb: 'vB',
  guix: 'Guix',
  cve: 'CVE',
  rpc: 'RPC',
  sha256: 'SHA-256',
};

/**
 * An API field name as a reader should see it. The `Atomic` suffix the
 * contract uses to mark exact-string transport is a wire detail, not a label,
 * so it is dropped here and the exactness is carried by the value instead.
 */
export function humanizeFieldName(key: string): string {
  const withoutSuffix = key.replace(/Atomic$/, '').replace(/Decimal$/, '');
  const words = withoutSuffix
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => KNOWN_WORDS[word] ?? word);
  if (!words.length) {
    return key;
  }
  const sentence = words.join(' ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
