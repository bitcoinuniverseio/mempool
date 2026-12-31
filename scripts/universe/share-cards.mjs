#!/usr/bin/env node
/*
 * Share cards: the 1200 x 630 pictures a link to Universe Explorer shows when
 * it is pasted into a chat, a post or a message.
 *
 * Every card leads with real artwork, because what people come here for is
 * the collections, tokens and communities built on Bitcoin, not block data.
 *
 *   - Section cards (home, collections, tokens, protocols, pulse, explorer, to-come)
 *     and one card per protocol go to frontend/src/resources/universe/share
 *     and ship with the app.
 *   - One card per collection goes to --collections-out. Those are uploaded
 *     to the gateway state directory (share/collection/<slug>.jpg), because
 *     the collection list changes without a release.
 *
 * Art is read from the live explorer (its own /hub proxy), so the cards show
 * the same pictures the app does. Rendering uses a local headless Chrome:
 *
 *   node scripts/universe/share-cards.mjs [--only home,collections] \
 *     [--collections-out /path] [--skip-collections] [--origin https://...]
 */
import { mkdir, writeFile, rm, readFile, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const ORIGIN = option('--origin', 'https://explorer.bitcoinuniverse.io').replace(/\/$/, '');
const SECTION_OUT = path.resolve(option('--out', path.join(repo, 'frontend/src/resources/universe/share')));
const COLLECTIONS_OUT = path.resolve(option('--collections-out', path.join(tmpdir(), 'universe-share-collections')));
const ONLY = option('--only', '').split(',').filter(Boolean);
const SLUGS = new Set(option('--slugs', '').split(',').filter(Boolean));
const CHROME = process.env.CHROME
  || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WORK = path.join(tmpdir(), 'universe-share-work');
// More than three Chrome renders at once starts to time out on a laptop.
const PARALLEL = Number(option('--parallel', '3'));

const MARK = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="7.5" y="7.5" width="31" height="31" rx="3.5" fill="none" stroke="currentColor" stroke-width="5" opacity="0.45"/><rect x="25.5" y="25.5" width="31" height="31" rx="3.5" fill="currentColor"/></svg>`;

/* ---------- data ---------- */

async function json(pathname) {
  const response = await fetch(ORIGIN + pathname, {
    headers: { accept: 'application/json', 'user-agent': 'universe-share-cards' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`${pathname}: ${response.status}`);
  return response.json();
}

/** Same mapping the app uses (universe-hub.service.ts hubPath). */
function hubArt(value) {
  if (!value) return null;
  if (/^\/(collection-media|universe-media|ordinals)\//.test(value)) return ORIGIN + '/hub' + value;
  if (value.startsWith('https://cdn.idclub.io/alkanes/')) return ORIGIN + '/hub-ext/idclub' + value.slice('https://cdn.idclub.io'.length);
  if (value.startsWith('https://bitcoinuniverse.io/img/op20/')) return ORIGIN + '/hub-site' + value.slice('https://bitcoinuniverse.io'.length);
  return null;
}

async function collections() {
  const body = await json('/hub/collection-cache/catalog/ordinals');
  return (body?.data?.collections || [])
    .filter((row) => row?.slug && /^[A-Za-z0-9_.-]{1,80}$/.test(row.slug) && row.name)
    .map((row) => ({
      slug: row.slug,
      name: String(row.name).trim(),
      items: Number(row.totalItems) || 0,
      verified: !!row.verified,
      featured: !!row.featured,
      art: hubArt(row.imageUrl),
    }));
}

/** Item pictures for a collection, cheapest first, as the collection page lists them. */
async function itemArt(slug) {
  const body = await json(`/hub/collection-cache/collections/${encodeURIComponent(slug)}/market-items?limit=24&listingStatus=all&sort=price&sortDirection=asc`).catch(() => null);
  const urls = [];
  for (const row of body?.items || body?.data || []) {
    const id = row.inscriptionId || row.inscription_id || row.listingData?.ask?.inscriptionId;
    if (!id || !/^[0-9a-f]{64}i\d+$/.test(id)) continue;
    const type = row.universe?.contentType || row.listingData?.ask?.inscriptionContentType || '';
    const display = hubArt(row.universe?.displayUrl);
    if (display) urls.push(display);
    else if (/^image\//.test(type)) urls.push(`${ORIGIN}/hub/ordinals/content/${id}`);
  }
  return urls;
}

async function tokens() {
  const [alkanes, op20] = await Promise.all([
    json('/hub/alkanes/trade?page=1&limit=60&query=&order=trades&direction=desc&duration=all').catch(() => null),
    json('/hub/op20/indexer?tick=&status=all&limit=60&offset=1&orderBy=0&orderDir=DESC').catch(() => null),
  ]);
  const out = [];
  for (const row of alkanes?.data || []) {
    const art = hubArt(row.image);
    if (art) out.push({ name: String(row.name), art });
  }
  for (const row of op20?.data || []) {
    const art = hubArt(row.img);
    if (art) out.push({ name: String(row.ticker), art });
  }
  return out;
}

async function protocols() {
  const body = await json('/api/v1/universe/protocols');
  const source = await readFile(path.join(repo, 'frontend/src/app/universe/protocol-badge/protocol-badge.component.ts'), 'utf8');
  const logos = {};
  for (const match of source.matchAll(/^\s{2}([a-z0-9_]+): \{ src: '([^']+)', tile: '(light|dark)' \}/gm)) {
    logos[match[1]] = { src: match[2], tile: match[3] };
  }
  return (body?.protocols || []).map((row) => ({
    id: row.id,
    // The registry still sends the first name; the site shows Zordinals (protocol-names.ts).
    name: row.id === 'zerdinals' ? 'Zordinals' : row.displayName || row.shortName || row.id,
    chain: row.chain,
    logo: logos[row.id] ? { src: ORIGIN + logos[row.id].src, tile: logos[row.id].tile } : null,
  }));
}

/*
 * Every picture is downloaded and checked before a card uses it, then inlined,
 * so a slow or missing image never leaves an empty tile in a card.
 */
const artCache = new Map();
async function inline(url) {
  if (!url) return null;
  if (!artCache.has(url)) {
    artCache.set(url, (async () => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (attempt) await new Promise((done) => setTimeout(done, 1500 * attempt));
        try {
          const response = await fetch(url, { headers: { 'user-agent': 'universe-share-cards' }, signal: AbortSignal.timeout(45_000) });
          const type = (response.headers.get('content-type') || '').split(';')[0].trim();
          if (!response.ok || !/^image\/(png|jpe?g|webp|gif|svg\+xml|avif)$/.test(type)) return null;
          const bytes = Buffer.from(await response.arrayBuffer());
          if (bytes.length < 40) return null;
          return `data:${type};base64,${bytes.toString('base64')}`;
        } catch { /* retried with a growing pause */ }
      }
      return null;
    })());
  }
  return artCache.get(url);
}

/** The first `want` pictures of `urls` that load, in order, without repeats. */
async function loadable(urls, want) {
  const out = [];
  const seen = new Set();
  for (let i = 0; i < urls.length && out.length < want; i += 8) {
    const batch = urls.slice(i, i + 8).filter((u) => u && !seen.has(u));
    batch.forEach((u) => seen.add(u));
    const data = await Promise.all(batch.map(inline));
    for (const d of data) if (d && out.length < want && !out.includes(d)) out.push(d);
  }
  return out;
}

/* ---------- templates ---------- */

const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const count = (n) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`
  : n >= 10_000 ? `${Math.round(n / 1000)}k` : n.toLocaleString('en-US');

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body {
    position: relative;
    background: #120d14;
    color: #fbf6f9;
    font-family: -apple-system, "SF Pro Display", "Helvetica Neue", Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 600; letter-spacing: -0.01em; }
  .brand svg { width: 40px; height: 40px; color: #ff8ab8; }
  .brand span { opacity: 0.92; }
  .url { font-size: 22px; opacity: 0.62; letter-spacing: 0.01em; }
  h1 { font-size: 76px; line-height: 1.02; font-weight: 800; letter-spacing: -0.035em; }
  .lede { font-size: 30px; line-height: 1.3; opacity: 0.78; font-weight: 500; }
  .pink { color: #ff8ab8; }
  img { display: block; }
  .tile { background: #231a26; object-fit: cover; image-rendering: auto; }
`;

function page(css, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`;
}

/** Art-led split card: copy on the left, a tilted wall of art on the right. */
function mosaicCard({ title, lede, art, round = false }) {
  // A wall with gaps reads as broken. Refuse rather than ship a bare card.
  if (art.length < 12) throw new Error(`only ${art.length} pictures loaded for "${title.replace(/<[^>]+>/g, '')}"`);
  const tiles = art.slice(0, 16).map((src) => `<img class="tile" src="${src}" alt="">`).join('');
  return page(`
    .wall { position: absolute; top: -150px; right: -170px; width: 860px; height: 930px;
      display: grid; grid-template-columns: repeat(4, 190px); gap: 18px; transform: rotate(-12deg); }
    .wall .tile { width: 190px; height: 190px; border-radius: ${round ? '50%' : '22px'}; box-shadow: 0 14px 40px #00000066; }
    .fade { position: absolute; inset: 0; background: linear-gradient(90deg, #120d14 0%, #120d14 38%, #120d14d9 50%, #120d1400 72%); }
    .copy { position: absolute; left: 72px; top: 64px; bottom: 60px; width: 600px; display: flex; flex-direction: column; }
    .copy h1 { margin-top: auto; }
    .copy .lede { margin-top: 22px; }
    .copy .url { margin-top: 34px; }
  `, `
    <div class="wall">${tiles}</div>
    <div class="fade"></div>
    <div class="copy">
      <div class="brand">${MARK}<span>Universe Explorer</span></div>
      <h1>${title}</h1>
      <p class="lede">${esc(lede)}</p>
      <p class="url">explorer.bitcoinuniverse.io</p>
    </div>`);
}

function protocolsCard(list, total) {
  const tiles = list.map((p) => `<div class="logo ${p.tile}"><img src="${p.data}" alt=""></div>`).join('');
  return page(`
    .wall { position: absolute; top: -110px; right: -120px; width: 780px; display: grid;
      grid-template-columns: repeat(4, 170px); gap: 22px; transform: rotate(-12deg); }
    .logo { width: 170px; height: 170px; border-radius: 34px; display: grid; place-items: center; box-shadow: 0 14px 40px #00000066; overflow: hidden; }
    .logo.dark { background: #1f1722; }
    .logo.light { background: #f6eff3; }
    .logo img { width: 100%; height: 100%; object-fit: cover; }
    .fade { position: absolute; inset: 0; background: linear-gradient(90deg, #120d14 0%, #120d14 38%, #120d14d9 50%, #120d1400 72%); }
    .copy { position: absolute; left: 72px; top: 64px; bottom: 60px; width: 600px; display: flex; flex-direction: column; }
    .copy h1 { margin-top: auto; }
    .copy .lede { margin-top: 22px; }
    .copy .url { margin-top: 34px; }
  `, `
    <div class="wall">${tiles}</div>
    <div class="fade"></div>
    <div class="copy">
      <div class="brand">${MARK}<span>Universe Explorer</span></div>
      <h1>Every protocol<br><span class="pink">on Bitcoin</span></h1>
      <p class="lede">Ordinals, Runes, Alkanes, BRC-20, Stamps and ${Math.max(0, total - 5)} more, read straight from the chain.</p>
      <p class="url">explorer.bitcoinuniverse.io/protocols</p>
    </div>`);
}

function protocolCard(protocol) {
  const chain = protocol.chain && protocol.chain !== 'bitcoin'
    ? protocol.chain.charAt(0).toUpperCase() + protocol.chain.slice(1) : 'Bitcoin';
  const logo = protocol.data
    ? `<div class="logo ${protocol.logo.tile}"><img src="${protocol.data}" alt=""></div>`
    : `<div class="logo dark mono">${esc(protocol.name.slice(0, 2))}</div>`;
  return page(`
    .glow { position: absolute; right: -80px; top: -60px; width: 760px; height: 760px; border-radius: 50%;
      background: radial-gradient(circle, #ff8ab833 0%, #ff8ab800 65%); }
    .logo { position: absolute; right: 110px; top: 115px; width: 400px; height: 400px; border-radius: 80px;
      display: grid; place-items: center; overflow: hidden; box-shadow: 0 30px 80px #00000080; }
    .logo.dark { background: #1f1722; }
    .logo.light { background: #f6eff3; }
    .logo img { width: 100%; height: 100%; object-fit: cover; }
    .logo.mono { font-size: 150px; font-weight: 800; color: #ff8ab8; letter-spacing: -0.04em; }
    .copy { position: absolute; left: 72px; top: 64px; bottom: 60px; width: 560px; display: flex; flex-direction: column; }
    .copy h1 { margin-top: auto; font-size: ${protocol.name.length > 12 ? 68 : 84}px; }
    .copy .lede { margin-top: 22px; }
    .copy .url { margin-top: 34px; }
  `, `
    <div class="glow"></div>
    ${logo}
    <div class="copy">
      <div class="brand">${MARK}<span>Universe Explorer</span></div>
      <h1>${esc(protocol.name)}</h1>
      <p class="lede">Every ${esc(protocol.name)} asset on ${esc(chain)}, with its art, holders and history.</p>
      <p class="url">explorer.bitcoinuniverse.io</p>
    </div>`);
}

/** A stable number from a slug, so a collection keeps its colours between runs. */
function seedOf(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return h;
}
const hueOf = (slug) => seedOf(slug) % 360;

/**
 * For a collection with no picture the explorer can show: its initials on a
 * tile of its own colour, with a pattern of squares (the Universe mark's
 * shape) drawn from its name, so each one still looks like itself.
 */
function generatedCover(collection) {
  const hue = hueOf(collection.slug);
  let seed = seedOf(collection.slug + ':pattern');
  const next = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; seed ^= seed >>> 13; return (seed % 1000) / 1000; };
  const cells = Array.from({ length: 36 }, () => {
    const v = next();
    return `<i style="opacity:${v < 0.35 ? 0 : (0.08 + v * 0.42).toFixed(2)}"></i>`;
  }).join('');
  const words = collection.name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || '?').slice(0, 1)).toUpperCase();
  return `<div class="cover made" style="background: linear-gradient(140deg, hsl(${hue} 72% 52%), hsl(${(hue + 48) % 360} 70% 26%))">
      <div class="cells">${cells}</div><span>${esc(initials)}</span></div>`;
}

