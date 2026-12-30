import { extractInscriptionData, getNextInscriptionMark, hexToBytes, Inscription } from '@app/shared/ord/inscription.utils';

/**
 * Builds an inert preview for an inscription straight from its reveal
 * transaction, so the page can show the actual image or text even when no
 * preview service is running. Only raster images and plain text are returned:
 * SVG, HTML and scripts are never rendered.
 */
export type OnchainPreview =
  | { kind: 'image'; contentType: string; bytes: Uint8Array }
  | { kind: 'text'; text: string };

const RASTER = /^image\/(png|jpe?g|webp|gif|bmp|avif)$/;
const TEXT = /^(text\/plain|application\/json)$/;
const MAX_TEXT = 4000;

export interface WitnessInput { witness?: string[] }

/** The tapscript of a script-path spend, skipping an optional annex. */
export function tapscriptOf(witness: string[] | undefined): string | null {
  if (!witness || witness.length < 2) {return null;}
  let items = witness;
  if (items.length >= 3 && items[items.length - 1].startsWith('50')) {
    items = items.slice(0, -1);
  }
  return items.length >= 2 ? items[items.length - 2] : null;
}

/** Every inscription envelope in the transaction, in input order. */
export function revealInscriptions(vin: WitnessInput[] | undefined, bodyLimit?: number): Inscription[] {
  const found: Inscription[] = [];
  for (const input of vin || []) {
    const script = tapscriptOf(input.witness);
    if (!script) {continue;}
    let raw: Uint8Array;
    try {
      raw = hexToBytes(script);
    } catch {
      continue;
    }
    let start = 0;
    for (;;) {
      const pointer = getNextInscriptionMark(raw, start);
      if (pointer === -1) {break;}
      const inscription = extractInscriptionData(raw, pointer, bodyLimit);
      if (inscription) {found.push(inscription);}
      start = pointer;
    }
  }
  return found;
}

/** Splits `<txid>i<index>` into its parts. */
export function parseInscriptionId(id: string): { txid: string; index: number } | null {
  const match = /^([0-9a-f]{64})i(\d+)$/i.exec((id || '').trim());
  return match ? { txid: match[1].toLowerCase(), index: Number(match[2]) } : null;
}

export function onchainPreview(vin: WitnessInput[] | undefined, index: number): OnchainPreview | null {
  const inscription = revealInscriptions(vin)[index];
  if (!inscription?.body?.length || inscription.is_cropped) {return null;}
  const contentType = (inscription.content_type_str || '').split(';')[0].trim().toLowerCase();
  if (RASTER.test(contentType)) {
    return { kind: 'image', contentType, bytes: inscription.body };
  }
  if (TEXT.test(contentType)) {
    let text = new TextDecoder('utf-8', { fatal: false }).decode(inscription.body);
    if (text.length > MAX_TEXT) {text = text.slice(0, MAX_TEXT) + '…';}
    return { kind: 'text', text };
  }
  return null;
}
