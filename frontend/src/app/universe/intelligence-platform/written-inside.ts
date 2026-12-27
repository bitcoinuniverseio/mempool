import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';
import { artContentUrl, shortRuneName, TxArt, TxInscription } from '@app/universe/art/onchain-art.service';

/** One thing found inside a transaction or a piece of raw data. */
export interface Finding {
  readonly logo: { readonly src: string; readonly tile: 'light' | 'dark' } | null;
  readonly title: string;
  readonly detail?: string;
  /** The words themselves, exactly as written. */
  readonly text?: string;
  readonly image?: string;
  readonly link?: readonly string[];
  /** Set when the data is broken or cut short, in plain words. */
  readonly problem?: string;
}

export type Asked = { readonly kind: 'tx' | 'hex'; readonly value: string } | { readonly kind: 'empty' | 'unreadable' };

/** A transaction ID is exactly 64 hex characters; any other whole number of hex bytes is raw data. */
export function whatWasAsked(input: string): Asked {
  const value = (input || '').replace(/\s+/g, '').toLowerCase();
  if (!value) { return { kind: 'empty' }; }
  if (!/^(?:[0-9a-f]{2})+$/.test(value)) { return { kind: 'unreadable' }; }
  return { kind: value.length === 64 ? 'tx' : 'hex', value };
}

