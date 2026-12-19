/**
 * Recognises a public address by its shape, so a pasted address can open
 * straight away without asking which chain it belongs to. The full checksum
 * check happens on the page it opens.
 */
export type TrackChain = 'bitcoin' | 'dogecoin' | 'zcash';

const BASE58 = '[1-9A-HJ-NP-Za-km-z]';
const PATTERNS: readonly [TrackChain, RegExp][] = [
  ['bitcoin', /^(bc1[02-9ac-hj-np-z]{11,87}|BC1[02-9AC-HJ-NP-Z]{11,87})$/],
  ['bitcoin', new RegExp(`^[13]${BASE58}{25,34}$`)],
  ['dogecoin', new RegExp(`^[DA9]${BASE58}{33}$`)],
  ['zcash', new RegExp(`^t[13]${BASE58}{33}$`)],
];

export function trackChainFor(value: string): TrackChain | null {
  const address = value.trim();
  for (const [chain, pattern] of PATTERNS) {
    if (pattern.test(address)) {
      return chain;
    }
  }
  return null;
}

/** Satoshi's first address: the sample shown to people who have none at hand. */
export const SAMPLE_ADDRESS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
