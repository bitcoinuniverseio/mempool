/**
 * The official mark shown beside a page title, chosen by route.
 *
 * Each image is the project's own mark, taken from its official GitHub
 * organisation or website and bundled under /resources/universe/brands/.
 * Routes that cover several projects, or none, get no mark: a mark is only
 * shown where the page is about that one project.
 */
export interface PageBrand {
  readonly src: string;
  readonly name: string;
}

const B = '/resources/universe/brands/';

/** Longest prefix wins. Prefixes are matched on whole path segments. */
const BRANDS: ReadonlyArray<readonly [string, PageBrand]> = [
  ['ark', { src: B + 'arkade.png', name: 'Arkade' }],
  ['protocols/bitcoin-staking', { src: B + 'babylon.png', name: 'Babylon' }],
  ['node', { src: B + 'bitcoin-core.png', name: 'Bitcoin Core' }],
  ['l2', { src: B + 'bitvm.png', name: 'BitVM' }],
  ['liquid', { src: B + 'blockstream.jpg', name: 'Liquid' }],
  ['tools/simplicity', { src: B + 'blockstream.jpg', name: 'Simplicity' }],
  ['simplicity', { src: B + 'blockstream.jpg', name: 'Simplicity' }],
  ['mining/decentralized/braidpool', { src: B + 'braidpool.png', name: 'Braidpool' }],
  ['mining/decentralized/datum', { src: B + 'ocean.png', name: 'OCEAN' }],
  ['mining/stratum-v2', { src: B + 'stratum-v2.png', name: 'Stratum V2' }],
  ['stratum', { src: B + 'stratum-v2.png', name: 'Stratum V2' }],
  ['ecash/cashu', { src: B + 'cashu.png', name: 'Cashu' }],
  ['ecash/fedimint', { src: B + 'fedimint.png', name: 'Fedimint' }],
  ['fractal', { src: B + 'fractal.svg', name: 'Fractal Bitcoin' }],
  ['lightning', { src: B + 'lightning.png', name: 'Lightning' }],
  ['payments/lightning-address', { src: B + 'lightning.png', name: 'Lightning' }],
  ['payments/lnurl', { src: B + 'lnurl.png', name: 'LNURL' }],
  ['taproot-assets', { src: B + 'lightninglabs.png', name: 'Lightning Labs' }],
  ['tools/timestamp', { src: B + 'opentimestamps.png', name: 'OpenTimestamps' }],
  ['intelligence/timestamps', { src: B + 'opentimestamps.png', name: 'OpenTimestamps' }],
  ['payments/payjoin', { src: B + 'payjoin.png', name: 'Payjoin' }],
  ['rgb', { src: B + 'rgb.jpg', name: 'RGB' }],
  ['payments/silent', { src: B + 'silent-payments.jpg', name: 'Silent Payments' }],
  ['utreexo', { src: B + 'utreexo.jpg', name: 'Utreexo' }],
  ['privacy/collaborative/wabisabi', { src: B + 'wasabi.png', name: 'Wasabi' }],
];

/** The mark for a router URL (with or without a network prefix), or null. */
export function pageBrandFor(url: string): PageBrand | null {
  const path = (url || '').split(/[?#]/)[0].replace(/^\/+|\/+$/g, '')
    .replace(/^(testnet4?|signet|regtest|liquid(testnet)?|dogecoin|zcash)\/(?=.)/, '');
  let best: PageBrand | null = null;
  let bestLength = -1;
  for (const [prefix, brand] of BRANDS) {
    if ((path === prefix || path.startsWith(prefix + '/')) && prefix.length > bestLength) {
      best = brand;
      bestLength = prefix.length;
    }
  }
  return best;
}
