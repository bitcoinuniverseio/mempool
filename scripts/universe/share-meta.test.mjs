import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewriteShareMeta, shareMetaFor } from './share-meta.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const template = readFileSync(join(here, '../../frontend/src/index.mempool.html'), 'utf8');

const COLLECTIONS = {
  'pizza-pets': { name: 'Pizza Pets Game', items: 10100, verified: true, description: 'Bitcoin’s first digital pet. Feed it or it dies forever!' },
  BK2: { name: 'BK2 <script>', items: 0, verified: false, description: null },
};

function context(overrides = {}) {
  return {
    origin: 'https://explorer.bitcoinuniverse.io',
    collectionCount: 161,
    collection: (slug) => COLLECTIONS[slug] || null,
    collectionCard: (slug) => (slug === 'pizza-pets' ? '/share/collection/pizza-pets.jpg?v=1' : null),
    sectionCard: (name) => `/resources/universe/share/${name}.jpg?v=2`,
    protocolCard: (id) => (id === 'runes' ? '/resources/universe/share/protocol/runes.jpg?v=3' : null),
    protocolName: (id) => ({ runes: 'Runes', rare_sats: 'Rare Sats' }[id] || null),
    ...overrides,
  };
}

test('a collection link previews with that collection, its art and its size', () => {
  const meta = shareMetaFor('/collection/pizza-pets', context());
  assert.equal(meta.title, 'Pizza Pets Game | Universe Explorer');
  assert.match(meta.description, /^10,100 items on Bitcoin, verified\. Bitcoin’s first digital pet/);
  assert.equal(meta.image, 'https://explorer.bitcoinuniverse.io/share/collection/pizza-pets.jpg?v=1');
  assert.equal(meta.url, 'https://explorer.bitcoinuniverse.io/collection/pizza-pets');
  assert.equal(shareMetaFor('/collections/pizza-pets', context()).image, meta.image);
});

test('a collection without its own card falls back to the collections card', () => {
  const meta = shareMetaFor('/collection/BK2', context());
  assert.equal(meta.image, 'https://explorer.bitcoinuniverse.io/resources/universe/share/collections.jpg?v=2');
  assert.match(meta.description, /^A collection on Bitcoin\./);
});

test('an unknown collection still gets a collection preview, not the home one', () => {
  const meta = shareMetaFor('/collection/nope', context());
  assert.equal(meta.title, 'Collection | Universe Explorer');
  assert.match(meta.image, /collections\.jpg/);
});