function collectionCard(collection) {
  const name = collection.name;
  const size = name.length > 34 ? 52 : name.length > 22 ? 62 : 76;
  const art = collection.data
    ? `<img class="cover" src="${collection.data}" alt="">`
    : collection.items4?.length === 4
      ? `<div class="cover grid">${collection.items4.map((d) => `<img src="${d}" alt="">`).join('')}</div>`
      : collection.items4?.length
        ? `<img class="cover" src="${collection.items4[0]}" alt="">`
    : generatedCover(collection);
  const backdropArt = collection.data || collection.items4?.[0];
  const hue = hueOf(collection.slug);
  const backdrop = backdropArt
    ? `<img class="backdrop" src="${backdropArt}" alt="">`
    : `<div class="backdrop" style="background: radial-gradient(circle at 78% 50%, hsl(${hue} 70% 40% / 0.75), hsl(${hue} 60% 12% / 0) 62%)"></div>`;
  return page(`
    .backdrop { position: absolute; inset: -60px; width: calc(100% + 120px); height: calc(100% + 120px);
      object-fit: cover; filter: blur(48px) saturate(1.25); opacity: 0.55; }
    .shade { position: absolute; inset: 0; background: linear-gradient(90deg, #120d14f2 0%, #120d14cc 46%, #120d1466 100%); }
    .cover { position: absolute; right: 64px; top: 64px; width: 502px; height: 502px; border-radius: 36px;
      object-fit: cover; background: #231a26; box-shadow: 0 30px 80px #00000099; image-rendering: auto; }
    .cover.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; background: none; box-shadow: none; border-radius: 0; }
    .cover.grid img { width: 244px; height: 244px; border-radius: 26px; object-fit: cover; background: #231a26; box-shadow: 0 20px 60px #00000099; image-rendering: pixelated; }
    .cover.made { overflow: hidden; display: grid; place-items: center; }
    .cover.made .cells { position: absolute; inset: 26px; display: grid; grid-template-columns: repeat(6, 1fr); gap: 14px; }
    .cover.made .cells i { display: block; border-radius: 12px; background: #ffffff; }
    .cover.made span { position: relative; font-size: 190px; font-weight: 800; letter-spacing: -0.05em; color: #ffffff; text-shadow: 0 12px 40px #00000059; }
    .cover.mono { display: grid; place-items: center; font-size: 220px; font-weight: 800; color: #ff8ab8; }
    .copy { position: absolute; left: 72px; top: 64px; bottom: 60px; width: 520px; display: flex; flex-direction: column; }
    .kicker { margin-top: auto; font-size: 24px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #ff8ab8; }
    .copy h1 { margin-top: 14px; font-size: ${size}px; overflow-wrap: anywhere;
      display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .facts { margin-top: 26px; display: flex; gap: 14px; flex-wrap: wrap; }
    .fact { font-size: 24px; font-weight: 600; padding: 10px 18px; border-radius: 999px; background: #ffffff1f; }
    .fact.ok { background: #ff8ab833; color: #ffd3e4; }
    .copy .url { margin-top: 30px; }
  `, `
    ${backdrop}
    <div class="shade"></div>
    ${art}
    <div class="copy">
      <div class="brand">${MARK}<span>Universe Explorer</span></div>
      <p class="kicker">Collection on Bitcoin</p>
      <h1>${esc(name)}</h1>
      <div class="facts">
        ${collection.items ? `<span class="fact">${count(collection.items)} items</span>` : ''}
        ${collection.verified ? '<span class="fact ok">✓ Verified</span>' : ''}
      </div>
      <p class="url">explorer.bitcoinuniverse.io</p>
    </div>`);
}

