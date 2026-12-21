/**
 * Versioned first-party Bitcoin Universe product registry & safe contextual URL builder.
 *
 * Rules:
 * - Only verified, active first-party production origins (never retired staging hosts).
 * - Never place secrets, mnemonics, private keys, xpubs, bearer tokens, PSBTs,
 *   or wallet signing requests into cross-app URLs.
 * - Preserve safe public navigation context (network, public collection slug,
 *   public Bitcoin block height) where supported by the target app.
 */

export const UNIVERSE_PRODUCT_REGISTRY_VERSION = 'universe-product-registry-v1';

export type UniverseProductId =
  | 'core'
  | 'explorer'
  | 'wallet'
  | 'inscribe'
  | 'zordinals'
  | 'stampdex'
  | 'bitmapworld';

export interface UniverseProductDefinition {
  readonly id: UniverseProductId;
  readonly name: string;
  readonly shortName: string;
  readonly purpose: string;
  readonly productionUrl: string;
  readonly origin: string;
  readonly owner: string;
  readonly current?: boolean;
}

export const UNIVERSE_PRODUCTS: readonly UniverseProductDefinition[] = [
  {
    id: 'core',
    name: 'Bitcoin Universe',
    shortName: 'Core',
    purpose: 'Home, collections & live markets',
    productionUrl: 'https://bitcoinuniverse.io',
    origin: 'https://bitcoinuniverse.io',
    owner: 'bitcoinuniverseio/core',
  },
  {
    id: 'explorer',
    name: 'Explorer',
    shortName: 'Explorer',
    purpose: 'Multi-chain blocks, receipts & protocols',
    productionUrl: 'https://explorer.bitcoinuniverse.io',
    origin: 'https://explorer.bitcoinuniverse.io',
    owner: 'bitcoinuniverseio/mempool',
    current: true,
  },
  {
    id: 'wallet',
    name: 'Wallet',
    shortName: 'Wallet',
    purpose: 'Self-custody extension & watch-only vault',
    productionUrl: 'https://wallet.bitcoinuniverse.io',
    origin: 'https://wallet.bitcoinuniverse.io',
    owner: 'bitcoinuniverseio/wallet',
  },
  {
    id: 'inscribe',
    name: 'Inscribe',
    shortName: 'Inscribe',
    purpose: 'Create inscriptions, runes & tokens',
    productionUrl: 'https://inscribe.bitcoinuniverse.io',
    origin: 'https://inscribe.bitcoinuniverse.io',
    owner: 'bitcoinuniverseio/inscribe',
  },
  {
    id: 'zordinals',
    name: 'Zordinals',
    shortName: 'Zordinals',
    purpose: 'Zcash inscriptions & ZRC-20',
    productionUrl: 'https://zordinals.run',
    origin: 'https://zordinals.run',
    owner: 'bitcoinuniverseio/zerdinals-and-zrunes',
  },
  {
    id: 'stampdex',
    name: 'StampDEX',
    shortName: 'StampDEX',
    purpose: 'Bitcoin Stamps & SRC-20 exchange',
    productionUrl: 'https://stampdex.fun',
    origin: 'https://stampdex.fun',
    owner: 'bitcoinuniverseio/stampdex',
  },
  {
    id: 'bitmapworld',
    name: 'Bitmapworld',
    shortName: 'Bitmapworld',
    purpose: 'Bitcoin Bitmap worlds & districts',
    productionUrl: 'https://bitmapworld.run',
    origin: 'https://bitmapworld.run',
    owner: 'bitcoinuniverseio/bitmap-universe',
  },
] as const;

export const ALLOWED_UNIVERSE_ORIGINS: ReadonlySet<string> = new Set(
  UNIVERSE_PRODUCTS.map((p) => p.origin),
);

const SENSITIVE_PATTERN = /\b(xprv|tprv|zprv|yprv|xpub|tpub|zpub|ypub|mnemonic|seed|psbt|bearer|token|secret|private|wif)\b/i;
const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/i;
const SAFE_HEIGHT_RE = /^(0|[1-9][0-9]{0,7})$/;

export interface UniverseNavigationContext {
  readonly pathname?: string;
  readonly network?: string;
}

/**
 * Builds a safe, allowlisted destination URL for switching from Explorer to
 * another verified Bitcoin Universe product while carrying only approved public
 * context and rejecting any sensitive material.
 */
export function buildUniverseProductUrl(
  product: UniverseProductDefinition,
  context: UniverseNavigationContext = {},
): string {
  if (!ALLOWED_UNIVERSE_ORIGINS.has(product.origin)) {
    return 'https://bitcoinuniverse.io';
  }
  if (product.id === 'explorer') {
    return '/';
  }

  const rawPath = typeof context.pathname === 'string' ? context.pathname.trim() : '';
  const pathOnly = rawPath.split(/[?#]/)[0] || '';
  if (SENSITIVE_PATTERN.test(rawPath)) {
    return product.productionUrl;
  }

  // Contextual public collection handoff to Core marketplace
  if (product.id === 'core') {
    const match = /^\/(?:es|pt|zh\/)?collection\/([^/]+)$/i.exec(pathOnly);
    if (match && SAFE_SLUG_RE.test(match[1])) {
      return `${product.origin}/collections/${encodeURIComponent(match[1])}`;
    }
    return product.productionUrl;
  }

  // Contextual public Bitcoin block height handoff to Bitmapworld
  if (product.id === 'bitmapworld') {
    const match = /^\/(?:es|pt|zh\/)?block\/([0-9]{1,8})$/.exec(pathOnly);
    if (match && SAFE_HEIGHT_RE.test(match[1])) {
      return `${product.origin}/?block=${encodeURIComponent(match[1])}`;
    }
    return product.productionUrl;
  }

  return product.productionUrl;
}
