import { DBTC, isDbtc, referenceOf } from './absp';

export interface AbspMatch { readonly kind: 'absp'; readonly value: string; readonly route: readonly string[]; readonly rank: number }

const NAMES: ReadonlyArray<{ readonly names: readonly string[]; readonly value: string; readonly route: readonly string[] }> = [
  { names: ['dbtc', 'hyperdeflationarybitcoin'], value: 'DBTC', route: ['/protocols', 'absp', DBTC.address] },
  { names: ['absp', 'absptokens', 'absp01'], value: 'ABSP tokens', route: ['/protocols', 'absp'] },
];

/**
 * What a search could mean on BNB Smart Chain. Read from the text alone.
 *
 * A 0x contract or transaction has no other page here, so it is taken as it is. A name counts only
 * for DBTC and ABSP themselves: any other word stays with the Bitcoin matchers, and the token list
 * searches the rest.
 */
export function abspMatch(query: string): AbspMatch | null {
  const asked = referenceOf(query);
  if (asked.kind === 'transaction') { return { kind: 'absp', value: asked.value, route: ['/protocols', 'absp', 'tx', asked.value], rank: 0 }; }
  if (asked.kind === 'token') { return { kind: 'absp', value: isDbtc(asked.value) ? 'DBTC' : asked.value, route: ['/protocols', 'absp', asked.value], rank: 0 }; }
  if (asked.kind !== 'name') { return null; }
  const typed = asked.value.toLowerCase().replace(/[\s_-]+/g, '');
  const exact = NAMES.find((entry) => entry.names.includes(typed)), near = typed.length > 2 ? NAMES.find((entry) => entry.names.some((name) => name.startsWith(typed))) : undefined;
  const hit = exact ?? near;
  return hit ? { kind: 'absp', value: hit.value, route: hit.route, rank: exact ? 0 : 4 } : null;
}