/* ---------- rendering ---------- */

/** A PNG as JPEG where macOS's own converter is missing: the browser that drew it also converts it. */
async function jpegWithChrome(png, base) {
  const data = (await readFile(png)).toString('base64');
  await writeFile(base + '-jpeg.html', `<body><script>const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;c.getContext('2d').drawImage(i,0,0);document.body.textContent=c.toDataURL('image/jpeg',0.84)};i.src='data:image/png;base64,${data}'</script></body>`);
  const { stdout } = await run(CHROME, ['--headless=new', '--disable-gpu', '--virtual-time-budget=5000', `--user-data-dir=${base}-profile`, '--dump-dom', 'file://' + base + '-jpeg.html'], { timeout: 90_000, maxBuffer: 64 << 20 });
  await rm(base + '-jpeg.html', { force: true });
  const jpeg = stdout.match(/>data:image\/jpeg;base64,([A-Za-z0-9+/=]+)</)?.[1];
  if (!jpeg) throw new Error('the browser returned no JPEG');
  return Buffer.from(jpeg, 'base64');
}

async function render(html, outFile) {
  await mkdir(WORK, { recursive: true });
  await mkdir(path.dirname(outFile), { recursive: true });
  const base = path.join(WORK, path.basename(outFile, '.jpg') + '-' + Math.random().toString(36).slice(2));
  await writeFile(base + '.html', html);
  await run(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--force-device-scale-factor=1', '--window-size=1200,630', '--virtual-time-budget=20000',
    `--user-data-dir=${base}-profile`, `--screenshot=${base}.png`, 'file://' + base + '.html',
  ], { timeout: 90_000 });
  if (process.platform === 'darwin') await run('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '84', base + '.png', '--out', outFile]);
  else await writeFile(outFile, await jpegWithChrome(base + '.png', base));
  await rm(base + '-profile', { recursive: true, force: true });
  await rm(base + '.png', { force: true });
  await rm(base + '.html', { force: true });
  const { size } = await stat(outFile);
  return size;
}