export function sizeOf(bytes: number): string {
  if (bytes >= 1_000_000) { return `${(bytes / 1_000_000).toFixed(1)} MB`; }
  return bytes >= 1000 ? `${Math.round(bytes / 1000)} kB` : `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
}

/** The words in some bytes, or null when they are not readable text. */
export function wordsIn(hex: string): string | null {
  if (!hex || !/^(?:[0-9a-f]{2})+$/i.test(hex)) { return null; }
  const bytes = Uint8Array.from(hex.match(/../g), (pair) => parseInt(pair, 16));
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return text.trim() && !/[^\P{Cc}\t\n\r]/u.test(text) ? text : null;
  } catch { return null; }
}

/** The data an OP_RETURN output carries, joined. Null when the script is not one or is cut short. */
export function carriedData(script: string): string | null {
  if (!/^6a(?:[0-9a-f]{2})*$/i.test(script || '')) { return null; }
  let at = 2, data = '';
  const byte = (from: number): number => parseInt(script.slice(from, from + 2), 16);
  while (at < script.length) {
    const code = byte(at); at += 2;
    let length = 0;
    if (code >= 1 && code <= 75) { length = code; }
    else if (code >= 76 && code <= 78) {
      const width = 1 << (code - 76);
      for (let i = 0; i < width; i++) { length += byte(at + i * 2) * 2 ** (8 * i); }
      at += width * 2;
    } else { continue; }
    if (!Number.isFinite(length) || at + length * 2 > script.length) { return null; }
    data += script.slice(at, at + length * 2); at += length * 2;
  }
  return data;
}

function message(hex: string): Finding {
  const text = wordsIn(hex);
  return text ? { logo: null, title: 'Message', text } : { logo: null, title: 'Data', detail: sizeOf(hex.length / 2) };
}

const KINDS: Readonly<Record<string, string>> = { image: 'Picture', delegate: 'Picture', html: 'Web page', text: 'Text', json: 'Data', audio: 'Sound', video: 'Video', '3d': '3D model' };
const TOKENS: Readonly<Record<string, string>> = { brc20: 'BRC-20', tap: 'TAP', bitmap: 'Bitmap', names: 'Name' };
const DOING: Readonly<Record<string, string>> = { deploy: 'Creates', mint: 'Mints', transfer: 'Moves' };

function inscribed(item: TxInscription): Finding {
  const link = ['/inscription', item.id];
  if (item.protocol && TOKENS[item.protocol]) {
    const what = [item.amt, item.tick ?? item.label].filter(Boolean).join(' ');
    return { logo: protocolLogo(item.protocol), title: [DOING[item.op ?? ''], what].filter(Boolean).join(' ') || TOKENS[item.protocol], detail: TOKENS[item.protocol], link };
  }
  const picture = item.kind === 'image' || item.kind === 'delegate';
  return { logo: protocolLogo('ordinals'), title: KINDS[item.kind] ?? 'File', detail: item.size > 0 ? sizeOf(item.size) : undefined, text: item.text, image: picture ? artContentUrl(item.id) : undefined, link };
}

/** What a transaction carries: pictures and tokens first, then the messages in its outputs. */
export function findingsInTransaction(tx: any, art: TxArt | null): Finding[] {
  const found = (art?.inscriptions ?? []).map(inscribed);
  const rune = art?.rune;
  if (rune) {
    const id = rune.mint || rune.id;
    const name = rune.name ? shortRuneName(rune.name) : id ? `rune ${id}` : 'runes';
    found.push({
      logo: protocolLogo('runes'), title: `${rune.kind === 'etch' ? 'Creates' : rune.kind === 'mint' ? 'Mints' : 'Moves'} ${name}`,
      detail: rune.symbol ? `Runes ${rune.symbol}` : 'Runes', link: id ? ['/rune', id] : undefined,
    });
  }
  for (const output of Array.isArray(tx?.vout) ? tx.vout : []) {
    const script = String(output?.scriptpubkey ?? '').toLowerCase();
    // 6a5d opens a rune instruction, which is described above.
    if (!script.startsWith('6a') || (rune && script.startsWith('6a5d'))) { continue; }
    const data = carriedData(script);
    if (data) { found.push(message(data)); }
  }
  return found;
}

const mediaKind = (type: string | null): string => {
  const media = String(type ?? '').toLowerCase();
  if (media.startsWith('text/html')) { return 'Web page'; }
  if (media.includes('json')) { return 'Data'; }
  return { image: 'Picture', text: 'Text', audio: 'Sound', video: 'Video', model: '3D model' }[media.split('/')[0]] ?? 'File';
};

/** Our decoder's answer for raw data, in plain words. */
export function findingsInData(decoded: any[]): Finding[] {
  return (Array.isArray(decoded) ? decoded : []).map((item): Finding => {
    const p = item?.parameters ?? {};
    const problem = item?.status === 'invalid' ? 'Broken' : item?.status === 'incomplete' ? 'Cut short' : undefined;
    switch (item?.protocol_id) {
      case 'runes': {
        const moves = Array.isArray(p.edicts) ? p.edicts : [];
        const id = p.mint ?? (moves.length === 1 ? moves[0].rune_id : null);
        const title = p.etching ? `Creates ${p.etching.rune ? shortRuneName(p.etching.rune) : 'a rune'}` : p.mint ? `Mints rune ${p.mint}`
          : moves.length === 1 ? `Moves rune ${id}` : moves.length ? `Moves ${moves.length} runes` : 'Rune instruction';
        return { logo: protocolLogo('runes'), title, detail: 'Runes', problem, link: id && !problem ? ['/rune', id] : undefined };
      }
      case 'ordinals':
        return { logo: protocolLogo('ordinals'), title: mediaKind(p.content_type), detail: typeof p.body_size_bytes === 'number' ? sizeOf(p.body_size_bytes) : 'Inscription', problem };
      case 'brc20':
        return { logo: protocolLogo('brc20'), title: [DOING[p.op], p.amt, p.tick].filter(Boolean).join(' ') || 'BRC-20', detail: 'BRC-20', problem };
      case 'opentimestamps': {
        const blocks = Array.isArray(p.bitcoin_block_heights) ? p.bitcoin_block_heights : [];
        return { logo: { src: '/resources/universe/brands/opentimestamps.png', tile: 'light' }, title: 'Timestamp proof', detail: blocks.length ? `Names block ${Math.min(...blocks).toLocaleString('en')}` : problem ? undefined : 'Not in a block yet', problem, link: ['/tools/timestamp/verify'] };
      }
      default:
        return { ...(typeof p.data_hex === 'string' && p.data_hex ? message(p.data_hex) : { logo: null, title: 'Data' }), problem };
    }
  });
}
