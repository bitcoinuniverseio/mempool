import { KnowledgeLabel } from './knowledge-evidence';

/** What a name is recognised by, split into the parts a person can use. */
export interface NameProof {
  /** Words a pool writes into the blocks it finds. */
  readonly marks: string[];
  readonly addresses: string[];
  /** Evidence with no known shape, in its own words. */
  readonly notes: string[];
  /** Where it is stated, each once. */
  readonly references: string[];
}

/** The server writes a mark as a JSON string, so quotes inside it arrive escaped. */
function unquoted(value: string | undefined): string | null {
  try { const text = JSON.parse(value ?? ''); return typeof text === 'string' ? text : null; } catch { return null; }
}

export function proofOf(label: Pick<KnowledgeLabel, 'evidence'>): NameProof {
  const marks = new Set<string>(), addresses = new Set<string>(), notes = new Set<string>(), references = new Set<string>();
  for (const item of label.evidence ?? []) {
    const mark = unquoted(/^Coinbase tag (".+") in the pools definition\.$/.exec(item.description)?.[1]);
    const address = /^Payout address ([0-9A-Za-z]{14,110}) in the pools definition\.$/.exec(item.description);
    if (mark) { marks.add(mark); } else if (address) { addresses.add(address[1]); } else if (item.description) { notes.add(item.description); }
    if (item.reference_uri) { references.add(item.reference_uri); }
  }
  return { marks: [...marks], addresses: [...addresses], notes: [...notes], references: [...references] };
}

/** The form a pool's name takes in its page address and its logo file. */
export function slugOf(name: string): string {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface MiningNow { readonly slug: string; readonly share: number; }

/**
 * Each pool's part of the blocks found this week, by slug.
 *
 * Empty for any answer that does not add up, because a wrong share is worse
 * than none and the names are useful without it.
 */
export function miningNow(answer: any): Map<string, MiningNow> {
  const result = new Map<string, MiningNow>();
  const pools = Array.isArray(answer?.pools) ? answer.pools : [];
  const total = pools.reduce((sum: number, pool: any) => sum + (Number.isSafeInteger(pool?.blockCount) && pool.blockCount > 0 ? pool.blockCount : 0), 0);
  for (const pool of pools) {
    if (typeof pool?.slug === 'string' && Number.isSafeInteger(pool.blockCount) && pool.blockCount > 0) {
      result.set(slugOf(pool.name), { slug: pool.slug, share: pool.blockCount / total });
    }
  }
  return result;
}

/** Pools finding blocks now, largest first, then everyone else: those with a logo first, then by name. */
export function arrange(labels: readonly KnowledgeLabel[], active: Map<string, MiningNow>): { now: KnowledgeLabel[]; others: KnowledgeLabel[] } {
  const share = (label: KnowledgeLabel): number => label.category === 'mining_pool' ? active.get(slugOf(label.name))?.share ?? 0 : 0;
  const logo = (label: KnowledgeLabel): number => logoOf(label.name, true) ? 1 : 0;
  return {
    now: labels.filter((label) => share(label) > 0).sort((a, b) => share(b) - share(a)),
    others: labels.filter((label) => share(label) === 0).sort((a, b) => logo(b) - logo(a) || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })),
  };
}

/** Finds a name by itself, by what it writes in blocks, or by an address it is paid at. */
export function findNames(labels: readonly KnowledgeLabel[], query: string): KnowledgeLabel[] {
  const needle = query.trim().toLowerCase();
  if (!needle) { return [...labels]; }
  return labels.filter((label) => [label.name, label.entity_id, label.category.replace(/_/g, ' '), ...label.evidence.map((item) => item.description)]
    .some((text) => String(text || '').toLowerCase().includes(needle)));
}

/** Pools with a logo of their own in /resources/mining-pools. Asking for any other returns a generic picture. */
export const POOL_LOGOS: ReadonlySet<string> = new Set([
  '1thash', '2miners', 'antpool', 'arkpool', 'binancepool', 'bitcoincom', 'bitfufupool', 'bitfury', 'braiinspool',
  'braiinssolo', 'btccom', 'btclab', 'btctop', 'carbonnegative', 'ckpool', 'cloverpool', 'dmnd', 'emcdpool',
  'est3lar', 'f2pool', 'foundryusa', 'gdpool', 'gomining', 'huobipool', 'innopolistech', 'kucoinpool', 'luxor',
  'marapool', 'maxipool', 'minerium', 'miningdutch', 'miningsquared', 'mononaut', 'neopool', 'nicehash',
  'noderunners', 'ocean', 'okexpool', 'okkong', 'parasite', 'pegapool', 'phoenix', 'poolin', 'publicpool', 'rawpool',
  'redrockpool', 'sbicrypto', 'secpool', 'sigmapoolcom', 'slushpool', 'solopoolcom', 'spiderpool', 'terrapool',
  'titan', 'trustpool', 'ultimuspool', 'viabtc', 'wayicn', 'whitepool', 'wiz',
]);

/** Logos with white parts, which have a second drawing for light backgrounds. */
export const LIGHT_POOL_LOGOS: ReadonlySet<string> = new Set(['2miners', 'foundryusa', 'noderunners', 'ultimuspool', 'whitepool']);

export function logoOf(name: string, onLight: boolean): string | null {
  const slug = slugOf(name);
  if (!POOL_LOGOS.has(slug)) { return null; }
  return `/resources/mining-pools/${slug}${onLight && LIGHT_POOL_LOGOS.has(slug) ? '.light' : ''}.svg`;
}
