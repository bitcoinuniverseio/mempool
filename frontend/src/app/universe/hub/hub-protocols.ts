import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';

export interface HubProtocol {
  readonly id: string;
  readonly name: string;
  readonly logo: string | null;
  readonly tile: 'light' | 'dark';
  /** Where the protocol's own artwork or tokens live in this explorer. */
  readonly showcase: string;
}

const FEATURED: ReadonlyArray<readonly [string, string, string]> = [
  ['ordinals', 'Ordinals', '/collections'],
  ['runes', 'Runes', '/tokens'],
  ['brc20', 'BRC-20', '/protocols/brc20'],
  ['alkanes', 'Alkanes', '/tokens?tab=alkanes'],
  ['bitmap', 'Bitmap', '/protocols/bitmap'],
  ['rare_sats', 'Rare sats', '/protocols/rare_sats'],
  ['stamps', 'Stamps', '/protocols/stamps'],
  ['atomicals_nft', 'Atomicals', '/protocols/atomicals_nft'],
  ['op_return', 'OP-20', '/tokens?tab=op20'],
  ['cat20', 'CAT-20', '/protocols/cat20'],
  ['tap', 'TAP', '/protocols/tap'],
  ['src20', 'SRC-20', '/protocols/src20'],
];

/** The protocols the home page and galleries lead with, with real logos. */
export const HUB_PROTOCOLS: readonly HubProtocol[] = FEATURED.map(([id, name, showcase]) => {
  const logo = protocolLogo(id);
  return { id, name, logo: logo?.src ?? null, tile: logo?.tile ?? 'dark', showcase };
});
