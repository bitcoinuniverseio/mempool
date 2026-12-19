/**
 * The icon for one kind of search result. Every name returned here must be
 * registered in SharedModule: an unknown icon throws during change detection
 * and blanks the whole page, which is what search-kind-icon.spec.ts guards.
 */
export const SEARCH_KIND_ICONS = ['cube', 'exchange-alt', 'image', 'coins', 'gem', 'layer-group', 'wallet', 'arrow-right'] as const;

export function searchKindIcon(kind: string | null | undefined): [string, string] {
  const k = kind || '';
  if (k === 'block' || k === 'block-height') { return ['fas', 'cube']; }
  if (k === 'transaction' || k === 'outpoint') { return ['fas', 'exchange-alt']; }
  if (k.startsWith('inscription')) { return ['fas', 'image']; }
  if (k.startsWith('rune') || k === 'brc20') { return ['fas', 'coins']; }
  if (k === 'sat') { return ['fas', 'gem']; }
  if (k === 'protocol') { return ['fas', 'layer-group']; }
  if (k.endsWith('address')) { return ['fas', 'wallet']; }
  return ['fas', 'arrow-right'];
}
