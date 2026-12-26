/**
 * The sections of the chain guide, in page order.
 *
 * One typed list so the section links, the deep links and the regression spec
 * agree on which sections exist for which chain. The words live in the
 * template, which keeps them inside i18n extraction.
 */

export type DocsChain = 'dogecoin' | 'zcash';

export interface DocsSection {
  /** The anchor id, the route segment, and the spec's key, all one string. */
  readonly id: string;
  readonly title: string;
  readonly chainScope: 'both' | DocsChain;
}

export const DOCS_SECTIONS: readonly DocsSection[] = [
  { id: 'explore', title: $localize`:@@universe.docs.nav-explore:Explore`, chainScope: 'both' },
  { id: 'payments', title: $localize`:@@universe.docs.nav-payments:Payments`, chainScope: 'both' },
  { id: 'fees', title: $localize`:@@universe.docs.nav-fees:Fees`, chainScope: 'both' },
  { id: 'mining', title: $localize`:@@universe.docs.nav-mining:Mining`, chainScope: 'both' },
  { id: 'privacy', title: $localize`:@@universe.docs.nav-privacy:Privacy`, chainScope: 'zcash' },
  { id: 'api', title: $localize`:@@universe.docs.nav-api:API`, chainScope: 'both' },
];

/**
 * Section names the longer page used to have. Links to them are out in the
 * world, so each one still lands on the part that answers it.
 */
const FORMER_SECTIONS: Readonly<Record<string, string>> = {
  overview: 'explore',
  dashboard: 'explore',
  lookups: 'explore',
  charts: 'explore',
  timeline: 'payments',
  'candidate-blocks': 'payments',
  mempool: 'payments',
  'pool-attribution': 'mining',
  freshness: 'api',
  versions: 'api',
};

/** The sections a chain's docs page shows, in page order. */
export function docsSectionsFor(chain: DocsChain): readonly DocsSection[] {
  return DOCS_SECTIONS.filter(
    (section) => section.chainScope === 'both' || section.chainScope === chain
  );
}

/** The section a link asks for, following a renamed one, or null. */
export function resolveDocsSection(
  chain: DocsChain,
  requested: string | null
): string | null {
  if (!requested) {
    return null;
  }
  const id = FORMER_SECTIONS[requested] ?? requested;
  return docsSectionsFor(chain).some((section) => section.id === id) ? id : null;
}

export interface DocsEndpoint {
  readonly label: string;
  /** The path after the chain, without the network. */
  readonly path: string;
  /** Whether the path answers as it stands, so it can be opened. */
  readonly open: boolean;
}

export function docsEndpointsFor(chain: DocsChain): readonly DocsEndpoint[] {
  const paging = chain === 'dogecoin' ? 'page=1&limit=50' : 'limit=100&offset=0';
  return [
    { label: $localize`:@@universe.docs.api-status:Status`, path: 'status', open: true },
    { label: $localize`:@@universe.docs.api-dashboard:Everything on the home page`, path: 'dashboard', open: true },
    { label: $localize`:@@universe.docs.api-blocks:Latest blocks`, path: 'blocks/recent?limit=10', open: true },
    { label: $localize`:@@universe.docs.api-fees:Fees`, path: 'fees', open: true },
    { label: $localize`:@@universe.docs.api-mempool:Waiting payments`, path: 'mempool?limit=100', open: true },
    { label: $localize`:@@universe.docs.api-mining:Mining`, path: 'mining', open: true },
    { label: $localize`:@@universe.docs.api-pools:Mining pools`, path: 'mining/pools?window=1w', open: true },
    { label: $localize`:@@universe.docs.api-chart:Chart data`, path: 'charts/block-fees?range=1w', open: true },
    { label: $localize`:@@universe.docs.api-block:Block`, path: `block/:heightOrHash?${paging}`, open: false },
    { label: $localize`:@@universe.docs.api-tx:Payment`, path: 'tx/:txid', open: false },
    { label: $localize`:@@universe.docs.api-address:Address`, path: `address/:address?${paging}`, open: false },
    { label: $localize`:@@universe.docs.api-output:Payment output`, path: 'outpoint/:txid/:vout', open: false },
  ];
}
