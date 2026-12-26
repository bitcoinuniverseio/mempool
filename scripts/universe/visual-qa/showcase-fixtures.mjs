/**
 * What the gateway's chain showcase answers, for the Zcash and Dogecoin homes.
 *
 * Names are test names on purpose: a review screenshot must never pass for a
 * live market. Half the items carry no image, so the letter tile that stands in
 * for missing art is measured in every run too.
 */
const LOGO = {
  zcash: '/resources/universe/chains/zcash.png',
  dogecoin: '/resources/universe/chains/dogecoin.png',
};

const collection = (chain, n) => ({
  id: `sample-${chain}-${n}`,
  name: `Sample Collection ${n}`,
  image: n % 2 ? LOGO[chain] : null,
  supply: 10000,
  minted: 10000,
  progress: 1,
  owners: 1200 + n,
  floor: 0.5 * n,
  volume: 1000 * n,
  volume30d: 100 * n,
  change7d: n % 2 ? 4.2 : -3.1,
  protocol: chain === 'zcash' ? 'zrc-721' : 'doginals',
  website: null,
  x: null,
  market: null,
  description: null,
});

const token = (chain, n, rune = false) => ({
  id: `${rune ? 'RUNE' : 'TKN'}${n}`,
  tick: `${rune ? 'RUNE' : 'TKN'}${n}`,
  symbol: null,
  image: n % 2 ? LOGO[chain] : null,
  holders: 900 * n,
  supply: 21000000,
  minted: 21000000,
  progress: 1,
  price: 0.0004 * n,
  change24h: n % 2 ? 2.5 : -1.5,
  status: 'complete',
  protocol: rune ? 'runes' : chain === 'zcash' ? 'zrc-20' : 'drc-20',
  website: null,
  x: null,
});

const showcase = (chain) => ({
  chain,
  updatedAt: '2026-09-19T00:00:00.000Z',
  source: { name: 'Sample', ownNode: true, artFromOwnNode: true },
  stats: { collections: 6, tokens: 6, runes: 2, inscriptions: 1200 },
  collections: [1, 2, 3, 4, 5, 6].map((n) => collection(chain, n)),
  tokens: [1, 2, 3, 4, 5, 6].map((n) => token(chain, n)),
  runes: [1, 2].map((n) => token(chain, n, true)),
  art: [1, 2, 3, 4, 5, 6].map((n) => ({
    id: `${String(n).repeat(64)}i0`,
    image: LOGO[chain],
    label: `Sample ${n}`,
    price: null,
    height: 3000000 + n,
    number: n,
    at: null,
  })),
  artKind: 'newest',
});

export const showcaseFixtures = {
  '/api/v1/showcase/zcash': showcase('zcash'),
  '/api/v1/showcase/dogecoin': showcase('dogecoin'),
};
