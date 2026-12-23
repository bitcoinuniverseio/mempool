import { BlockspaceSemanticClass } from './blockspace.service';

export type BlockspaceGroup = 'pay' | 'data' | 'cons' | 'l2';

export interface BlockspaceKind {
  readonly name: string;
  readonly about: string;
  readonly group: BlockspaceGroup;
  readonly logo?: string;
  readonly icon?: string;
}

const LOGOS = '/resources/universe/protocols/';
const SEND = 'M22 2 11 13M22 2l-7 20-4-9-9-4Z';

/** Plain names and one picture each. The figures always come from the API. */
const KINDS: Record<string, BlockspaceKind> = {
  'class-runes': { name: 'Runes', about: 'Tokens on Bitcoin.', group: 'data', logo: LOGOS + 'runes.png' },
  'class-inscription': { name: 'Inscriptions', about: 'Art and files stored on Bitcoin.', group: 'data', logo: LOGOS + 'ordinals.svg' },
  'class-op-return': { name: 'Other data', about: 'Short notes and app data.', group: 'data', icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5' },
  'class-simple-payment': { name: 'Payments', about: 'One person paying another.', group: 'pay', icon: SEND },
  'class-other-monetary': { name: 'Other payments', about: 'Payments with several coins or receivers.', group: 'pay', icon: SEND },
  'class-batched-payout': { name: 'Payouts', about: 'Many people paid at once, like exchange withdrawals.', group: 'pay', icon: 'M4 12h6M10 12l9-8M10 12h9M10 12l9 8' },
  'class-coinjoin-like': { name: 'Equal payouts', about: 'Many equal amounts, often used for privacy.', group: 'pay', icon: 'M4 8h16M4 16h16M8 4v16M16 4v16' },
  'class-consolidation': { name: 'Merged coins', about: 'Small coins joined into bigger ones.', group: 'cons', icon: 'M4 5l8 7M4 19l8-7M12 12h8M17 9l3 3-3 3' },
  'class-coinbase': { name: 'Block reward', about: 'New bitcoin paid to the miner.', group: 'cons', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5' },
};

const GROUPS: Record<string, BlockspaceGroup> = { monetary: 'pay', arbitrary_data: 'data', layer2: 'l2', infrastructure: 'cons' };

export function blockspaceKind(item: BlockspaceSemanticClass): BlockspaceKind {
  return KINDS[item.class_id] ?? { name: item.name, about: item.description, group: GROUPS[item.category] ?? 'cons', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z' };
}

export interface MapTile<T> { readonly item: T; readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/**
 * Squarified treemap. Areas are exact shares of the box; positions are percent
 * of its width and height. `aspect` is the box's width divided by its height.
 */
export function mapTiles<T>(items: readonly T[], size: (item: T) => number, aspect: number): MapTile<T>[] {
  const rows = items.map((item) => ({ item, size: size(item) })).filter((r) => Number.isFinite(r.size) && r.size > 0).sort((a, b) => b.size - a.size);
  const total = rows.reduce((sum, r) => sum + r.size, 0);
  if (!total || !(aspect > 0)) { return []; }
  const out: MapTile<T>[] = [];
  let x = 0, y = 0, w = aspect, h = 1, start = 0;
  const area = (r: { size: number }): number => r.size / total * aspect;
  const worst = (from: number, to: number, side: number): number => {
    const strip = rows.slice(from, to).reduce((sum, r) => sum + area(r), 0) / side;
    return Math.max(...rows.slice(from, to).map((r) => { const long = area(r) / strip; return Math.max(long / strip, strip / long); }));
  };
  while (start < rows.length) {
    const side = Math.min(w, h);
    let end = start + 1;
    while (end < rows.length && worst(start, end + 1, side) <= worst(start, end, side)) { end++; }
    const strip = rows.slice(start, end).reduce((sum, r) => sum + area(r), 0) / side;
    let along = 0;
    for (const r of rows.slice(start, end)) {
      const long = area(r) / strip;
      const [tx, ty, tw, th] = w >= h ? [x, y + along, strip, long] : [x + along, y, long, strip];
      out.push({ item: r.item, x: tx / aspect * 100, y: ty * 100, w: tw / aspect * 100, h: th * 100 });
      along += long;
    }
    if (w >= h) { x += strip; w -= strip; } else { y += strip; h -= strip; }
    start = end;
  }
  return out;
}

export interface FeeLevel { readonly name: string; readonly tone: 'low' | 'mid' | 'high' }

const LEVELS: Record<string, FeeLevel> = {
  consolidation_friendly: { name: 'Cheap', tone: 'low' },
  monetary_standard: { name: 'Normal', tone: 'mid' },
  data_minting_spike: { name: 'Data rush', tone: 'high' },
  extreme_congestion: { name: 'Very busy', tone: 'high' },
};

export function feeLevel(type: string): FeeLevel {
  return LEVELS[type] ?? { name: type.replace(/_/g, ' '), tone: 'mid' };
}