async function pool(jobs) {
  let next = 0;
  let failed = 0;
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++];
      try {
        const html = job.html ?? await job.make();
        const size = await render(html, job.out);
        console.log(`${path.relative(repo, job.out).startsWith('..') ? job.out : path.relative(repo, job.out)}  ${(size / 1024).toFixed(0)} KB`);
      } catch (error) {
        failed += 1;
        console.error(`failed ${job.out}: ${error.killed ? "timed out" : `exit ${error.code} ${error.signal || ""}`} ${String(error.stderr || "").trim().split("\n").slice(-2).join(" | ")}`);
      }
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return failed;
}

const want = (name) => !ONLY.length || ONLY.includes(name);

async function main() {
  const [all, tokenArt, protocolList] = await Promise.all([collections(), tokens(), protocols()]);
  const ranked = all.filter((c) => c.art).sort((a, b) => (b.verified - a.verified) || (b.items - a.items));
  const art = await loadable(ranked.map((c) => c.art), 40);
  const pick = (seed) => art.map((v, i) => [((i + 1) * seed) % 97, v]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const bitcoinProtocols = protocolList.filter((p) => p.chain === 'bitcoin');
  for (const protocol of protocolList) protocol.data = protocol.logo ? await inline(protocol.logo.src) : null;

  const jobs = [];
  const section = (name, html) => { if (want(name)) jobs.push({ out: path.join(SECTION_OUT, `${name}.jpg`), html }); };
  section('home', mosaicCard({
    title: 'Everything built <span class="pink">on Bitcoin</span>',
    lede: 'Collections, tokens and the communities behind them, block by block.',
    art,
  }));
  section('collections', mosaicCard({
    title: 'Collections<br><span class="pink">on Bitcoin</span>',
    lede: `${all.length} communities and their art, owners and prices in one place.`,
    art: pick(37),
  }));
  if (want('tokens')) {
    section('tokens', mosaicCard({
      title: 'Tokens<br><span class="pink">on Bitcoin</span>',
      lede: 'Runes, Alkanes, OP-20 and more. See what is trading and who holds it.',
      art: await loadable(tokenArt.map((t) => t.art), 16),
      round: true,
    }));
  }
  const seenLogo = new Set();
  const wall = bitcoinProtocols.filter((p) => p.data && !seenLogo.has(p.logo.src) && seenLogo.add(p.logo.src))
    .map((p) => ({ data: p.data, tile: p.logo.tile }));
  if (want('protocols') && wall.length < 12) throw new Error(`only ${wall.length} protocol logos loaded`);
  section('protocols', protocolsCard(wall.slice(0, 16), bitcoinProtocols.length));
  section('pulse', mosaicCard({
    title: 'What is moving <span class="pink">on Bitcoin</span>',
    lede: 'The collections, tokens and blocks people are watching right now.',
    art: pick(53),
  }));
  section('explorer', mosaicCard({
    title: 'See what every block <span class="pink">carries</span>',
    lede: 'Blocks, transactions and addresses, with the art and tokens inside them.',
    art: pick(71),
  }));
  section('to-come', mosaicCard({
    title: 'This block is<br><span class="pink">on its way</span>',
    lede: 'See how many blocks are left and when to expect it.',
    art: pick(97),
  }));
  if (want('protocol')) {
    await mkdir(SECTION_OUT, { recursive: true });
    const names = Object.fromEntries(protocolList.map((p) => [p.id, p.name]));
    await writeFile(path.join(SECTION_OUT, 'protocols.json'), JSON.stringify(names, null, 2) + '\n');
    for (const protocol of protocolList) {
      jobs.push({ out: path.join(SECTION_OUT, 'protocol', `${protocol.id.replace(/_/g, '-')}.jpg`), html: protocolCard(protocol) });
    }
  }
  if (want('collection') && !flag('--skip-collections')) {
    for (const collection of all) {
      if (SLUGS.size && !SLUGS.has(collection.slug)) continue;
      // Pictures are read inside the workers, so slow item lists overlap.
      jobs.push({
        out: path.join(COLLECTIONS_OUT, `${collection.slug}.jpg`),
        make: async () => {
          collection.data = await inline(collection.art);
          if (!collection.data) {
            const detail = await json(`/hub/collection-cache/collections/${encodeURIComponent(collection.slug)}`).catch(() => null);
            collection.data = await inline(hubArt((detail?.data || detail)?.image_url));
          }
          if (!collection.data && collection.art) console.warn(`cover unavailable for ${collection.slug}, drawing a tile`);
          if (!collection.data) collection.items4 = await loadable(await itemArt(collection.slug), 4);
          return collectionCard(collection);
        },
      });
    }
  }
  const failed = await pool(jobs);
  console.log(`${jobs.length - failed} cards written, ${failed} failed`);
  if (failed) process.exitCode = 1;
}

await main();
