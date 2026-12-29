/**
 * The scripts each page needs, named in its document so the browser fetches
 * them all at once. Without this a page discovers its scripts in waves: main,
 * then the page shell, then the page, each a round trip after the last has
 * been downloaded and run.
 *
 * The build already holds the answer. The runtime file maps chunk numbers to
 * file names, and each lazy route names the chunks it loads. Anything this
 * cannot read is left out, and the page then loads as it did before.
 */
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_PRELOADS = 32;
const LOADER = /\bload(?:Children|Component):\(\)=>(Promise\.all\(\[[^\]]*\]\)|\w+\.e\(\d+\))(?:\.then\(\w+\.bind\([^)]*\)\))?(?:\.then\(\w+=>\w+\.(\w+)\))?/;
const HOME_MODULES = ['BitcoinGraphsModule', 'GraphsModule'];
/** Where the graph pages name the charting library, which only pages with a chart need. */
const CHARTS = /\becharts:\(\)=>(Promise\.all\(\[[^\]]*\]\)|\w+\.e\(\d+\))/;
const SHELL_MODULE = 'MasterPageModule';

/** Read by the home page before it can draw anything below the hero. */
const HOME_DATA = [
  '/hub/collection-cache/catalog/ordinals',
  '/hub/runes/market?duration=7d',
  '/api/v1/art/recent',
];

/** Chunk number to file name, from the runtime's own table. */
export function chunkFiles(runtime) {
  const files = new Map();
  for (const [, id, hash] of runtime.matchAll(/(\d+):"([0-9a-f]{16,20})"/g)) files.set(id, `${id}.${hash}.js`);
  const named = runtime.match(/\((\d+)===\w+\?"([a-z-]+)":\w+\)/);
  if (named && files.has(named[1])) files.set(named[1], files.get(named[1]).replace(named[1], named[2]));
  return files;
}

function readLoader(text) {
  const match = text.match(LOADER);
  if (!match) return null;
  return {
    ids: [...match[1].matchAll(/\.e\((\d+)\)/g)].map(m => m[1]),
    name: match[2] || null,
  };
}

/** Every route in a script: its path, and for a lazy one the chunks it loads and the export it opens. */
export function routesOf(source) {
  const starts = [...source.matchAll(/\bpath:"([^"]*)"/g)];
  const routes = [];
  for (let i = 0; i < starts.length; i++) {
    const loader = readLoader(source.slice(starts[i].index, Math.min(starts[i + 1]?.index ?? source.length, starts[i].index + 1500)));
    routes.push({ path: starts[i][1], ids: loader?.ids || [], name: loader?.name || null });
  }
  return routes;
}

/** How well a route pattern fits a page: exact words beat parameters, no fit is -1. */
export function routeScore(pattern, segments) {
  const parts = pattern.split('/').filter(Boolean);
  if (!parts.length || parts.length > segments.length || parts[0].startsWith(':') || parts[0] === '**') return -1;
  let score = 0;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith(':')) score += 1;
    else if (parts[i] === segments[i]) score += 3;
    else return -1;
  }
  return score;
}

/** Reads one build folder. Null when it does not look like a build. */
export async function readRouteMap(dir) {
  const names = readdirSync(dir);
  const runtime = names.find(name => /^runtime\.[0-9a-f]+\.js$/.test(name));
  const main = names.find(name => /^main\.[0-9a-f]+\.js$/.test(name));
  if (!runtime || !main) return null;
  const files = chunkFiles(await readFile(join(dir, runtime), 'utf8'));
  const present = new Set(names);
  const toFiles = ids => ids.map(id => files.get(id)).filter(name => name && present.has(name));
  const routesIn = async list => {
    const out = [];
    for (const name of list) out.push(...routesOf(await readFile(join(dir, name), 'utf8')));
    return out;
  };

  const top = await routesIn([main]);
  const home = [];
  const charts = [];
  let level = top;
  for (const module of HOME_MODULES) {
    const route = level.find(entry => entry.name === module);
    if (!route) break;
    const group = toFiles(route.ids);
    home.push(...group);
    level = await routesIn(group);
    for (const name of group) {
      const library = (await readFile(join(dir, name), 'utf8')).match(CHARTS);
      if (library) charts.push(...toFiles([...library[1].matchAll(/\.e\((\d+)\)/g)].map(m => m[1])));
    }
  }
  const shellRoute = top.find(entry => entry.name === SHELL_MODULE);
  const shell = shellRoute ? toFiles(shellRoute.ids) : [];
  const page = base => entry => ({ path: entry.path, files: [...new Set([...base, ...toFiles(entry.ids)])] });
  const pages = [...(await routesIn(shell)).map(page(shell)), ...level.map(page([...home, ...charts]))];
  return { home: [...new Set(home)], pages };
}

/** The scripts a page needs beyond the ones its document already names. */
export function scriptsFor(map, pathname) {
  if (!map) return [];
  const segments = pathname.split('/').filter(Boolean);
  if (!segments.length) return map.home.slice(0, MAX_PRELOADS);
  let best = null;
  let bestScore = 0;
  for (const page of map.pages) {
    const score = routeScore(page.path, segments);
    // A route can be declared twice, once as a plain wrapper: the fuller list is the real page.
    if (score > bestScore || (best && score === bestScore && page.files.length > best.files.length)) { best = page; bestScore = score; }
  }
  // An address no page claims, such as another network's, loads as it always has.
  return best ? best.files.slice(0, MAX_PRELOADS) : [];
}

/** The document with its scripts, and the home page's data, asked for up front. */
export function withPreloads(html, map, pathname) {
  const scripts = scriptsFor(map, pathname);
  const at = html.indexOf('</head>');
  if (!scripts.length || at < 0) return html;
  const home = !pathname.split('/').filter(Boolean).length;
  const links = [
    ...scripts.map(name => `<link rel="modulepreload" href="${name}">`),
    ...(home ? HOME_DATA.map(url => `<link rel="preload" as="fetch" crossorigin="anonymous" href="${url}">`) : []),
  ];
  return html.slice(0, at) + links.join('') + html.slice(at);
}

const maps = new Map();

/** The route map of a build folder once it has been read. The first ask starts the read. */
export function routeMapFor(dir) {
  if (!maps.has(dir)) {
    maps.set(dir, null);
    readRouteMap(dir).then(map => maps.set(dir, map)).catch(() => {});
  }
  return maps.get(dir);
}
