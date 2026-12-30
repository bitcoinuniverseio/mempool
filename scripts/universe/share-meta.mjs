/*
 * Link previews. A chat app, a social post or a message only reads the HTML a
 * link returns: it runs no script. So the gateway writes the title, the
 * description and the picture for each page into the document it serves, and
 * a link to a collection previews as that collection, with its art.
 *
 * Pure: everything it needs about the world comes in through `context`, so it
 * is tested without a server, a disk or the network.
 */

const SITE = 'Universe Explorer';
const NETWORK_PREFIX = /^\/(?:signet|testnet4?|regtest|liquid|liquidtestnet)(?=\/|$)/;
const LOCALE_PREFIX = /^\/(?:es|pt|zh)(?=\/|$)/;
const CHAIN_PREFIX = /^\/(dogecoin|zcash)(?=\/|$)/;

const DEFAULT_DESCRIPTION = 'Collections, tokens and the communities behind them, with every block, transaction and address on Bitcoin, Dogecoin and Zcash.';

function plain(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function clip(value, max) {
  const text = plain(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '') + '…';
}

function short(id) {
  return id.length > 18 ? `${id.slice(0, 8)}…${id.slice(-6)}` : id;
}

function grouped(n) {
  return Number(n).toLocaleString('en-US');
}

function segment(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The preview for a path.
 *
 * context:
 *   origin                       https://explorer.bitcoinuniverse.io
 *   collection(slug)             { name, items, verified, description } or null
 *   collectionCount              number or null
 *   collectionCard(slug)         URL path of that collection's card, or null
 *   sectionCard(name)            URL path of a section card, or null
 *   protocolCard(id)             URL path of a protocol card, or null
 *   inscriptionCard(chain, id)   URL path of the picture of one inscription, or null
 *   protocolName(id)             display name, or null
 *   newestBlock                  height of Bitcoin's newest block, or null when not known for sure
 */
export function shareMetaFor(pathname, context) {
  const origin = context.origin.replace(/\/$/, '');
  const local = pathname.replace(LOCALE_PREFIX, '');
  let rest = local.replace(NETWORK_PREFIX, '') || '/';
  const mainnet = rest === (local || '/');
  let chain = 'Bitcoin';
  const chainMatch = CHAIN_PREFIX.exec(rest);
  if (chainMatch) {
    chain = chainMatch[1] === 'dogecoin' ? 'Dogecoin' : 'Zcash';
    rest = rest.slice(chainMatch[0].length) || '/';
  }
  const parts = rest.split('/').filter(Boolean);
  const [head, second] = parts;
  const card = (name) => context.sectionCard(name) || context.sectionCard('home');

  let meta = {
    title: `${SITE}: everything built on Bitcoin`,
    description: DEFAULT_DESCRIPTION,
    image: card('home'),
    alt: 'Artwork from Bitcoin collections with the words Everything built on Bitcoin',
  };

  if (!head) {
    if (chain !== 'Bitcoin') {
      meta = { ...meta, title: `${chain} explorer | ${SITE}`, description: `Blocks, transactions and addresses on ${chain}, as they happen.` };
    }
  } else if (head === 'collections' && !second) {
    const count = context.collectionCount;
    meta = {
      title: `Collections on Bitcoin | ${SITE}`,
      description: count
        ? `${grouped(count)} Bitcoin collections and the communities behind them. See their art, owners and prices.`
        : 'Bitcoin collections and the communities behind them. See their art, owners and prices.',
      image: card('collections'),
      alt: 'A wall of artwork from Bitcoin collections',
    };
  } else if ((head === 'collection' || head === 'collections') && second) {
    const slug = segment(second);
    const found = context.collection(slug);
    if (found) {
      const facts = [
        found.items ? `${grouped(found.items)} items on Bitcoin` : 'A collection on Bitcoin',
        found.verified ? 'verified' : null,
      ].filter(Boolean).join(', ');
      const about = found.description ? ` ${clip(found.description, 140)}` : '';
      meta = {
        title: `${clip(found.name, 70)} | ${SITE}`,
        description: clip(`${facts}.${about} See the art, owners and prices.`, 220),
        image: context.collectionCard(slug) || card('collections'),
        alt: `Artwork from the ${clip(found.name, 80)} collection`,
      };
    } else {
      meta = {
        title: `Collection | ${SITE}`,
        description: 'A collection on Bitcoin. See its art, owners and prices.',
        image: card('collections'),
        alt: 'A wall of artwork from Bitcoin collections',
      };
    }
  } else if (head === 'tokens') {
    meta = {
      title: `Tokens on Bitcoin | ${SITE}`,
      description: 'Runes, Alkanes, OP-20 and more. See what is trading, its price and who holds it.',
      image: card('tokens'),
      alt: 'Token logos from Bitcoin projects',
    };
  } else if (head === 'rune' && second) {
    const name = clip(segment(second), 60);
    meta = {
      title: `${name} | Runes | ${SITE}`,
      description: `The ${name} rune on Bitcoin: supply, holders and every transfer.`,
      image: card('tokens'),
      alt: 'Token logos from Bitcoin projects',
    };
  } else if (head === 'protocols' && !second) {
    meta = {
      title: `Protocols on Bitcoin | ${SITE}`,
      description: 'Ordinals, Runes, Alkanes, BRC-20, Stamps and more, read straight from the chain.',
      image: card('protocols'),
      alt: 'Logos of the protocols built on Bitcoin',
    };
  } else if (head === 'protocols' && second) {
    const id = segment(second).toLowerCase().replace(/-/g, '_');
    const name = context.protocolName(id);
    meta = {
      title: `${name ? clip(name, 60) : 'Protocol'} | ${SITE}`,
      description: name
        ? `Every ${clip(name, 60)} asset on ${chain}, with its art, holders and history.`
        : `A protocol on ${chain}, with its assets, holders and history.`,
      image: context.protocolCard(id) || card('protocols'),
      alt: name ? `The ${clip(name, 60)} logo` : 'Logos of the protocols built on Bitcoin',
    };
  } else if (head === 'pulse') {
    meta = {
      title: `Pulse | ${SITE}`,
      description: 'The collections, tokens and blocks people are watching on Bitcoin right now.',
      image: card('pulse'),
      alt: 'Artwork from Bitcoin collections with the words What is moving on Bitcoin',
    };
  } else if (head === 'inscription' && second) {
    const id = segment(second);
    const art = mainnet ? context.inscriptionCard?.(chain.toLowerCase(), id) : null;
    meta = {
      title: `Inscription ${clip(short(id), 40)} | ${SITE}`,
      description: `An inscription on ${chain}: its art, its owner and where it has moved.`,
      image: art || card('explorer'),
      alt: art ? `Inscription ${clip(short(id), 40)}` : 'Artwork from Bitcoin collections',
    };
  } else if (head === 'block' && second && mainnet && chain === 'Bitcoin'
    && /^\d{1,9}$/.test(second) && context.newestBlock > 0 && Number(second) > context.newestBlock + 2) {
    // Previews are kept for days, so they name the month and leave the count to the page.
    const when = new Date((context.now ?? Date.now()) + (Number(second) - context.newestBlock) * 600_000);
    const near = Number(second) - context.newestBlock <= 525_600;
    const month = when.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    meta = {
      title: `Countdown to Bitcoin block ${grouped(second)} | ${SITE}`,
      description: `Not mined yet.${near ? ` Expected around ${month}.` : ''} See how many blocks are left.`,
      image: card('to-come'),
      alt: 'Artwork from Bitcoin collections with the words This block is on its way',
    };
  } else if (head === 'block' && second) {
    const ref = segment(second);
    const label = /^\d{1,9}$/.test(ref) ? grouped(ref) : short(ref);
    meta = {
      title: `${chain} block ${label} | ${SITE}`,
      description: `What ${chain} block ${label} carries: its transactions, fees and the art and tokens inside it.`,
      image: card('explorer'),
      alt: 'Artwork from Bitcoin collections with the words See what every block carries',
    };
  } else if (head === 'tx' && second) {
    meta = {
      title: `${chain} transaction ${short(segment(second))} | ${SITE}`,
      description: `Where the coins in this ${chain} transaction came from and went, its fee and any art or tokens it moved.`,
      image: card('explorer'),
      alt: 'Artwork from Bitcoin collections with the words See what every block carries',
    };
  } else if (head === 'address' && second) {
    meta = {
      title: `${chain} address ${short(segment(second))} | ${SITE}`,
      description: `The balance, history, art and tokens of this ${chain} address.`,
      image: card('explorer'),
      alt: 'Artwork from Bitcoin collections with the words See what every block carries',
    };
  } else if (['blocks', 'mempool-block', 'graphs', 'mining', 'lightning', 'docs', 'about'].includes(head)) {
    meta = { ...meta, title: `${chain} explorer | ${SITE}`, image: card('explorer') };
  }

  return {
    ...meta,
    image: meta.image ? origin + meta.image : null,
    url: origin + (pathname === '/' ? '' : pathname.replace(/\/+$/, '')),
  };
}

function attr(value) {
  return String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * The document with the preview tags in its META block replaced. The page
 * title and the plain description meta are left alone: the app reads both at
 * start-up as the base it builds every later title and description from, so
 * a per-page value there would stick to every page the visitor opens next.
 * Previews read the og: and twitter: tags, which are the ones written here.
 * Anything else, inline scripts included, is left byte for byte as it was, so
 * the script hashes the content security policy is built from still match.
 */
export function rewriteShareMeta(html, meta) {
  const start = html.indexOf('<!-- META -->');
  const end = html.indexOf('<!-- END META -->');
  if (start < 0 || end < start) return html;
  const block = html.slice(start, end);
  const description = block.match(/<meta name="description"[^>]*>/)?.[0];
  const tags = [
    ...(description ? [description] : []),
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:title" content="${attr(meta.title)}" />`,
    `<meta property="og:description" content="${attr(meta.description)}" />`,
    `<meta property="og:url" content="${attr(meta.url)}" />`,
    ...(meta.image ? [
      `<meta property="og:image" content="${attr(meta.image)}" />`,
      '<meta property="og:image:type" content="image/jpeg" />',
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      `<meta property="og:image:alt" content="${attr(meta.alt)}" />`,
    ] : []),
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${attr(meta.title)}" />`,
    `<meta name="twitter:description" content="${attr(meta.description)}" />`,
    ...(meta.image ? [
      `<meta name="twitter:image" content="${attr(meta.image)}" />`,
      `<meta name="twitter:image:alt" content="${attr(meta.alt)}" />`,
    ] : []),
  ];
  return `${html.slice(0, start)}<!-- META -->\n  ${tags.join('\n  ')}\n  ${html.slice(end)}`;
}
