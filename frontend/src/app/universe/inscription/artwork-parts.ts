import { revealInscriptions, WitnessInput } from './onchain-preview';

/**
 * What an artwork is made of, read from its own code in the reveal
 * transaction. Many pieces are web pages or drawings that load layers and
 * libraries from other inscriptions. The code is only read, never run.
 */
export interface ArtworkParts {
  /** Shown instead of a file of its own (ord's delegate field). */
  readonly delegate: string | null;
  /** Inscriptions the code names, in order, without itself. */
  readonly uses: readonly string[];
  /** Websites the code asks for files. They are not on Bitcoin. */
  readonly outside: readonly string[];
  /** The code names no website at all, so nothing can be loaded from one. */
  readonly noOutside: boolean;
  /** The code reads new blocks or new inscriptions, so what it shows can change. */
  readonly changes: boolean;
}

/** More than a block can hold, so a body is never cut short here. */
const BODY_LIMIT = 4_000_000;
/** Stops a small compressed file that unpacks into a huge one. */
const UNPACKED_LIMIT = 8_000_000;

const CODE = /^(text\/(html|css|javascript)|image\/svg\+xml|application\/(javascript|x-javascript|xhtml\+xml))$/;
const ID = /(?:^|[^0-9a-z])([0-9a-f]{64}i(?:0|[1-9][0-9]{0,4}))(?![0-9a-z])/gi;

/** An address on another website. Without "https:" it only counts inside quotes. */
const SITE = String.raw`(?:["'\x60]?\s*((?:https?|wss?):\/\/[^\s"'\x60<>)\\]+)|["'\x60]\s*(\/\/[^\s"'\x60<>)\\/]+))`;
const LOADS: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:src|srcset|poster)\s*=\s*` + SITE, 'gi'),
  new RegExp(String.raw`<(?:link|image|feimage|use|script)\b[^>]*?\bhref\s*=\s*` + SITE, 'gi'),
  new RegExp(String.raw`\burl\(\s*` + SITE, 'gi'),
  new RegExp(String.raw`\b(?:from|import)\s*\(?\s*(?=["'\x60])` + SITE, 'gi'),
  new RegExp(String.raw`@import\s+` + SITE, 'gi'),
  new RegExp(String.raw`\b(?:fetch|importscripts|websocket|eventsource|worker)\s*\(\s*(?=["'\x60])` + SITE, 'gi'),
];
/** Names of file formats look like addresses but nothing is ever loaded from them. */
const FORMAT_NAMES = /https?:\/\/(?:www\.)?(?:w3\.org|ns\.adobe\.com|purl\.org|creativecommons\.org\/ns|inkscape\.org\/namespaces|www\.inkscape\.org\/namespaces|sodipodi\.sourceforge\.net)[^\s"'<>]*/gi;
const ANY_SITE = /(?:https?|wss?):\/\/|["'`]\s*\/\/[a-z0-9-]+\.[a-z]/i;
const CHANGES = /["'`]\/(?:r\/)?(?:blockheight|blocktime|blockhash)["'`?]|\/r\/children\//i;

export async function artworkParts(vin: WitnessInput[] | undefined, index: number, id: string): Promise<ArtworkParts | null> {
  const inscription = revealInscriptions(vin, BODY_LIMIT)[index];
  if (!inscription) {return null;}
  if (inscription.delegate_id && inscription.delegate_id !== id) {
    return { delegate: inscription.delegate_id, uses: [], outside: [], noOutside: false, changes: false };
  }
  const type = (inscription.content_type_str || '').split(';')[0].trim().toLowerCase();
  if (!CODE.test(type) || !inscription.body?.length || inscription.is_cropped) {return null;}
  const body = await unpack(inscription.body, inscription.content_encoding);
  return body ? partsOfCode(new TextDecoder('utf-8', { fatal: false }).decode(body), id) : null;
}

export function partsOfCode(code: string, id: string): ArtworkParts {
  // Notes for readers and links a visitor may tap load nothing.
  const loading = code
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<a\b[^>]*>/gi, ' ')
    .replace(/<link\b[^>]*\brel\s*=\s*["']?(?:canonical|alternate|author|license|me|help)\b[^>]*>/gi, ' ')
    .replace(FORMAT_NAMES, ' ');
  const uses = new Set<string>();
  for (const match of loading.matchAll(ID)) {uses.add(match[1].toLowerCase());}
  uses.delete(id.toLowerCase());
  const outside = new Set<string>();
  for (const pattern of LOADS) {
    for (const match of loading.matchAll(pattern)) {
      const site = siteOf(match[1] || match[2]);
      if (site) {outside.add(site);}
    }
  }
  return {
    delegate: null,
    uses: [...uses],
    outside: [...outside],
    noOutside: !ANY_SITE.test(code.replace(FORMAT_NAMES, ' ')),
    changes: CHANGES.test(loading),
  };
}

function siteOf(address: string | undefined): string | null {
  try {
    const host = new URL((address || '').replace(/^\/\//, 'https://')).hostname.toLowerCase();
    return /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

/** The plain bytes of a body, or null when this browser cannot unpack it. */
async function unpack(body: Uint8Array, encoding: string | undefined): Promise<Uint8Array | null> {
  if (!encoding || encoding === 'identity') {return body;}
  const format = { gzip: 'gzip', deflate: 'deflate', br: 'brotli' }[encoding];
  if (!format || typeof DecompressionStream === 'undefined') {return null;}
  try {
    const stream = new Blob([body as BlobPart]).stream().pipeThrough(new DecompressionStream(format as CompressionFormat));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {break;}
      total += value.byteLength;
      if (total > UNPACKED_LIMIT) {
        void reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const whole = new Uint8Array(total);
    let at = 0;
    for (const chunk of chunks) {
      whole.set(chunk, at);
      at += chunk.byteLength;
    }
    return whole;
  } catch {
    return null;
  }
}
