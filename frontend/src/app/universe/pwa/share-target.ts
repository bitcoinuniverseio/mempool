import { classifyUniverseQuery } from '@app/universe/universe-identifier';
import { getRegex, Network } from '@app/shared/regex.utils';

/**
 * Where a shared item opens.
 *
 * The operating system hands the explorer a URL, a text, or a file. This
 * module turns that into one destination, and it never guesses: a value it
 * cannot identify comes back as unrecognized, which the receiver states
 * plainly, rather than sending a visitor to a page about something else.
 *
 * One case is deliberately not decided here. A 64 hexadecimal character
 * string is either a transaction id or a block hash, and no local rule can
 * tell them apart; the receiver resolves that one against the chain, because
 * guessing would sometimes open the wrong page and pretend it was right.
 */

export type SharedTarget =
  | { readonly kind: 'route'; readonly path: string; readonly label: string }
  | { readonly kind: 'ambiguous-hash'; readonly value: string }
  | { readonly kind: 'unrecognized'; readonly value: string };

export interface ShareContext {
  /** The origin this explorer is served from, for same origin link detection. */
  readonly origin: string;
  /** Network name as the regex utilities know it, such as mainnet or testnet. */
  readonly network: Network;
  /** A height no real block can exceed, so an integer is only ever a height. */
  readonly maximumHeight?: number;
}

const URL_LIKE = /^https?:\/\//i;
const HASH_64 = /^[0-9a-f]{64}$/i;
const DEFAULT_MAXIMUM_HEIGHT = 10_000_000;

/** Longest identifier this receiver will even look at, bounded like search. */
const MAXIMUM_VALUE_LENGTH = 200;