test('sections lead with their own cards', () => {
  const card = (path) => shareMetaFor(path, context()).image.replace(/^.*\/share\//, '').replace(/\?.*$/, '');
  assert.equal(card('/'), 'home.jpg');
  assert.equal(card('/collections'), 'collections.jpg');
  assert.equal(card('/tokens'), 'tokens.jpg');
  assert.equal(card('/rune/UNCOMMON•GOODS'), 'tokens.jpg');
  assert.equal(card('/protocols'), 'protocols.jpg');
  assert.equal(card('/protocols/runes'), 'protocol/runes.jpg');
  assert.equal(card('/protocols/rare-sats'), 'protocols.jpg');
  assert.equal(card('/pulse'), 'pulse.jpg');
  assert.equal(card('/block/870000'), 'explorer.jpg');
  assert.equal(card('/somewhere/else'), 'home.jpg');
  assert.match(shareMetaFor('/collections', context()).description, /^161 Bitcoin collections/);
});

test('a link to an inscription previews with its own art', () => {
  const id = `${'ab'.repeat(32)}i0`;
  const own = context({ inscriptionCard: (chain, asked) => (asked === id ? `/share/inscription/${chain}/${asked}.jpg` : null) });
  const meta = shareMetaFor(`/inscription/${id}`, own);
  assert.equal(meta.image, `https://explorer.bitcoinuniverse.io/share/inscription/bitcoin/${id}.jpg`);
  assert.equal(meta.alt, 'Inscription abababab…ababi0');
  assert.match(shareMetaFor(`/es/dogecoin/inscription/${id}`, own).image, /\/share\/inscription\/dogecoin\//);
  for (const path of ['/inscription/12345', `/testnet4/inscription/${id}`]) {
    assert.match(shareMetaFor(path, own).image, /share\/explorer\.jpg/, path);
  }
  assert.match(shareMetaFor(`/inscription/${id}`, context()).image, /share\/explorer\.jpg/);
});

test('a block that is not mined yet is shared as a countdown', () => {
  const at = { newestBlock: 982_263, now: Date.UTC(2026, 11, 30) };
  const meta = shareMetaFor('/block/1000000', context(at));
  assert.equal(meta.title, 'Countdown to Bitcoin block 1,000,000 | Universe Explorer');
  assert.equal(meta.description, 'Not mined yet. Expected around May 2027. See how many blocks are left.');
  assert.match(meta.image, /to-come\.jpg/);
  assert.equal(shareMetaFor('/es/block/1000000', context(at)).title, meta.title);
  assert.equal(shareMetaFor('/block/99999999', context(at)).description, 'Not mined yet. See how many blocks are left.');
  for (const [path, context_] of [['/block/982263', context(at)], ['/block/982265', context(at)], ['/block/1000000', context()],
    ['/testnet4/block/1000000', context(at)], ['/dogecoin/block/7000000', context(at)]]) {
    assert.doesNotMatch(shareMetaFor(path, context_).title, /Countdown/, path);
  }
});

test('locale, network and chain prefixes are read through', () => {
  assert.equal(shareMetaFor('/es/collection/pizza-pets', context()).title, 'Pizza Pets Game | Universe Explorer');
  assert.equal(shareMetaFor('/testnet4/block/12', context()).title, 'Bitcoin block 12 | Universe Explorer');
  assert.equal(shareMetaFor('/dogecoin/block/5000000', context()).title, 'Dogecoin block 5,000,000 | Universe Explorer');
  assert.equal(shareMetaFor('/protocols/rare-sats', context()).title, 'Rare Sats | Universe Explorer');
  assert.match(shareMetaFor('/tx/' + 'ab'.repeat(32), context()).title, /^Bitcoin transaction abababab…ababab \|/);
});

test('a missing card set leaves the preview without a picture rather than a broken one', () => {
  const meta = shareMetaFor('/', context({ sectionCard: () => null }));
  assert.equal(meta.image, null);
  const html = rewriteShareMeta(template, meta);
  assert.doesNotMatch(html, /og:image/);
});

test('the document gets the page preview, escaped, and nothing else changes', () => {
  const meta = shareMetaFor('/collection/BK2', context());
  const html = rewriteShareMeta(template, meta);
  assert.match(html, /<meta property="og:title" content="BK2 &lt;script&gt; \| Universe Explorer" \/>/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);
  assert.equal((html.match(/<meta property="og:image" /g) || []).length, 1);
  assert.doesNotMatch(html, /<script>[^<]*BK2/);
  const scripts = (doc) => [...doc.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
    .map((m) => createHash('sha256').update(m[2]).digest('base64'));
  assert.deepEqual(scripts(html), scripts(template));
  const outside = (doc) => doc.replace(/<!-- META -->[\s\S]*<!-- END META -->/, '');
  assert.equal(outside(html), outside(template));
});

test('the page title and plain description stay the app base values', () => {
  // The app reads both at start-up and builds every later title from them, so
  // a per-page value here showed up as "KNOT HEADS - KNOT HEADS | ..." in tabs.
  const html = rewriteShareMeta(template, shareMetaFor('/collection/pizza-pets', context()));
  assert.equal(html.match(/<title>[^<]*<\/title>/)[0], template.match(/<title>[^<]*<\/title>/)[0]);
  assert.equal(html.match(/<meta name="description"[^>]*>/)[0], template.match(/<meta name="description"[^>]*>/)[0]);
  assert.equal((html.match(/<meta name="description"/g) || []).length, 1);
});

test('copy stays plain: no em dashes anywhere in a preview', () => {
  for (const path of ['/', '/collections', '/collection/pizza-pets', '/tokens', '/protocols', '/protocols/runes', '/pulse', '/block/1', '/tx/' + 'a'.repeat(64), '/address/bc1qxyz']) {
    const meta = shareMetaFor(path, context());
    assert.doesNotMatch(`${meta.title} ${meta.description} ${meta.alt}`, /\u2014/);
  }
});
