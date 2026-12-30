/**
 * Where the same inscription can be opened next in the other Universe apps.
 *
 * Every link carries the exact asset, so nobody copies an id from one Universe
 * screen into another. A link says where something can be seen. It never says
 * who owns a Bitmap or that a BRC-20 operation was valid: only the first claim
 * and the indexers decide that, and this page has read neither.
 */
export type OnwardKind = 'market' | 'bitmap' | 'brc20';

export interface OnwardLink {
  readonly kind: OnwardKind;
  /** Bitmap height or BRC-20 ticker, as shown. Empty for the market. */
  readonly subject: string;
  readonly url: string;
  /** Protocol art, or null for the drawn trade icon. */
  readonly icon: string | null;
}

const CORE = 'https://bitcoinuniverse.io';
const BITMAP_WORLD = 'https://bitmapworld.run';
const ICONS = '/resources/universe/protocols/';

const INSCRIPTION_ID = /^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$/;
// No sign, no leading zero, nothing before or after: anything else is not a Bitmap.
const BITMAP = /^(0|[1-9][0-9]{0,7})\.bitmap$/;
const BRC20_OPS = new Set(['deploy', 'mint', 'transfer']);

/** The block a Bitmap text names, or null when the text cannot be a Bitmap. */
export function bitmapHeight(text: string, revealHeight: number | null): number | null {
  const match = BITMAP.exec(text);
  if (!match || revealHeight === null) {return null;}
  const height = Number(match[1]);
  // A block that was not mined yet at the reveal cannot be claimed by it.
  return height <= revealHeight ? height : null;
}

/** The ticker a BRC-20 text names, exactly as written, or null. */
export function brc20Ticker(text: string): string | null {
  if (!text.trimStart().startsWith('{')) {return null;}
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const { p, op, tick } = data as { p?: unknown; op?: unknown; tick?: unknown };
  if (p !== 'brc-20' || typeof op !== 'string' || !BRC20_OPS.has(op) || typeof tick !== 'string') {return null;}
  const bytes = new TextEncoder().encode(tick).length;
  return bytes === 4 || bytes === 5 ? tick : null;
}

export function onwardLinks(input: {
  id: string;
  network: string;
  text: string | null;
  revealHeight: number | null;
}): OnwardLink[] {
  // The other apps open mainnet assets at these addresses. A test inscription
  // must never lead to a real market.
  if (input.network !== 'mainnet' || !INSCRIPTION_ID.test(input.id)) {return [];}
  const links: OnwardLink[] = [];
  if (input.text !== null) {
    const height = bitmapHeight(input.text, input.revealHeight);
    if (height !== null) {
      links.push({ kind: 'bitmap', subject: String(height), url: `${BITMAP_WORLD}/bitmap/${height}`, icon: `${ICONS}bitmap.png` });
    }
    const ticker = brc20Ticker(input.text);
    if (ticker !== null) {
      links.push({ kind: 'brc20', subject: ticker, url: `${CORE}/trade/brc20/${encodeURIComponent(ticker)}`, icon: `${ICONS}brc20.png` });
    }
  }
  links.push({ kind: 'market', subject: '', url: `${CORE}/trade/ordinals/inscription/${input.id}`, icon: null });
  return links;
}