export function routeForSharedValue(
  text: string | null | undefined,
  url: string | null | undefined,
  context: ShareContext,
): SharedTarget {
  const fromLink = routeFromLink(url, context);
  if (fromLink) { return fromLink; }
  const value = (text ?? '').trim();
  if (!value || value.length > MAXIMUM_VALUE_LENGTH) {
    return { kind: 'unrecognized', value };
  }

  if (URL_LIKE.test(value)) {
    return routeFromLink(value, context) ?? { kind: 'unrecognized', value };
  }

  // Universe identifiers that base patterns cannot reach: outpoints,
  // inscriptions, runes, sats.
  const universe = classifyUniverseQuery(value)
    .find((candidate) => candidate.kind !== 'protocol');
  if (universe) {
    return {
      kind: 'route',
      path: '/' + universe.route
        .map((segment) => segment.replace(/^\/+/, ''))
        .filter((segment) => segment !== '')
        .join('/'),
      label: universe.kind.replace(/-/g, ' '),
    };
  }

  const normalizedNetwork: Network = ((context.network as string) || 'mainnet') as Network;
  if (getRegex('address', normalizedNetwork).test(value)) {
    return { kind: 'route', path: `/address/${value}`, label: 'address' };
  }

  // Dogecoin mainnet/testnet addresses (D..., A..., 9...)
  if (/^[DA9][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(value)) {
    return { kind: 'route', path: `/dogecoin/address/${value}`, label: 'Dogecoin address' };
  }

  // Zcash transparent (t1/t3) or shielded (zs1/u1) addresses
  if (/^(?:t1|t3)[a-km-zA-HJ-NP-Z1-9]{33}$/.test(value) || /^(?:zs1|u1)[0-9a-z]{50,200}$/i.test(value)) {
    return { kind: 'route', path: `/zcash/address/${value}`, label: 'Zcash address' };
  }

  if (HASH_64.test(value)) {
    return { kind: 'ambiguous-hash', value: value.toLowerCase() };
  }

  if (/^\d{1,9}$/.test(value) && Number(value) <= (context.maximumHeight ?? DEFAULT_MAXIMUM_HEIGHT)) {
    return { kind: 'route', path: `/block/${value}`, label: 'block height' };
  }

  // Prose-prefixed share extraction (EXP-WEB-098): e.g. "Check tx <64hex>",
  // "txid: <64hex>", or a single same-origin URL/outpoint/address embedded in
  // a short note. Rejects ambiguous notes containing multiple distinct targets.
  const extracted = extractUnambiguousSharedToken(value, context, normalizedNetwork);
  if (extracted) {
    return extracted;
  }

  return { kind: 'unrecognized', value };
}

function extractUnambiguousSharedToken(
  value: string,
  context: ShareContext,
  normalizedNetwork: Network,
): SharedTarget | null {
  const candidates: SharedTarget[] = [];
  const seenKey = new Set<string>();
  const pushUnique = (target: SharedTarget): void => {
    const key = target.kind === 'route' ? `r:${target.path}` : `h:${target.value}`;
    if (!seenKey.has(key)) {
      seenKey.add(key);
      candidates.push(target);
    }
  };

  // 1. Embedded URLs (same-origin only)
  const urls = value.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
  for (const rawUrl of urls) {
    const trimmed = rawUrl.replace(/[.,;:!?)\]]+$/, '');
    const routed = routeFromLink(trimmed, context);
    if (routed) {pushUnique(routed);}
  }
  if (candidates.length === 1 && urls.length === 1) {return candidates[0];}
  if (urls.length > 0) {return null;}

  // 2. Embedded outpoints (<64hex>:<vout>) or inscriptions (<64hex>i<index>)
  const outpoints = value.match(/\b[0-9a-f]{64}:\d{1,10}\b/gi) ?? [];
  for (const op of outpoints) {
    const [tx, vout] = op.toLowerCase().split(':');
    pushUnique({ kind: 'route', path: `/outpoint/${tx}/${vout}`, label: 'outpoint' });
  }
  const inscriptions = value.match(/\b[0-9a-f]{64}i\d{1,10}\b/gi) ?? [];
  for (const insc of inscriptions) {
    pushUnique({ kind: 'route', path: `/inscription/${insc.toLowerCase()}`, label: 'inscription' });
  }

  // 3. Embedded 64-hex hashes (excluding those already captured as outpoint/inscription)
  const stripped = value
    .replace(/\b[0-9a-f]{64}:\d{1,10}\b/gi, ' ')
    .replace(/\b[0-9a-f]{64}i\d{1,10}\b/gi, ' ');
  const hashes = stripped.match(/\b[0-9a-f]{64}\b/gi) ?? [];
  const explicitTxPrefix = /\b(?:tx|txid|transaction)\b[:#\s-]*[0-9a-f]{64}\b/i.test(stripped);
  const explicitBlockPrefix = /\b(?:block|blockhash)\b[:#\s-]*[0-9a-f]{64}\b/i.test(stripped);
  for (const h of hashes) {
    const lower = h.toLowerCase();
    if (explicitTxPrefix && !explicitBlockPrefix && hashes.length === 1) {
      pushUnique({ kind: 'route', path: `/tx/${lower}`, label: 'transaction' });
    } else if (explicitBlockPrefix && !explicitTxPrefix && hashes.length === 1) {
      pushUnique({ kind: 'route', path: `/block/${lower}`, label: 'block' });
    } else {
      pushUnique({ kind: 'ambiguous-hash', value: lower });
    }
  }

  // 4. Embedded Bitcoin/Dogecoin/Zcash addresses when no hash/outpoint matched
  if (candidates.length === 0) {
    const tokens = value.split(/[\s,;()<>"]+/).filter(Boolean);
    const addrRegex = getRegex('address', normalizedNetwork);
    for (const rawTok of tokens) {
      const tok = rawTok.replace(/^[#@:]+|[.,;:!?]+$/g, '');
      if (addrRegex.test(tok)) {
        pushUnique({ kind: 'route', path: `/address/${tok}`, label: 'address' });
      } else if (/^[DA9][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(tok)) {
        pushUnique({ kind: 'route', path: `/dogecoin/address/${tok}`, label: 'Dogecoin address' });
      } else if (/^(?:t1|t3)[a-km-zA-HJ-NP-Z1-9]{33}$/.test(tok) || /^(?:zs1|u1)[0-9a-z]{50,200}$/i.test(tok)) {
        pushUnique({ kind: 'route', path: `/zcash/address/${tok}`, label: 'Zcash address' });
      }
    }
  }

  // 5. Explicit "block <height>" phrase
  if (candidates.length === 0) {
    const heightMatch = value.match(/^\s*block\s+#?(\d{1,9})\s*$/i);
    if (heightMatch) {
      const n = Number(heightMatch[1]);
      if (n <= (context.maximumHeight ?? DEFAULT_MAXIMUM_HEIGHT)) {
        pushUnique({ kind: 'route', path: `/block/${heightMatch[1]}`, label: 'block height' });
      }
    }
  }

  return candidates.length === 1 ? candidates[0] : null;
}

function routeFromLink(link: string | null | undefined, context: ShareContext): SharedTarget | null {
  if (!link) { return null; }
  let parsed: URL;
  try {
    parsed = new URL(link);
  } catch {
    return null;
  }
  if (parsed.origin !== context.origin) { return null; }
  const path = parsed.pathname + parsed.search;
  return {
    kind: 'route',
    path: path === '/' || path === '' ? '/' : path,
    label: path === '/' || path === '' ? 'home' : 'page',
  };
}
