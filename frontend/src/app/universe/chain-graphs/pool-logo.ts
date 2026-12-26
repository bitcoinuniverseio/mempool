/** Pools whose id differs from the name of the logo file we carry. */
const LOGO_FILES: Record<string, string> = {
  antpool: 'antpool',
  emcd: 'emcdpool',
  f2pool: 'f2pool',
  foundry: 'foundryusa',
  luxor: 'luxor',
  'mining-dutch': 'miningdutch',
  nicehash: 'nicehash',
  poolin: 'poolin',
  solopool: 'solopoolcom',
  viabtc: 'viabtc',
  '2miners': '2miners',
};

/** The pool's own logo, or null when we do not carry one. */
export function poolLogoPath(poolId: string | null | undefined): string | null {
  const file = poolId ? LOGO_FILES[poolId.toLowerCase()] : undefined;
  return file ? `/resources/mining-pools/${file}.svg` : null;
}
