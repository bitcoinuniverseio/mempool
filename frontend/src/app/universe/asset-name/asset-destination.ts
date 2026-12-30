/**
 * Where an asset named in a transaction or a block can be opened.
 *
 * Its own Explorer page when there is one, else its page in the market. The
 * id or ticker goes along unchanged, so the reader lands on the exact asset.
 * Being listed there says nothing about its price or whether it can be sold.
 */
export type AssetDestination =
  | { readonly kind: 'page'; readonly route: readonly [string, string] }
  | { readonly kind: 'market'; readonly url: string };

export interface NamedAsset {
  readonly protocolId: string;
  readonly assetId: string;
  readonly ticker?: string | null;
  readonly assetKind?: string;
}

const MARKET = 'https://bitcoinuniverse.io/trade/';
const PROTOCOL_ID = /^(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/;
const INSCRIPTION_ID = /^[0-9a-f]{64}i(0|[1-9][0-9]*)$/;
const RUNE_NAME = /^[A-Z]{1,28}$/;
const SAT = /^(0|[1-9][0-9]{0,15})$/;
/** Protocols whose market page is addressed by the ticker, which names one token. */
const BY_TICKER: ReadonlySet<string> = new Set(['brc20', 'tap', 'src20', 'arc20', 'op_return']);

export function assetDestination(
  asset: NamedAsset | null | undefined,
  chain: string,
  network: string,
): AssetDestination | null {
  if (!asset || chain !== 'bitcoin') {return null;}
  const { protocolId, assetId } = asset;
  if (protocolId === 'ordinals') {
    return INSCRIPTION_ID.test(assetId) ? { kind: 'page', route: ['/inscription', assetId] } : null;
  }
  if (protocolId === 'runes') {
    // Indexes name a rune by its id or by its spaced name; the page takes either.
    const reference = PROTOCOL_ID.test(assetId) ? assetId : assetId.replace(/[•.]/g, '');
    return PROTOCOL_ID.test(reference) || RUNE_NAME.test(reference) ? { kind: 'page', route: ['/rune', reference] } : null;
  }
  if (asset.assetKind === 'sat') {
    return SAT.test(assetId) ? { kind: 'page', route: ['/sat', assetId] } : null;
  }
  // The market opens mainnet tokens. A test token must never lead to a real one.
  if (network !== 'mainnet') {return null;}
  if (protocolId === 'alkanes') {
    return PROTOCOL_ID.test(assetId) ? { kind: 'market', url: MARKET + 'alkanes/' + encodeURIComponent(assetId) } : null;
  }
  // A name, a district or an item under the same protocol is not the token.
  if (asset.assetKind !== 'fungible' || !BY_TICKER.has(protocolId)) {return null;}
  const ticker = asset.ticker ?? '';
  // "." and ".." survive encoding and would change the path.
  return ticker.trim() && ticker !== '.' && ticker !== '..'
    ? { kind: 'market', url: MARKET + protocolId + '/' + encodeURIComponent(ticker) }
    : null;
}
