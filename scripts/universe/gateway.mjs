#!/usr/bin/env node
/**
 * Universe Explorer gateway.
 *
 * One loopback listener that fronts the whole product:
 *
 *   /api/v1/art/*       ->  on-chain art decoded from our own node (art-service.mjs)
 *   /api/v1/showcase/*  ->  Zcash and Dogecoin collections, tokens and art (chain-showcase.mjs)
 *   /api/v1/universe/*  ->  the protocol overlay
 *   /api/v1/chains      ->  the protocol overlay, which owns the chain domain
 *   /api/v1/bitcoin/*   ->  the protocol overlay
 *   /api/v1/dogecoin/*  ->  the protocol overlay
 *   /api/v1/zcash/*     ->  the protocol overlay
 *   /api/v1/*           ->  the explorer backend, including WebSocket upgrades
 *   /api/*              ->  the first-party Esplora index, with /api stripped
 *   /<network>/api/*    ->  that network's own backend and index, or a
 *                           structured error when none is configured
 *   everything else     ->  the built frontend, with SPA fallback
 *
 * It exists so the public origin has a single upstream to point at, and so the
 * indexer host needs no additional system packages. Everything it does is
 * deliberately small: no rewriting of bodies beyond compressing them, no caching
 * layer of its own, no configuration language.
 *
 * Configuration, all optional:
 *   UNIVERSE_GATEWAY_HOST     default 127.0.0.1
 *   UNIVERSE_GATEWAY_PORT     default 8099
 *   UNIVERSE_GATEWAY_BACKEND  default http://127.0.0.1:8996
 *   UNIVERSE_GATEWAY_OVERLAY  default http://127.0.0.1:3400
 *   UNIVERSE_GATEWAY_OVERLAY_ROUTE_FILE
 *                                persistent atomic overlay handoff state
 *   UNIVERSE_GATEWAY_PORTFOLIO_V2
 *                                fallback, 1 enables, default 1
 *   UNIVERSE_GATEWAY_ESPLORA  unset; the local mempool/electrs Esplora API
 *   UNIVERSE_GATEWAY_ROOT     default ./frontend/dist/mempool/browser
 *   UNIVERSE_GATEWAY_BACKEND_SIGNET, _TESTNET, _TESTNET4
 *                             unset; the explorer backend for that network
 *   UNIVERSE_GATEWAY_ESPLORA_SIGNET, _TESTNET, _TESTNET4
 *                             unset; the Esplora index for that network
 */

import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { createGzip } from 'node:zlib';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { artRouteFor, createArtService, loadHidden } from './art-service.mjs';
import { createDogeRpc, createElectrum, createShowcaseService, showcaseRouteFor } from './chain-showcase.mjs';
import { backendReader, blockSummaryHashFor, createBlockSummaries } from './block-summaries.mjs';
import { createMediaCache, createShrinker, firstOf, requestedWidth } from './media-cache.mjs';
import { routeMapFor, withPreloads } from './route-preloads.mjs';
import { rewriteShareMeta, shareMetaFor } from './share-meta.mjs';

const HOST = process.env.UNIVERSE_GATEWAY_HOST || '127.0.0.1';
const PORT = Number(process.env.UNIVERSE_GATEWAY_PORT || 8099);
const BACKEND = new URL(process.env.UNIVERSE_GATEWAY_BACKEND || 'http://127.0.0.1:8996');
const OVERLAY_FALLBACK = new URL(process.env.UNIVERSE_GATEWAY_OVERLAY || 'http://127.0.0.1:3400');
const OVERLAY_ROUTE_FILE =
  process.env.UNIVERSE_GATEWAY_OVERLAY_ROUTE_FILE ||
  '/var/lib/universe-explorer/overlay-route.json';
const OVERLAY_ROUTE_SCHEMA = 'universe-overlay-route-v1';
const FULL_RELEASE_SHA = /^[0-9a-f]{40}$/;
const OVERLAY_V2_DEFAULT = String(process.env.UNIVERSE_GATEWAY_PORTFOLIO_V2 ?? '1').trim() === '1';

let lastOverlayRoute = {
  upstream: OVERLAY_FALLBACK,
  slot: 'environment',
  releaseSha: null,
  portfolioV2: OVERLAY_V2_DEFAULT,
};

function parsedOverlayRoute(text) {
  const value = JSON.parse(text);
  if (
    value?.schemaVersion !== OVERLAY_ROUTE_SCHEMA ||
    !['candidate', 'live'].includes(value.slot) ||
    !FULL_RELEASE_SHA.test(value.releaseSha) ||
    typeof value.portfolioV2 !== 'boolean'
  ) {
    throw new Error('overlay route state is invalid');
  }
  const upstream = new URL(value.origin);
  if (
    upstream.protocol !== 'http:' ||
    upstream.hostname !== '127.0.0.1' ||
    !upstream.port ||
    upstream.pathname !== '/' ||
    upstream.search ||
    upstream.hash ||
    upstream.username ||
    upstream.password
  ) {
    throw new Error('overlay route origin must be a loopback HTTP origin');
  }
  return {
    upstream,
    slot: value.slot,
    releaseSha: value.releaseSha,
    portfolioV2: value.portfolioV2,
  };
}

/**
 * Resolve the overlay for this request.
 *
 * The release tool replaces the state file atomically. A malformed or
 * temporarily unreadable file never redirects traffic somewhere new: the
 * gateway retains the last fully validated route. Removing the file restores
 * the configured live origin, which is also the safe state after a reboot.
 */
export function currentOverlayRoute() {
  try {
    lastOverlayRoute = parsedOverlayRoute(readFileSync(OVERLAY_ROUTE_FILE, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      lastOverlayRoute = {
        upstream: OVERLAY_FALLBACK,
        slot: 'environment',
        releaseSha: null,
        portfolioV2: OVERLAY_V2_DEFAULT,
      };
    }
  }
  return lastOverlayRoute;
}
/**
 * The first-party Esplora index, when this deployment runs one.
 *
 * Unset means the explorer backend still owns the whole `/api/` family, which
 * is what a deployment reading Bitcoin Core alone does. Set means
 * `MEMPOOL.BACKEND` is `esplora`, and the backend then deliberately does not
 * mount the address, transaction, block or mempool routes at all: it expects
 * the edge to send them to the index instead. Getting that split wrong is not
 * a subtle failure, it is every one of those paths answering 404 while the
 * site still loads.
 */
const ESPLORA = process.env.UNIVERSE_GATEWAY_ESPLORA
  ? new URL(process.env.UNIVERSE_GATEWAY_ESPLORA)
  : null;
/**
 * The networks a path may name ahead of `/api/`, and their upstreams.
 *
 * The frontend addresses any network other than the root one by prefixing the
 * path: `/signet/api/v1/fees/recommended`, `/testnet/api/tx/<txid>`. Each of
 * those is a different chain, so each needs its own backend and, where one is
 * run, its own index. The prefix is only ever stripped on the way to an
 * upstream that was configured for exactly that network. It is never stripped
 * and sent to the root backend, because that would answer a Signet question
 * with mainnet data and nothing in the response would say so. And a prefix
 * with no upstream is answered with a structured error rather than with the
 * SPA document, because the caller is an API consumer, not a browser.
 */
const NETWORK_PREFIXES = ['signet', 'testnet4', 'testnet'];
/**
 * IMPLEMENTATION-HANDOFF [WP-OPS] | F-OPS-SIGNET | 2026-10-16
 * C-OPS-SIGNET / C-OPS-NETWORK-ISOLATION. Preparation only.
 * Observed public /signet/api/v1/backend-info returned 503 network-unconfigured
 * at 21:57:58Z. This map correctly rejects an absent binding; do not change
 * it into a mainnet fallback. Private runtime cause beyond that binding is
 * unverified (pinned-key SSH returned 255, without diagnostics).
 * 1. After WP-BE-CONTRACT/WP-BE-REG, reuse the existing owned Signet Core,
 *    address index and protocol authorities. Qualify genesis/challenge,
 *    checkpoint hash, source revision, isolated DB/cache and activation profile.
 *    Configure UNIVERSE_GATEWAY_BACKEND_SIGNET and, only where required,
 *    UNIVERSE_GATEWAY_ESPLORA_SIGNET in the isolated test deployment. Leave
 *    production defaults and actively indexing/reorganizing processes intact.
 * 2. Keep backend prefix routing here distinct from overlay ?chain=&network=
 *    contracts in frontend/src/app/universe/universe-api.service.ts. New
 *    protocol tx/block/address reads belong to the versioned overlay and
 *    must validate context before selecting sources and cursor/cache keys.
 * 3. Exercise wrong network, absent binding, reload, timeout and recovery;
 *    assert structured API errors, never HTML or mainnet rows. Run node --test
 *    scripts/universe/gateway.test.mjs scripts/universe/gateway-overlay-handoff.test.mjs.
 *    Then qualify actual owned Signet browser -> gateway -> backend/overlay
 *    -> authority -> checkpoint -> consumer paths; fixtures alone do not pass.
 * 4. Preserve bounded concurrency and same-origin browser access; credentials
 *    stay server side. Roll back only task-owned route/configuration changes
 *    to their recorded values under the existing release lock. Keep pending
 *    test data isolated, and never start a duplicate native indexer.
 * Evidence: server handoff runtime-operational-probes.json; governing rule:
 * user brief Signet acceptance and existing NETWORK_API_PATH isolation.
 */
const NETWORK_UPSTREAMS = new Map(NETWORK_PREFIXES.map((network) => {
  const key = network.toUpperCase();
  const backend = process.env[`UNIVERSE_GATEWAY_BACKEND_${key}`];
  const esplora = process.env[`UNIVERSE_GATEWAY_ESPLORA_${key}`];
  return [network, {
    backend: backend ? new URL(backend) : null,
    esplora: esplora ? new URL(esplora) : null,
  }];
}));
const NETWORK_API_PATH = new RegExp(`^/(${NETWORK_PREFIXES.join('|')})(/api(?:/|$)|/api$)`);

for (const upstream of [
  BACKEND, OVERLAY_FALLBACK, ESPLORA,
  ...[...NETWORK_UPSTREAMS.values()].flatMap((entry) => [entry.backend, entry.esplora]),
].filter(Boolean)) {
  if (!['http:', 'https:'].includes(upstream.protocol)) {
    throw new Error('Gateway authorities must use HTTP or HTTPS.');
  }
}
const ROOT = resolve(process.env.UNIVERSE_GATEWAY_ROOT || 'frontend/dist/mempool/browser');

/**
 * The public health document: a liveness answer and nothing else.
 *
 * It used to carry the static root as an absolute filesystem path. The release
 * script only waits for the route to answer, and a path on the host is not
 * something a public origin should state. Deployment diagnostics stay with the
 * host-side release tooling, which reads the symlink itself.
 */
export function healthDocument() {
  return { status: 'ok' };
}

/** Upstream request budget. Long enough for a cold index read, short enough to fail fast. */
const UPSTREAM_TIMEOUT_MS = 30_000;

const CONTENT_TYPES = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml; charset=utf-8',
  '.mp4': 'video/mp4',
  '.wasm': 'application/wasm',
}));

/**
 * Security headers applied to every response.
 *
 * The referrer policy is the one that matters most here: a page URL on this
 * site contains an address, a transaction, or an output, so leaking it to any
 * site a visitor clicks through to would undo the rest of the privacy work.
 */
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy':
    'accelerometer=(), camera=(), display-capture=(), geolocation=(), ' +
    'gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

/**
 * Content policy for the document itself.
 *
 * Everything the page loads is served from this origin. Angular injects
 * component styles at runtime and writes style attributes for bound values, so
 * inline styles are permitted; inline script is not, and nothing is fetched
 * from anywhere else.
 */
const CONTENT_SECURITY_POLICY_PARTS = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  'upgrade-insecure-requests',
];

/**
 * The build injects one inline script into the document to name the theme
 * files, and its content changes with every build. Rather than weaken the
 * policy with 'unsafe-inline', its hash is allowed by name. Anything else
 * inline stays blocked.
 */
function inlineScriptHashes(documentFile = join(ROOT, 'index.html')) {
  const index = documentFile || join(ROOT, 'index.html');
  if (!existsSync(index)) return [];
  let html;
  try {
    html = readFileSync(index, 'utf8');
  } catch {
    return [];
  }
  const hashes = [];
  for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc\s*=/.test(match[1])) continue;
    const body = match[2];
    if (!body) continue;
    hashes.push(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  return hashes;
}

/**
 * The policy for the document being served now, not for the one that was there
 * at start-up.
 *
 * This used to be computed once when the process began. That is wrong here for
 * the same reason the static root is resolved per request: `ROOT` is a fixed
 * path whose contents a release swaps underneath it, which is exactly why a
 * frontend change needs no gateway restart. A policy pinned at start-up does
 * not follow that swap.
 *
 * It reached production. A release changed the document's inline script and
 * left `gateway.mjs` byte identical, so the cutover correctly left the gateway
 * running, and the running gateway went on allowing the previous build's hash
 * while refusing the script it was itself serving. Every page loaded with the
 * theme bootstrap blocked, and the only sign was a console error.
 *
 * Read from the file on each document rather than cached against its size and
 * modification time. That cheaper key is wrong in a way that is hard to see
 * afterwards: two builds of the same length restored to the same instant, which
 * is what a tar extraction preserving mtimes can produce, share it, and the
 * failure it causes is a blocked script and nothing else. The document is 3.4
 * kilobytes and this is the same file the response is about to serve, so the
 * saving was never worth the class of bug it kept open.
 */
export function contentSecurityPolicy(documentFile = join(ROOT, 'index.html')) {
  const hashes = inlineScriptHashes(documentFile);
  return CONTENT_SECURITY_POLICY_PARTS.map((part) =>
    part.startsWith('script-src') && hashes.length
      ? `${part} ${hashes.join(' ')}`
      : part,
  ).join('; ');
}

function withSecurityHeaders(headers, isDocument, documentFile = join(ROOT, 'index.html')) {
  const merged = { ...headers, ...SECURITY_HEADERS };
  if (isDocument) merged['content-security-policy'] = contentSecurityPolicy(documentFile);
  return merged;
}

/** Shipped localized sub-paths served alongside the English root bundle. */
const LOCALE_PREFIXES = ['es', 'pt', 'zh'];
const LOCALE_BARE_PATH = new RegExp(`^/(${LOCALE_PREFIXES.join('|')})$`);
const LOCALE_SEGMENT_PATH = new RegExp(`^/(${LOCALE_PREFIXES.join('|')})(?:/|$)`);

/** Languages people link to that this build does not carry. None is the name of a page. */
const OTHER_LANGUAGE_PATH =
  /^\/(?:ar|bqi|ca|cs|da|de|en|en-US|fa|fi|fr|he|hi|hr|hu|it|ja|ka|ko|lt|mk|nb|ne|nl|pl|ro|ru|sl|sr|sv|th|tr|uk|vi)(?:\/+(.*))?$/;

/** A link in a language we do not carry opens the same page in English. */
export function localeRedirectFor(pathname) {
  const match = pathname.match(LOCALE_BARE_PATH);
  if (match) return `/${match[1]}/`;
  // Exactly one leading slash: two would name another site.
  const other = pathname.match(OTHER_LANGUAGE_PATH);
  return other ? `/${(other[1] ?? '').replace(/^[/\\]+/, '')}` : null;
}

export function spaFallbackFor(pathname, root = ROOT) {
  const match = pathname.match(LOCALE_SEGMENT_PATH);
  if (match) {
    const localized = join(root, match[1], 'index.html');
    if (existsSync(localized)) return localized;
  }
  return join(root, 'index.html');
}

/** Requests for a mining pool logo the build does not carry. */
const MINING_POOL_LOGO = /^\/(?:(?:es|pt|zh)\/)?resources\/mining-pools\/[A-Za-z0-9._-]+\.svg$/;

/** Build output is content hashed, so it can be cached hard. Entry points cannot. */
const HASHED_ASSET = /\.[0-9a-f]{16,}\.(?:js|css|woff2?|ttf|png|jpe?g|svg|webp|avif|wasm)$/i;

/** Logos and pictures the build carries under a plain name. A day old is fine; asking every time is not. */
const LOGO_ASSET = /[\\/]resources[\\/].*\.(?:png|jpe?g|svg|webp|avif|gif|ico)$/i;

/**
 * Chain-domain routes the overlay owns. The overlay registers them under the
 * same `/api/v1/` prefix the backend uses, so the gateway has to name them
 * explicitly: anything not listed here still belongs to the Bitcoin backend.
 */
/**
 * The read-only content-addressed media object path.
 *
 * Only this exact shape is routed: the prefix plus one sha256 digest, nothing
 * else. A digest is the whole request, so there is no path to traverse and no
 * parameter to point somewhere else. Media ingestion and administrative routes
 * under the same family are deliberately not matched here, and neither is any
 * other path: this is not a general URL proxy.
 */
const MEDIA_OBJECT_PATH = /^\/universe-media\/v1\/objects\/[0-9a-f]{64}$/;

/**
 * Where content-addressed media objects are read from.
 *
 * Unset means the deployment serves no curated media, and the route answers
 * 404 rather than falling through to the single page application, which would
 * hand an <img> tag an HTML document.
 */
const MEDIA = process.env.UNIVERSE_GATEWAY_MEDIA
  ? new URL(process.env.UNIVERSE_GATEWAY_MEDIA)
  : null;

/**
 * The Universe hub: read-only collection, token and artwork reads from the
 * Universe production gateway, served under this origin so the page keeps its
 * `img-src 'self'` and `connect-src 'self'` policy and never learns another
 * origin. Every path is matched against an allowlist; anything else under
 * `/hub` is refused. Only GET and HEAD pass, cookies and credentials are never
 * forwarded, and artwork is served with a sandboxing policy so an HTML or SVG
 * inscription opened directly cannot run script on this origin.
 */
const HUB = new URL(process.env.UNIVERSE_GATEWAY_HUB || 'https://api.bitcoinuniverse.io');
const HUB_SITE = new URL(process.env.UNIVERSE_GATEWAY_HUB_SITE || 'https://bitcoinuniverse.io');
const HUB_IDCLUB = new URL(process.env.UNIVERSE_GATEWAY_HUB_IDCLUB || 'https://cdn.idclub.io');
const HUB_DATA_PATHS = [
  /^\/collection-cache\/catalog\/ordinals$/,
  /^\/collection-cache\/collections\/[A-Za-z0-9_.-]{1,80}$/,
  /^\/collection-cache\/collections\/[A-Za-z0-9_.-]{1,80}\/market-items$/,
  /^\/runes\/market$/,
  /^\/runes\/index$/,
  /^\/alkanes\/trade$/,
  /^\/op20\/indexer$/,
  /^\/satflow\/collection-stats\/floors$/,
  /^\/market\/prices$/,
];
const HUB_MEDIA_PATHS = [
  /^\/collection-media\/assets\/[0-9a-f]{64}\/[a-z][a-z0-9-]{0,19}$/,
  /^\/universe-media\/v1\/objects\/[0-9a-f]{64}$/,
  /^\/ordinals\/content\/[0-9a-f]{64}i[0-9]{1,6}$/,
];
const HUB_SITE_MEDIA = /^\/hub-site(\/img\/op20\/[A-Za-z0-9_.%-]{1,80}\.(?:png|jpe?g|webp|gif|svg))$/;
const HUB_IDCLUB_MEDIA = /^\/hub-ext\/idclub(\/alkanes\/[0-9][0-9_-]{0,23}\.(?:png|jpe?g|webp|gif|svg))$/;
const HUB_QUERY_LIMIT = 600;

/** The hub route for a path, `undefined` when the path is not a hub path at all. */
export function hubRouteFor(pathname, originalUrl) {
  const query = (() => {
    const index = originalUrl.indexOf('?');
    return index < 0 ? '' : originalUrl.slice(index);
  })();
  if (pathname === '/hub' || pathname.startsWith('/hub/')) {
    const rest = pathname.slice('/hub'.length);
    if (HUB_MEDIA_PATHS.some((pattern) => pattern.test(rest))) {
      // Media is content addressed; a query string is not forwarded except the
      // revision tag collection covers carry, which only selects a cached copy.
      const revision = /[?&]rev=([0-9a-f]{64})(?:&|$)/.exec(query);
      return { upstream: HUB, path: rest + (revision ? `?rev=${revision[1]}` : ''), hub: 'media' };
    }
    if (HUB_DATA_PATHS.some((pattern) => pattern.test(rest))) {
      if (query.length > HUB_QUERY_LIMIT) return { upstream: null, status: 414 };
      return { upstream: HUB, path: rest + query, hub: 'data' };
    }
    return { upstream: null, status: 404 };
  }
  const site = HUB_SITE_MEDIA.exec(pathname);
  if (site) return { upstream: HUB_SITE, path: site[1], hub: 'media' };
  const idclub = HUB_IDCLUB_MEDIA.exec(pathname);
  if (idclub) return { upstream: HUB_IDCLUB, path: idclub[1], hub: 'media' };
  if (pathname.startsWith('/hub-site/') || pathname.startsWith('/hub-ext/')) {
    return { upstream: null, status: 404 };
  }
  return undefined;
}

/*
 * Hub data cache. The marketplace reads behind /hub can take 15 to 30 seconds
 * when their own caches are cold, and the home page waits on several of them.
 * Each answer is kept for a minute and then served stale for up to six hours
 * while one background read refreshes it, so only the first reader after a
 * quiet spell pays the upstream delay. Only complete 200 answers are kept;
 * concurrent misses share one upstream read.
 */
const HUB_FRESH_MS = 60_000;
const HUB_STALE_MS = 6 * 60 * 60_000;
const HUB_CACHE_MAX = 1000;
const HUB_BODY_MAX = 4 * 1024 * 1024;
const hubCache = new Map();
// Counts cache updates, so the saved copy is only rewritten when something changed.
let hubChanges = 0;
const hubInflight = new Map();
// Reads visitors asked for recently, kept fresh in the background so the
// next visitor never waits on a cold upstream. The home page's own reads are
// seeded at start so the very first visitor is covered too.
const HUB_WARM_EVERY_MS = 45_000;
const HUB_WARM_WINDOW_MS = 6 * 60 * 60_000;
const HUB_WARM_MAX = 120;
const hubWanted = new Map();
export const HUB_HOME_PATHS = [
  '/collection-cache/catalog/ordinals',
  '/runes/market?duration=7d',
  '/alkanes/trade?page=1&limit=60&query=&order=trades&direction=desc&duration=all',
  '/op20/indexer?tick=&status=all&limit=60&offset=1&orderBy=0&orderDir=DESC',
  '/market/prices',
];

/*
 * A hub that stops answering must not be read on. A read given up here can go
 * on there and hold what others wait for. After two failures in a row nothing
 * is read ahead or refreshed for a minute, then for longer each time, up to a
 * quarter of an hour. One good answer ends the pause. A visitor without a
 * usable copy is still read for at once. Each kind of read has its own pause:
 * the lists can hang while pictures of the same hub answer well.
 */
const HUB_PAUSE_AFTER = 2;
const HUB_PAUSE_FIRST_MS = 60_000;
const HUB_PAUSE_MAX_MS = 15 * 60_000;
const hubHealth = new Map();
const hubKind = (route) => new URL(route.upstream).host + route.path.split(/[/?]/, 3).join('/');

/** Whether reads of this kind that nobody is waiting for should be left out for now. */
export function hubPaused(route, now = Date.now) {
  return now() < (hubHealth.get(hubKind(route))?.until ?? 0);
}

function hubAnswered(route, status, now = Date.now) {
  const kind = hubKind(route);
  if (status && status < 500 && status !== 429) {
    hubHealth.delete(kind);
    return;
  }
  // Several reads that fail together are one failure, not several.
  if (hubPaused(route, now)) return;
  const failures = (hubHealth.get(kind)?.failures ?? 0) + 1;
  const steps = failures - HUB_PAUSE_AFTER;
  hubHealth.set(kind, { failures, until: steps < 0 ? 0 : now() + Math.min(HUB_PAUSE_MAX_MS, HUB_PAUSE_FIRST_MS * 2 ** steps) });
}

async function fetchHubData(route, now) {
  const url = new URL(route.path, route.upstream);
  let upstream;
  let body;
  try {
    upstream = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'universe-explorer-gateway' },
      redirect: 'manual',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    body = Buffer.from(await upstream.arrayBuffer());
  } catch (error) {
    hubAnswered(route, 0, now);
    throw error;
  }
  hubAnswered(route, upstream.status, now);
  return {
    status: upstream.status,
    type: upstream.headers.get('content-type') || 'application/json; charset=utf-8',
    body,
    at: now(),
  };
}

// A failed cold build also arrives with HTTP 200. Never promote it to a catalog.
function validCatalog(body) {
  if (body.length > HUB_BODY_MAX) return false;
  try {
    const d = JSON.parse(body.toString('utf8'))?.data;
    return d?.complete === true && typeof d.revision === 'string' && !!d.revision.trim()
      && Array.isArray(d.collections) && d.collections.length > 0
      && d.collectionCount === d.collections.length
      && d.collections.every(c => typeof c?.collectionId === 'string' && !!c.collectionId.trim())
      && d.readyCollectionCount > 0
      && d.readyCollectionCount === d.collections.filter(c => c.state === 'ready').length;
  } catch { return false; }
}

function catalogKey(path) {
  return path.split('?', 1)[0] === HUB_CATALOG_PATH;
}

function refreshHubData(route, now = Date.now) {
  const key = route.path;
  let pending = hubInflight.get(key);
  if (!pending) {
    pending = fetchHubData(route, now)
      .then((entry) => {
        if (catalogKey(key) && entry.status === 200 && !validCatalog(entry.body)) {
          throw new Error('Incomplete Ordinals catalog');
        }
        if (entry.status === 200 && entry.body.length <= HUB_BODY_MAX && (!route.keep || route.keep(entry))) {
          hubCache.delete(key);
          hubCache.set(key, entry);
          hubChanges++;
          while (hubCache.size > HUB_CACHE_MAX) {
            const keys = hubCache.keys();
            const first = keys.next().value;
            hubCache.delete(first === HUB_CATALOG_PATH ? keys.next().value : first);
          }
        }
        return entry;
      })
      .finally(() => hubInflight.delete(key));
    hubInflight.set(key, pending);
  }
  return pending;
}

/** Remembers a read so the warm loop keeps it fresh for a while. */
function wantHubData(route, now) {
  // The backend's own cached reads build snapshots, and a single record is
  // read when someone asks for it; neither is kept warm.
  if (route.upstream === BACKEND || route.warm === false) return;
  hubWanted.delete(route.path);
  hubWanted.set(route.path, { route, askedAt: now() });
  while (hubWanted.size > HUB_WARM_MAX) {
    const keys = hubWanted.keys();
    const first = keys.next().value;
    hubWanted.delete(first === HUB_CATALOG_PATH ? keys.next().value : first);
  }
}

/*
 * Every collection's own page reads, kept warm from the catalog, so the first
 * visitor to a quiet collection sees its cover, items and floor at once
 * instead of waiting up to 30 seconds on a cold upstream. They refresh a few
 * at a time after the visitors' reads, so the upstream sees a gentle trickle.
 */
const HUB_COLLECTION_FRESH_MS = 20 * 60_000;
const HUB_COLLECTION_STALE_MS = 24 * 60 * 60_000;
const HUB_COLLECTION_PER_PASS = 12;
/*
 * Reads that carry prices. The hub takes each of them for a visitor: it asks
 * the outside marketplaces for that collection and goes on asking for half an
 * hour. Reading every collection ahead every 20 minutes kept it asking all day
 * for pages nobody had open. These reads are now made ahead twice a day and
 * followed for half an hour after a visit, and the older copy is good for the
 * pictures only: a visitor then waits a moment for current prices, and sees
 * none rather than old ones when they do not come in time.
 */
const HUB_PRICED_PATH = /^\/(?:collection-cache\/collections\/[^/?]+\/market-items|satflow\/collection-stats\/floors\?type=ordinals&slugs=[A-Za-z0-9_.-]+$)/;
const HUB_PRICED_FRESH_MS = 12 * 60 * 60_000;
const HUB_PRICED_WINDOW_MS = 30 * 60_000;
const HUB_PRICE_MAX_AGE_MS = 30 * 60_000;
const HUB_PRICE_WAIT_MS = 6_000;
const HUB_CATALOG_PATH = '/collection-cache/catalog/ordinals';
const hubPinned = new Map();
let hubPinnedFrom = null;

/** The hub reads a collection page makes, exactly as the explorer asks for them. */
export function collectionPagePaths(slug) {
  const s = encodeURIComponent(slug);
  return [
    `/collection-cache/collections/${s}`,
    `/collection-cache/collections/${s}/market-items?limit=48&listingStatus=all&sort=price&sortDirection=asc`,
    `/satflow/collection-stats/floors?type=ordinals&slugs=${s}`,
  ];
}

/** Pins every catalog collection's page reads; re-reads the catalog only when it changed. */
function pinCollectionPages() {
  const hit = hubCache.get(HUB_CATALOG_PATH);
  if (!hit || hit.status !== 200 || hit.body === hubPinnedFrom) return;
  hubPinnedFrom = hit.body;
  let rows;
  try {
    rows = JSON.parse(hit.body.toString('utf8'))?.data?.collections;
  } catch {
    return;
  }
  if (!Array.isArray(rows)) return;
  hubPinned.clear();
  for (const row of rows) {
    if (typeof row?.slug !== 'string' || !/^[A-Za-z0-9_.-]{1,80}$/.test(row.slug)) continue;
    for (const path of collectionPagePaths(row.slug)) {
      const freshMs = HUB_PRICED_PATH.test(path) ? HUB_PRICED_FRESH_MS : HUB_COLLECTION_FRESH_MS;
      hubPinned.set(path, { upstream: HUB, path, hub: 'data', freshMs, staleMs: HUB_COLLECTION_STALE_MS });
    }
  }
}

/** Test seam: how many collection page reads are pinned. */
export function pinnedHubCount() {
  pinCollectionPages();
  return hubPinned.size;
}

/** The same answer without its prices: the pictures and names of a market, no floor. */
function withoutPrices(entry) {
  try {
    const answer = JSON.parse(entry.body.toString('utf8'));
    if (Array.isArray(answer.items)) {
      answer.items = answer.items.map((item) => ({ ...item, price: null, unitPrice: null, totalPrice: null, listingData: undefined }));
    } else if (Array.isArray(answer.data)) {
      answer.data = [];
    } else {
      return null;
    }
    return { ...entry, body: Buffer.from(JSON.stringify(answer)) };
  } catch {
    return null;
  }
}

/** A complete answer that arrives within the wait, else null. */
async function hubAnswerWithin(pending, waitMs) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, waitMs, null); });
  const entry = await Promise.race([pending.catch(() => null), late]);
  clearTimeout(timer);
  return entry?.status === 200 ? entry : null;
}

/**
 * One warm pass: refreshes, one at a time, every wanted read that is missing
 * or past its fresh window, and forgets reads nobody asked for in six hours
 * (half an hour for prices).
 * Then refreshes up to a dozen of the pinned collection page reads.
 */
export async function warmHubData(now = Date.now) {
  for (const [key, want] of [...hubWanted]) {
    if (key !== HUB_CATALOG_PATH && now() - want.askedAt > (HUB_PRICED_PATH.test(key) ? HUB_PRICED_WINDOW_MS : HUB_WARM_WINDOW_MS)) {
      hubWanted.delete(key);
      continue;
    }
    const hit = hubCache.get(key);
    if (hit && now() - hit.at < (want.route.freshMs ?? HUB_FRESH_MS)) continue;
    if (hubPaused(want.route, now)) continue;
    try {
      await refreshHubData(want.route, now);
    } catch {
      // The next pass tries again; visitors still get the stale copy.
    }
  }
  pinCollectionPages();
  let budget = HUB_COLLECTION_PER_PASS;
  for (const [key, route] of hubPinned) {
    if (budget <= 0) break;
    const hit = hubCache.get(key);
    if (hit && now() - hit.at < route.freshMs) continue;
    if (hubPaused(route, now)) continue;
    budget--;
    try {
      await refreshHubData(route, now);
    } catch {
      // Tried again on a later pass.
    }
  }
}

const HUB_SAVE_MAX_BYTES = 40 * 1024 * 1024;

/**
 * Saves the warm hub reads, so a restart (every deploy) serves the last copy
 * at once instead of making the first visitors wait on cold upstreams.
 */
export function saveHubCache(file) {
  if (!file) return 0;
  const rows = [];
  let bytes = 0;
  const seen = new Set();
  const wants = [...hubWanted].map(([path, want]) => [path, want.route, want.askedAt]);
  const pins = [...hubPinned].map(([path, route]) => [path, route, undefined]);
  // Persist the catalog first, even when collection details exhaust the byte budget.
  wants.sort(([a], [b]) => Number(b === HUB_CATALOG_PATH) - Number(a === HUB_CATALOG_PATH));
  for (const [path, route, askedAt] of [...wants, ...pins]) {
    if (seen.has(path)) continue;
    seen.add(path);
    const hit = hubCache.get(path);
    if (!hit || hit.status !== 200 || String(route.upstream) !== HUB.href) continue;
    bytes += hit.body.length;
    if (bytes > HUB_SAVE_MAX_BYTES) break;
    const row = { path, type: hit.type, at: hit.at, freshMs: route.freshMs, staleMs: route.staleMs, body: hit.body.toString('base64') };
    if (askedAt !== undefined) row.askedAt = askedAt;
    else row.pinned = true;
    rows.push(row);
  }
  try {
    writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, upstream: HUB.href, rows }));
    renameSync(`${file}.tmp`, file);
  } catch {
    // Only a head start; the live cache is unaffected.
  }
  return rows.length;
}

/** Loads saved hub reads that are still inside their stale window; reads from another upstream are ignored. */
export function loadHubCache(file, now = Date.now) {
  if (!file) return 0;
  let saved;
  try {
    saved = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return 0;
  }
  if (!saved || saved.v !== 1 || saved.upstream !== HUB.href || !Array.isArray(saved.rows)) return 0;
  let loaded = 0;
  for (const row of saved.rows) {
    if (typeof row?.path !== 'string' || !row.path.startsWith('/') || typeof row.body !== 'string' || !Number.isFinite(row.at)) continue;
    const route = { upstream: HUB, path: row.path, hub: 'data', ...(Number.isFinite(row.freshMs) ? { freshMs: row.freshMs } : {}), ...(Number.isFinite(row.staleMs) ? { staleMs: row.staleMs } : {}) };
    if (row.path !== HUB_CATALOG_PATH && now() - row.at >= (route.staleMs ?? HUB_STALE_MS)) continue;
    if (catalogKey(row.path) && !validCatalog(Buffer.from(row.body, 'base64'))) continue;
    if (!hubCache.has(row.path)) {
      hubCache.set(row.path, { status: 200, type: String(row.type || 'application/json; charset=utf-8'), body: Buffer.from(row.body, 'base64'), at: row.at });
    }
    // A pinned read comes back from the catalog; it is not a visitor's want.
    if (row.pinned !== true) hubWanted.set(row.path, { route, askedAt: Number.isFinite(row.askedAt) ? row.askedAt : now() });
    loaded++;
  }
  return loaded;
}

const HUB_SAVE_EVERY_MS = 5 * 60_000;

/**
 * Only the installed gateway, the one with a state folder, reads ahead. Every
 * test gateway once asked the live hub for all covers at its start, about a
 * hundred at a time. UNIVERSE_GATEWAY_WARM_HUB=1 or 0 decides it by hand.
 */
export function hubWarmWanted(env = process.env) {
  return warmWanted('HUB', env);
}

/** One rule for every read-ahead (HUB, ART, SHOWCASE): '0' stops it, '1' asks for it, else only an installed gateway. */
export function warmWanted(kind, env = process.env) {
  const own = env[`UNIVERSE_GATEWAY_WARM_${kind}`];
  if (env.UNIVERSE_GATEWAY_WARM_TIP === '0' || own === '0') return false;
  return own === '1' || Boolean(env.STATE_DIRECTORY);
}

/** Seeds the home page's reads and keeps every wanted read warm; with a file, survives restarts. */
export function startHubWarm(now = Date.now, file = null) {
  loadHubCache(file, now);
  for (const path of HUB_HOME_PATHS) {
    if (!hubWanted.has(path)) wantHubData({ upstream: HUB, path, hub: 'data' }, now);
  }
  let running = false;
  let savedAt = -1;
  let savedWhen = -Infinity;
  const pass = () => {
    if (running) return;
    running = true;
    warmHubData(now).then(() => warmHubMedia()).catch(() => {}).finally(() => {
      running = false;
      // At most every five minutes: the saved copy is only a head start, and
      // rewriting tens of megabytes every pass would load the disk for nothing.
      if (hubChanges !== savedAt && now() - savedWhen >= HUB_SAVE_EVERY_MS) {
        savedAt = hubChanges;
        savedWhen = now();
        saveHubCache(file);
      }
    });
  };
  pass();
  return setInterval(pass, HUB_WARM_EVERY_MS).unref();
}

/** Answers a hub data read from the cache, refreshing it in the background. */
export async function serveHubData(request, response, route, now = Date.now, priceWaitMs = HUB_PRICE_WAIT_MS) {
  wantHubData(route, now);
  const hit = hubCache.get(route.path);
  const age = hit ? now() - hit.at : Infinity;
  let entry = null;
  let state = 'miss';
  const priced = HUB_PRICED_PATH.test(route.path);
  if (hit && (route.path === HUB_CATALOG_PATH || age < (priced ? HUB_PRICE_MAX_AGE_MS : route.staleMs ?? HUB_STALE_MS))) {
    entry = hit;
    state = age < (route.freshMs ?? HUB_FRESH_MS) ? 'fresh' : 'stale';
    if (state === 'stale' && !hubPaused(route, now)) refreshHubData(route, now).catch(() => {});
  } else if (priced && age < HUB_COLLECTION_STALE_MS) {
    entry = hubPaused(route, now) ? null : await hubAnswerWithin(refreshHubData(route, now), priceWaitMs);
    if (!entry) {
      entry = withoutPrices(hit);
      state = 'unpriced';
    }
  } else {
    try {
      entry = await refreshHubData(route, now);
    } catch {
      entry = null;
    }
  }
  if (response.headersSent || response.writableEnded || response.destroyed) return;
  if (!entry || (entry.status >= 300 && entry.status < 400)) {
    response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ error: entry ? 'upstream-redirect-refused' : 'upstream-unavailable' }));
    return;
  }
  const headers = hubResponseHeaders(
    { 'content-type': entry.type, 'content-length': String(entry.body.length) },
    'data',
    entry.status,
  );
  if (route.cacheControl && entry.status === 200 && (!route.keep || route.keep(entry))) headers['cache-control'] = route.cacheControl;
  // An answer without its prices is not worth keeping: the next read has them.
  if (state === 'unpriced') headers['cache-control'] = 'no-store';
  headers['x-hub-cache'] = state;
  response.writeHead(entry.status, headers);
  response.end(request.method === 'HEAD' ? undefined : entry.body);
}

/*
 * The Data Studio catalog. The backend builds it from a fresh node snapshot
 * of 10,000 mempool transactions when its last one is over 30 seconds old,
 * which took seven seconds while the page showed nothing but a spinner. The
 * answer is kept here for 20 seconds and served stale for three minutes while
 * one background read refreshes it. The backend keeps the last eight
 * snapshots and makes at most one every 30 seconds, so every export link in a
 * catalog served from here still resolves.
 */
const DATA_CATALOG_PATH = '/api/v1/data/catalog';

/** The cached route for a backend read, or null when the request is not one. */
export function backendCachedRouteFor(pathname, search, method) {
  if ((method !== 'GET' && method !== 'HEAD') || search || pathname !== DATA_CATALOG_PATH) return null;
  return {
    upstream: BACKEND,
    path: DATA_CATALOG_PATH,
    hub: 'data',
    freshMs: 20_000,
    staleMs: 180_000,
    cacheControl: 'public, max-age=15',
  };
}

/*
 * Who mined the last day, three days, week or month on Dogecoin and Zcash.
 * The overlay counts every block in the window on each request: a week of
 * Dogecoin took nine seconds. The answer moves slowly, so it is kept here for
 * ten minutes and then served stale while one background read replaces it.
 */
const CHAIN_POOLS_PATH = /^\/api\/v1\/(?:dogecoin|zcash)\/mining\/pools$/;
const CHAIN_POOLS_WINDOWS = ['24h', '3d', '1w', '1m'];

/** The cached route for a pool ranking, or null when the request is not one. */
export function chainPoolsRouteFor(pathname, search, method, upstream) {
  if ((method !== 'GET' && method !== 'HEAD') || !CHAIN_POOLS_PATH.test(pathname)) return null;
  const query = new URLSearchParams(search);
  const window = query.get('window') ?? '1w';
  if ((query.get('network') ?? 'mainnet') !== 'mainnet' || !CHAIN_POOLS_WINDOWS.includes(window)) return null;
  return {
    upstream,
    path: `${pathname}?network=mainnet&window=${window}`,
    hub: 'data',
    freshMs: 10 * 60_000,
    staleMs: 24 * 60 * 60_000,
    cacheControl: 'public, max-age=60',
  };
}

/*
 * One inscription or one rune. The index reads these from a slow disk while
 * it catches up, so an answer can take ten seconds and outlive the visitor.
 * The shared read finishes and is kept: the next visitor sees it at once, and
 * a copy older than a minute is replaced in the background.
 */
const ORD_RECORD_PATH = /^\/api\/v1\/universe\/(?:inscriptions\/[0-9a-f]{64}i\d{1,7}|runes\/[A-Z\u2022.%0-9]{1,120})$/;

/** The cached route for one inscription or rune, or null when the request is not one. */
export function ordRecordRouteFor(pathname, search, method, upstream) {
  if ((method !== 'GET' && method !== 'HEAD') || !ORD_RECORD_PATH.test(pathname)) return null;
  if (search && search !== '?chain=bitcoin&network=mainnet') return null;
  return {
    upstream,
    path: `${pathname}?chain=bitcoin&network=mainnet`,
    hub: 'data',
    warm: false,
    // "Not found yet" and "busy" are answers for one visitor, not for six hours.
    keep: (entry) => entry.body.includes('"status":"ok"'),
    freshMs: 60_000,
    staleMs: 6 * 60 * 60_000,
    cacheControl: 'public, max-age=30',
  };
}

/** Test seam: forget every cached hub answer. */
export function clearHubDataCache() {
  hubCache.clear();
  hubInflight.clear();
  hubWanted.clear();
  hubPinned.clear();
  hubPinnedFrom = null;
  hubHealth.clear();
}

/**
 * The transactions of a block, named by its hash, never change: a reorg makes
 * the block stale but leaves its contents as they were. The index answers
 * these pages slowly while the indexers are busy, so a confirmed page is kept
 * after the first read, concurrent reads share one upstream request, and the
 * newest block is read ahead so the first visitor does not wait either.
 */
const BLOCK_TXS_PATH = /^\/api\/block\/([0-9a-f]{64})\/(?:txs(?:\/(\d{1,6}))?|txids)$/;
const IMMUTABLE_CACHE_MAX = 600;
const IMMUTABLE_BYTES_MAX = 64 * 1024 * 1024;
const IMMUTABLE_BODY_MAX = 4 * 1024 * 1024;
const immutableCache = new Map();
const immutableInflight = new Map();
let immutableBytes = 0;

/** The cache key for a block transactions page, or null for any other path. */
export function immutableApiKeyFor(pathname, search = '') {
  if (search) return null;
  const match = BLOCK_TXS_PATH.exec(pathname);
  if (!match) return null;
  // Pages start every 10 transactions from the backend and every 25 from Esplora.
  if (match[2] !== undefined && Number(match[2]) % 5 !== 0) return null;
  return pathname;
}

function rememberImmutable(key, entry) {
  const previous = immutableCache.get(key);
  if (previous) {
    immutableBytes -= previous.body.length;
    immutableCache.delete(key);
  }
  immutableCache.set(key, entry);
  immutableBytes += entry.body.length;
  while (immutableCache.size > IMMUTABLE_CACHE_MAX || immutableBytes > IMMUTABLE_BYTES_MAX) {
    const [oldestKey, oldest] = immutableCache.entries().next().value;
    immutableCache.delete(oldestKey);
    immutableBytes -= oldest.body.length;
  }
}

function readImmutable(key, route) {
  let pending = immutableInflight.get(key);
  if (!pending) {
    pending = fetchHubData(route, Date.now)
      .then((entry) => {
        if (entry.status === 200 && entry.body.length <= IMMUTABLE_BODY_MAX) rememberImmutable(key, entry);
        return entry;
      })
      .finally(() => immutableInflight.delete(key));
    immutableInflight.set(key, pending);
  }
  return pending;
}

/** Answers a block transactions page from memory, reading it once on a miss. */
export async function serveImmutableApi(request, response, key, route) {
  let entry = immutableCache.get(key) || null;
  const state = entry ? 'hit' : 'miss';
  if (entry) {
    immutableCache.delete(key);
    immutableCache.set(key, entry);
  } else {
    try {
      entry = await readImmutable(key, route);
    } catch {
      entry = null;
    }
  }
  if (response.headersSent || response.writableEnded || response.destroyed) return;
  if (!entry || (entry.status >= 300 && entry.status < 400)) {
    response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    response.end(JSON.stringify({ error: 'upstream-unavailable' }));
    return;
  }
  const ok = entry.status === 200;
  response.writeHead(entry.status, {
    'content-type': entry.type,
    'content-length': String(entry.body.length),
    'cache-control': ok ? 'public, max-age=86400' : 'no-store',
    'access-control-allow-origin': '*',
    'x-content-type-options': 'nosniff',
    'x-api-cache': state,
  });
  response.end(request.method === 'HEAD' ? undefined : entry.body);
}

/** Test seam: forget every cached block page. */
export function clearImmutableApiCache() {
  immutableCache.clear();
  immutableInflight.clear();
  immutableBytes = 0;
}

/** Reads the first transactions page of each new tip so it is ready before anyone asks. */
/** On-chain art read from our own node (see art-service.mjs). */
const STATE_DIR = process.env.STATE_DIRECTORY ? process.env.STATE_DIRECTORY.split(':')[0] : null;
const shrinker = createShrinker(process.env.UNIVERSE_GATEWAY_SHARP || null, { log: (line) => console.error(line) });
/** Every artwork this gateway has read, on disk, in the sizes pages ask for (see media-cache.mjs). */
export const mediaCache = createMediaCache({ dir: STATE_DIR ? join(STATE_DIR, 'media') : null, shrinker });

/** Block pictures this gateway has read, kept so the next visitor does not wait for the whole block (see block-summaries.mjs). */
const blockSummaries = createBlockSummaries({
  read: backendReader(BACKEND, UPSTREAM_TIMEOUT_MS, (attempt, waited) => restartRetryDelay(attempt, waited)),
  dir: STATE_DIR ? join(STATE_DIR, 'block-summaries') : null,
});

// systemd's StateDirectory gives the gateway a writable folder; without one
// the art list simply starts cold. The hidden list lets an operator pull art
// from every wall (one inscription id or content sha256 per line).
export const art = createArtService({
  backend: BACKEND,
  hiddenFile: process.env.UNIVERSE_ART_HIDDEN_FILE || '/etc/universe-explorer/art-hidden.txt',
  snapshotFile: STATE_DIR ? join(STATE_DIR, 'art-recent.json') : null,
  media: mediaCache,
});

/** One artwork from the hub. Three tries: a cold hub answers a burst with 503 for a moment. */
async function readHubMedia(route, background = false) {
  let last = null;
  // A picture nobody waits for is asked for once; the next pass can try again.
  for (const wait of background ? [0] : [0, 700, 2000]) {
    if (background && hubPaused(route)) throw Object.assign(new Error('hub paused'), { status: 503 });
    if (wait) await new Promise((done) => setTimeout(done, wait));
    try {
      const upstream = await fetch(new URL(route.path, route.upstream), {
        headers: { accept: '*/*', 'user-agent': 'universe-explorer-gateway' },
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (upstream.status === 200) {
        const body = Buffer.from(await upstream.arrayBuffer());
        hubAnswered(route, 200);
        return { type: upstream.headers.get('content-type') || 'application/octet-stream', body };
      }
      await upstream.body?.cancel();
      last = Object.assign(new Error(`upstream ${upstream.status}`), { status: upstream.status === 410 ? 404 : upstream.status });
      if (last.status === 404) break;
    } catch (error) {
      last = error;
    }
  }
  hubAnswered(route, last?.status ?? 0);
  throw last;
}

const HUB_INSCRIPTION = /^\/ordinals\/content\/(([0-9a-f]{64})i(\d{1,5}))$/;

/** Hub artwork through the cache. Inscriptions come from our own node first, with the hub as backup. */
export function hubMedia(route, { width = null, background = false } = {}) {
  const inscription = HUB_INSCRIPTION.exec(route.path);
  if (!inscription) {
    return mediaCache.get(`hub:${route.upstream.host}${route.path}`, () => readHubMedia(route, background), { width, background });
  }
  const [, id, txid, index] = inscription;
  return art.visibleContent(id, {
    width,
    background,
    load: () => firstOf([() => art.inscriptionContent(txid, Number(index)), () => readHubMedia(route, background)]),
  });
}

async function serveHubMedia(request, response, route) {
  try {
    const found = await hubMedia(route, { width: requestedWidth(request.url) });
    if (response.headersSent || response.destroyed) return;
    // Named by content or by revision, so a copy never goes out of date. Site logos may be replaced.
    const permanent = route.upstream === HUB;
    response.writeHead(200, {
      ...hubResponseHeaders({ 'content-type': found.type, 'content-length': String(found.body.length) }, 'media', 200),
      ...(permanent ? { 'cache-control': 'public, max-age=31536000, immutable' } : {}),
      'cross-origin-resource-policy': 'same-origin',
    });
    response.end(request.method === 'HEAD' ? undefined : found.body);
  } catch (error) {
    if (response.headersSent || response.destroyed) return;
    const status = error?.status === 404 || error?.status === 451 ? error.status : 502;
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': status === 404 ? 'public, max-age=600' : 'no-store',
    });
    response.end(JSON.stringify({ error: status === 404 ? 'not-found' : status === 451 ? 'hidden' : 'upstream-unavailable' }));
  }
}

const MEDIA_IN_DATA = /(\/collection-media\/assets\/[0-9a-f]{64}\/[a-z][a-z0-9-]{0,19}(?:\?rev=[0-9a-f]{64})?)|"(?:inscriptionId|inscription_id)":"([0-9a-f]{64}i\d{1,5})"|"etchingTxid":"([0-9a-f]{64})"/g;
const MEDIA_WARM_PER_ANSWER = 64;
const mediaWarmed = new Map();

/** The artwork a hub answer refers to, so it can be read before a visitor scrolls to it. */
export function mediaPathsIn(text, limit = MEDIA_WARM_PER_ANSWER) {
  const paths = new Set();
  for (const [, asset, inscription, etching] of text.matchAll(MEDIA_IN_DATA)) {
    if (etching && /^0+$/.test(etching)) continue;
    paths.add(asset || (etching ? `/api/v1/art/etching/${etching}` : `/ordinals/content/${inscription}`));
    if (paths.size >= limit) break;
  }
  return [...paths];
}

/** Reads artwork for every hub answer that changed since the last pass, a few files at a time. */
export async function warmHubMedia(perPass = 160) {
  const wanted = [];
  for (const [key, hit] of hubCache) {
    if (mediaWarmed.get(key) === hit.body || wanted.length >= perPass) continue;
    mediaWarmed.set(key, hit.body);
    // The catalog names every collection's cover; a page of items shows the first few dozen.
    wanted.push(...mediaPathsIn(hit.body.toString('utf8'), key === HUB_CATALOG_PATH ? 400 : MEDIA_WARM_PER_ANSWER));
  }
  for (const key of mediaWarmed.keys()) if (!hubCache.has(key)) mediaWarmed.delete(key);
  await Promise.allSettled(wanted.map((path) => {
    const own = artRouteFor(path);
    return own
      ? art.etchingImage(own.txid, 480, true)
      : hubMedia({ upstream: HUB, path }, { width: 480, background: true });
  }));
  return wanted.length;
}

/**
 * Zcash and Dogecoin showcases (see chain-showcase.mjs). Dogecoin art is read
 * from our own ElectrumX; without one configured, Doginals show no artwork
 * rather than a third party's copy.
 */
const ART_HIDDEN_FILE = process.env.UNIVERSE_ART_HIDDEN_FILE || '/etc/universe-explorer/art-hidden.txt';
let showcaseHidden = loadHidden(ART_HIDDEN_FILE);
setInterval(() => { showcaseHidden = loadHidden(ART_HIDDEN_FILE); }, 60_000).unref();
const DOGE_ELECTRUM = process.env.UNIVERSE_GATEWAY_DOGE_ELECTRUM || 'tcp://127.0.0.1:50021';
// The node's loopback RPC bridge, for reading whole blocks when a piece chain
// runs through an address too busy for ElectrumX to list. Its client login
// arrives as a systemd credential, so it is never in the environment or a log.
function dogeRpcAuth() {
  const dir = process.env.CREDENTIALS_DIRECTORY;
  if (!dir) return null;
  try {
    const value = readFileSync(join(dir.split(':')[0], 'doge-rpc.auth'), 'utf8').trim();
    return /^[^:\s]+:\S+$/.test(value) ? value : null;
  } catch {
    return null;
  }
}
const DOGE_RPC_AUTH = dogeRpcAuth();
export const showcase = createShowcaseService({
  zcashIndexer: process.env.UNIVERSE_GATEWAY_ZCASH_INDEXER || 'http://127.0.0.1:8790/zcash-metaprotocols/',
  electrum: DOGE_ELECTRUM === 'off' ? null : (() => {
    const target = new URL(DOGE_ELECTRUM);
    return createElectrum({ host: target.hostname, port: Number(target.port) });
  })(),
  dogeRpc: DOGE_RPC_AUTH
    ? createDogeRpc({ url: process.env.UNIVERSE_GATEWAY_DOGE_RPC || 'http://127.0.0.1:22566/', auth: DOGE_RPC_AUTH })
    : null,
  stateDir: STATE_DIR,
  isHidden: (id) => showcaseHidden.has(String(id).toLowerCase()),
  resize: (id, found, width) => mediaCache.get(`show:${id}`, async () => found, { width }),
});

function warmNewestBlock() {
  let lastTip = null;
  let lastSummary = null;
  const tick = async () => {
    try {
      const tip = await fetch(new URL('/api/v1/blocks/tip/hash', BACKEND), { signal: AbortSignal.timeout(10_000) });
      const hash = (await tip.text()).trim();
      if (tip.status !== 200 || !/^[0-9a-f]{64}$/.test(hash)) return;
      if (hash !== lastSummary) {
        // Read while the backend still holds it, with the times it first saw the transactions.
        blockSummaries.warm(hash).then(() => { lastSummary = hash; }, () => {});
      }
      if (hash === lastTip) return;
      lastTip = hash;
      const key = `/api/block/${hash}/txs/0`;
      if (!immutableCache.has(key)) {
        await readImmutable(key, { upstream: BACKEND, path: `/api/v1/block/${hash}/txs/0` }).catch(() => {});
      }
    } catch {
      // The next tick tries again.
    }
  };
  const timer = setInterval(tick, 20_000);
  timer.unref();
  tick();
}

/** Response headers for a hub read: no cookies, a cache life, and a sandbox for artwork. */
function hubResponseHeaders(headers, kind, statusCode) {
  const out = {};
  for (const name of ['content-type', 'content-length', 'content-encoding', 'etag', 'last-modified', 'vary']) {
    if (headers[name] !== undefined) out[name] = headers[name];
  }
  const ok = statusCode >= 200 && statusCode < 300;
  out['cache-control'] = !ok
    ? 'no-store'
    : kind === 'media'
      ? 'public, max-age=86400, stale-while-revalidate=604800'
      : 'public, max-age=60, stale-while-revalidate=300';
  if (kind === 'media') {
    out['content-security-policy'] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
  }
  out['x-content-type-options'] = 'nosniff';
  return out;
}

const OVERLAY_CHAIN_PREFIXES = [
  '/api/v1/chains',
  '/api/v1/bitcoin',
  '/api/v1/dogecoin',
  '/api/v1/zcash',
];

/**
 * Which upstream serves a path, and what path it should see.
 *
 * Three upstreams share one `/api` tree and each owns a disjoint part of it.
 *
 * The overlay owns the Universe and chain families. It registers them under
 * the same `/api/v1/` prefix the explorer backend uses, so they are named
 * explicitly and everything else under `/api/v1/` belongs to the backend.
 *
 * The rest of `/api/` is the Esplora-compatible surface. Where a first-party
 * index is configured it owns that surface outright, and the path reaches it
 * with `/api` stripped, because electrs serves its REST API at the root of its
 * own listener rather than under a prefix. That is the same rewrite upstream
 * performs in nginx (`rewrite ^/api/(.*) /$1 break`), and it is the routing the
 * explorer backend assumes when `MEMPOOL.BACKEND` is `esplora`: in that mode it
 * does not mount the address, transaction, block or mempool routes at all.
 *
 * With no index configured the surface stays with the backend, rewritten onto
 * its own `/api/v1/` prefix. In electrum mode this includes address reads;
 * in none mode the address family reports unavailable. The effective backend
 * mode must agree with the configured route, not an older topology example.
 */
/**
 * IMPLEMENTATION-HANDOFF [API-02] [API-02-ROUTES]
 * DEF-ROUTES; C-HTTP-ROUTING, C-INFRA-TOPOLOGY. Current public revision81ab0f1
 * answers root tip/init/backend-info. Its actual backend is electrum8996 on
 * INDEXERS-1; historical docs claiming local Esplora3001 are not runtime proof.
 * Wrong native protocol roles are in overlay config, not this generic table.
 * 1. After API-01, attest effective gateway service ExecStart, env and dynamic
 *    overlay-route.json using allowlisted fields and file hashes. Keep root
 *    /api/* rewritten to8996/api/v1 in electrum mode; configure ESPLORA only
 *    if a separately accepted matching-network Esplora backend mode is chosen.
 * 2. Reuse owned shared services through existing restricted forwards: Core
 *    ownerINDEXERS-2; Electrs ownerINDEXERS-3; nativeOrd029 ownerINDEXERS-2.
 *    Do not paste host IPs into browser config or expose native listeners.
 * 3. Reconcile overlay authorities per API-03: I1:3012 is TAP, whereas
 *    ChainBloom is I3:3012; ARC20 token reader is I3:3043, not I1:13015's
 *    unified NFT/realms role. Readiness/coverage remains a separate gate.
 * 4. Preserve /api/v1, chain-domain/portfolio-v2 prefixes, internal denial,
 *    dynamic overlay swaps, query strings and WebSocket upgrades. Verify each
 *    contract against the selected service, not merely HTTP200.
 * Tests: node --test scripts/universe/gateway.test.mjs plus existing dynamic
 * overlay tests. Record native->gateway->public identical body/context probes,
 * frontend source requests, fee503/error preservation, backend mode pairing.
 * No indexer restart/new writer required by URL correction. Rollback effective
 * route/env artifact atomically through existing socket-preserving mechanism;
 * update C:/INDEXERS.md whenever an actual indexer/route changes.
 */
export function routeFor(pathname, originalUrl, acceptsHtml = false) {
  if (pathname === '/v2/universe' || pathname.startsWith('/v2/universe/')) {
    return { upstream: null, status: 404 };
  }
  const hub = hubRouteFor(pathname, originalUrl);
  if (hub !== undefined) return hub;
  const network = NETWORK_API_PATH.exec(pathname);
  if (network) {
    const prefix = `/${network[1]}`;
    return networkRouteFor(
      network[1],
      pathname.slice(prefix.length),
      originalUrl.slice(prefix.length),
      acceptsHtml,
    );
  }
  // These inherited documentation aliases share the API prefix. Browser
  // navigation must reach Angular; ordinary API consumers retain their route.
  if (acceptsHtml && DOCUMENTATION_ALIAS.test(pathname)) {
    return null;
  }
  if (pathname === '/api/v1/universe' || pathname.startsWith('/api/v1/universe/')) {
    return {
      upstream: currentOverlayRoute().upstream,
      path: originalUrl,
      dynamicOverlay: true,
    };
  }
  // Portfolio API v2 registers its own versioned prefix on the overlay, so
  // it is routed by that prefix rather than by the shared v1 family.
  if (pathname === '/api/v2/universe' || pathname.startsWith('/api/v2/universe/')) {
    const overlay = currentOverlayRoute();
    return overlay.portfolioV2
      ? { upstream: overlay.upstream, path: originalUrl, dynamicOverlay: true }
      : { upstream: null, status: 404 };
  }
  // Token logos. Without this the path falls through to the static single
  // page application, so a missing image renders as an HTML document rather
  // than a 404 the browser can treat as a broken image.
  if (MEDIA_OBJECT_PATH.test(pathname)) {
    if (!MEDIA) {
      return { upstream: null, status: 404 };
    }
    // The digest is the entire request; any query string is discarded rather
    // than forwarded, so nothing a caller appends can change what is served.
    return { upstream: MEDIA, path: pathname, mediaObject: true };
  }
  if (pathname.startsWith('/universe-media/')) {
    // Every other route in this family, ingestion and administration included,
    // is refused at the edge rather than proxied.
    return { upstream: null, status: 404 };
  }
  if (pathname === '/api/v1/zcash/privacy' || pathname.startsWith('/api/v1/zcash/privacy/')) {
    return { upstream: BACKEND, path: originalUrl };
  }
  for (const prefix of OVERLAY_CHAIN_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return {
        upstream: currentOverlayRoute().upstream,
        path: originalUrl,
        dynamicOverlay: true,
      };
    }
  }
  if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
    return { upstream: BACKEND, path: originalUrl };
  }
  // The index keeps administrative routes under `/internal/`. They are for the
  // operator of the index, never for a reader, and upstream refuses them at
  // the edge for the same reason. Refusing here rather than proxying keeps
  // them off the public origin whatever the index decides to expose.
  if (ESPLORA && (pathname === '/api/internal' || pathname.startsWith('/api/internal/'))) {
    return { upstream: null, status: 404 };
  }
  if (pathname.startsWith('/api/')) {
    return ESPLORA
      ? { upstream: ESPLORA, path: `/${originalUrl.slice('/api/'.length)}` }
      : { upstream: BACKEND, path: `/api/v1/${originalUrl.slice('/api/'.length)}` };
  }
  if (pathname === '/api') {
    return { upstream: BACKEND, path: '/api/v1/' };
  }
  return null;
}

const DOCUMENTATION_ALIAS = /^\/api(?:\/(?:faq|api(?:\/[^/]+)?))?\/?$/;

/**
 * Dispatch for a path under a network prefix, with the prefix already removed.
 *
 * The shape mirrors the root table: `/api/v1/` to that network's backend, the
 * rest of `/api/` to that network's index where one is configured and to the
 * backend's own prefix otherwise. There is no overlay entry: the overlay is
 * addressed by query, `?chain=&network=`, never by path prefix.
 */
/**
 * IMPLEMENTATION-HANDOFF [WP04] | F005 | preparation 2026-09-21
 * State: BLOCKED. Read-only public probes returned HTTP 503 for /signet/api/v1/backend-info
 * and /signet/api/v1/capabilities, and zero Bitcoin Signet sources. These establish an
 * unavailable acceptance path, not a proven bug in the fail-closed 503 handler. Exact private
 * deployment configuration is not accessible in this session.
 * Governing requirements: REQ-NETWORK, BIP325;
 * docs/implementation-prep/blockers-20260921/WORK-PACKAGES.json and bundled
 * research/source-register.json.
 * Prerequisites: WP03, WP09, WP10. 1. Preserve the explicit unavailable-network failure
 * behavior; public Signet routes currently return 503. 2. Wire the authorized Signet backend
 * and Esplora origins through existing NETWORK_UPSTREAMS configuration, not Mainnet fallbacks.
 * 3. Verify network-prefixed REST and websocket routing, original query context, cache
 * separation and unsupported-network responses together. 4. Extend gateway.test.mjs and
 * synthetic-context.test.mjs with mismatched upstream context and network-switch cases; then
 * execute the actual Signet application path. BIP325 requires the correct Signet challenge as
 * well as genesis.
 * Acceptance: The real application routes to genuinely isolated supported test-network
 * dependencies; all applicable operation variants have real persisted/authoritative/consumer
 * evidence. No Mainnet testing is required.
 * Rollback: Remove only newly introduced test-owned routing/configuration after preserving
 * evidence; never delete shared data or change Mainnet defaults to obtain a pass.
 * ANNOTATED is not implemented, verified functionality or release. Preserve existing
 * executable behavior in this preparation.
 */
/**
 * IMPLEMENTATION-HANDOFF [API-04] [API-04-GATEWAY]
 * DEF-NETWORK; C-HTTP-SIGNET. Fresh public checks 2026-10-09 still return503
 * network-unconfigured. Existing refusal is correct; missing accepted scoped
 * upstreams block the functional Signet gate, not a reason to use mainnet.
 * 1. After API-02/03 qualify existing Signet Core and the held/failed Signet
 *    Electrs role; never start a duplicate producer or reuse mainnet state.
 * 2. Configure only the matching UNIVERSE_GATEWAY_BACKEND_SIGNET and, if its
 *    backend mode requires it, UNIVERSE_GATEWAY_ESPLORA_SIGNET via owned
 *    loopback forwards. Attest genesis, non-genesis hash and Signet challenge.
 * 3. Pair routeFor/upgradeRouteFor with API-04 overlay and API-05 frontend WS
 *    scope. Preserve full query context and unsupported-network refusal.
 * Tests: gateway.test.mjs, synthetic-context.test.mjs; real Signet REST/init/
 * core-WS plus Universe REST/WS mismatch, reconnect and switching assertions.
 * Mainnet defaults remain mainnet; rollback only the scoped routing artifact.
 * This marker supersedes WP04's older access observation, not its unmet gates.
 */
function networkRouteFor(network, pathname, originalUrl, acceptsHtml) {
  if (acceptsHtml && DOCUMENTATION_ALIAS.test(pathname)) {
    return null;
  }
  const upstreams = NETWORK_UPSTREAMS.get(network);
  const refuse = (status, error) => ({ upstream: null, status, body: { error, network } });
  if (!upstreams?.backend) {
    return refuse(503, 'network-unconfigured');
  }
  if (pathname === '/api/v1' || pathname.startsWith('/api/v1/')) {
    return { upstream: upstreams.backend, path: originalUrl };
  }
  if (upstreams.esplora && (pathname === '/api/internal' || pathname.startsWith('/api/internal/'))) {
    return refuse(404, 'not-found');
  }
  if (pathname.startsWith('/api/')) {
    return upstreams.esplora
      ? { upstream: upstreams.esplora, path: `/${originalUrl.slice('/api/'.length)}` }
      : { upstream: upstreams.backend, path: `/api/v1/${originalUrl.slice('/api/'.length)}` };
  }
  return { upstream: upstreams.backend, path: '/api/v1/' };
}

/**
 * Which upstream a WebSocket upgrade reaches, and the path it should see.
 *
 * A network-prefixed socket, `/signet/api/v1/ws`, belongs to that network's
 * backend with the prefix removed, exactly as its HTTP family does. With no
 * backend configured for the network the upgrade is refused: the alternative,
 * the root backend's socket, would stream mainnet blocks to a Signet page.
 */
export function websocketRouteFor(pathname, originalUrl = pathname) {
  const network = NETWORK_API_PATH.exec(pathname);
  if (network) {
    const backend = NETWORK_UPSTREAMS.get(network[1])?.backend ?? null;
    const prefix = `/${network[1]}`;
    return backend ? { upstream: backend, path: originalUrl.slice(prefix.length) } : null;
  }
  return {
    upstream: pathname === '/api/v1/universe/ws' ? currentOverlayRoute().upstream : BACKEND,
    path: originalUrl,
  };
}

export function websocketUpstreamFor(pathname) {
  return websocketRouteFor(pathname)?.upstream ?? null;
}

/**
 * How long a request waits for an upstream that is refusing connections.
 *
 * A release restarts the backend and the overlay, and they take a few seconds
 * to listen again. Answering 502 the instant the connection is refused turns
 * every request in that window into a visible failure, which is the difference
 * between a deploy nobody notices and one that shows up as an outage. These
 * delays bridge a restart and give up well inside the page's own budget, so a
 * genuinely dead upstream is still reported promptly rather than hidden.
 *
 * The window covers a backend that reconnects to its database, runs its
 * migrations and reloads the mempool before it listens again (measured at
 * 8 to 10 s on the validation stack); the earlier 5 s window answered 502
 * twice per restart there. Eleven seconds stays inside the 12 s bound the
 * gateway tests hold a dead upstream to.
 */
const RESTART_RETRY_DELAYS_MS = [250, 500, 1000, 1500, 2000, 2500, 3000];
const RESTART_RETRY_LIMIT_MS = 11_000;

/**
 * How long to wait before asking a restarting upstream again, or null to stop.
 *
 * `waitedMs` is the real time since the first refusal. The delays alone add up
 * to 10.75 s, but on a busy host every timer and connection runs late, and a
 * reader was held for 24 s. The last wait is cut short to end at the limit.
 */
export function restartRetryDelay(attempt, waitedMs) {
  const left = RESTART_RETRY_LIMIT_MS - waitedMs;
  if (attempt >= RESTART_RETRY_DELAYS_MS.length || left <= 0) return null;
  return Math.min(RESTART_RETRY_DELAYS_MS[attempt], left);
}

/** True for a failure that a moment's wait could plausibly resolve. */
function upstreamIsRestarting(error) {
  return error?.code === 'ECONNREFUSED' || error?.code === 'ECONNRESET';
}

/**
 * The headers for sending an answer compressed, or null to send it as it is.
 *
 * The public server is a slow hop away: 7.3 MB took 0.14 seconds to this
 * gateway and 32 seconds to a reader, whatever the public server compressed
 * after that hop. Only whole answers of a known length and a text type qualify,
 * so streams, ranges, pictures and answers that are already compressed pass
 * through untouched.
 */
export function gzipHeadersFor(request, status, headers) {
  if (request.method !== 'GET' || status !== 200 || headers['content-encoding'] || headers['content-range']) return null;
  if (!(Number(headers['content-length']) >= 1_400)) return null;
  if (!/^(application\/([a-z.+-]+\+)?json|text\/(plain|csv))\s*(;|$)/i.test(headers['content-type'] || '')) return null;
  if (/no-transform/i.test(headers['cache-control'] || '')) return null;
  const accepted = String(request.headers['accept-encoding'] || '').split(',').map((entry) => entry.trim().toLowerCase());
  if (!accepted.some((entry) => /^gzip\s*(;\s*q=(1|0\.\d*[1-9]).*)?$/.test(entry))) return null;
  const { 'content-length': _length, ...out } = headers;
  out['content-encoding'] = 'gzip';
  if (!/(^|,)\s*(\*|accept-encoding)\s*(,|$)/i.test(out.vary || '')) out.vary = out.vary ? `${out.vary}, Accept-Encoding` : 'Accept-Encoding';
  // The same facts, no longer the same bytes.
  if (out.etag && !out.etag.startsWith('W/')) out.etag = `W/${out.etag}`;
  return out;
}

function proxy(request, response, route) {
  // Only a request with no body can be replayed. Everything this gateway
  // proxies that changes state carries one, so this never retries a write.
  const replayable = request.method === 'GET' || request.method === 'HEAD';
  let attempt = 0;
  let refusedAt = null;
  let pendingRetry = null;
  let clientGone = false;
  let activeRequest = null;
  let activeResponse = null;
  let encoder = null;
  let terminal = false;

  const cancelUpstream = () => {
    if (pendingRetry) clearTimeout(pendingRetry);
    pendingRetry = null;
    if (activeResponse) activeResponse.unpipe(encoder || response);
    encoder?.destroy();
    encoder = null;
    if (activeRequest) {
      request.unpipe(activeRequest);
      activeRequest.setTimeout(0);
      activeRequest.destroy();
    }
    activeResponse?.destroy();
    activeRequest = null;
    activeResponse = null;
  };

  const cleanup = () => {
    if (terminal) return;
    terminal = true;
    cancelUpstream();
    response.off('close', abandon);
    response.off('finish', cleanup);
    request.off('aborted', abandon);
    request.off('error', abandon);
  };

  // A reader who navigates away mid-retry leaves a response nothing can be
  // written to. Writing to it anyway throws from a timer callback, where there
  // is no request to fail: it takes the whole gateway down. Track the client
  // and stop the moment it leaves.
  const abandon = () => {
    clientGone = true;
    cleanup();
  };
  response.on('close', abandon);
  response.on('finish', cleanup);
  request.on('aborted', abandon);
  request.on('error', abandon);

  const failClosed = (reason = 'upstream-unavailable') => {
    if (clientGone || terminal || response.headersSent || response.writableEnded) return;
    cleanup();
    try {
      // A dead upstream is reported as a gateway failure, never as an empty
      // success: a caller must be able to tell the two apart.
      response.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: reason }));
    } catch {
      // The client went away between the check and the write.
      response.destroy();
    }
  };

  const send = () => {
    if (clientGone || terminal) return;
    const upstream = route.dynamicOverlay ? currentOverlayRoute().upstream : route.upstream;
    const options = {
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port || undefined,
      method: request.method,
      path: route.path,
      headers: route.hub
        ? {
          host: upstream.host,
          accept: request.headers.accept || '*/*',
          'accept-encoding': request.headers['accept-encoding'] || 'identity',
          'user-agent': 'universe-explorer-gateway',
        }
        : { ...request.headers, host: upstream.host },
      timeout: UPSTREAM_TIMEOUT_MS,
    };
    const transport = upstream.protocol === 'https:' ? https : http;
    let receivedResponse = false;
    let bodyFailed = false;
    const proxied = transport.request(options, (upstreamResponse) => {
      receivedResponse = true;
      activeResponse = upstreamResponse;
      const bodyFailure = () => {
        if (bodyFailed || clientGone || terminal) return;
        bodyFailed = true;
        if (response.headersSent) {
          cleanup();
          response.destroy();
        } else {
          failClosed();
        }
      };
      upstreamResponse.on('error', bodyFailure);
      upstreamResponse.once('aborted', bodyFailure);
      upstreamResponse.once('close', () => {
        if (!upstreamResponse.complete) bodyFailure();
        upstreamResponse.off('error', bodyFailure);
        upstreamResponse.off('aborted', bodyFailure);
      });
      if (clientGone || terminal) {
        upstreamResponse.destroy();
        return;
      }
      // API upstreams are configured authorities, not redirect discovery
      // services. Forwarding Location could send the browser (and submitted
      // data on 307/308) to an unowned source outside this gateway.
      if ([301, 302, 303, 307, 308].includes(upstreamResponse.statusCode)) {
        failClosed('upstream-redirect-refused');
        return;
      }
      const status = upstreamResponse.statusCode || 502;
      const headers = route.hub ? hubResponseHeaders(upstreamResponse.headers, route.hub, status) : upstreamResponse.headers;
      const gzipHeaders = gzipHeadersFor(request, status, headers);
      try {
        // API responses are data, never documents, so they get the headers
        // without a content policy.
        response.writeHead(status, withSecurityHeaders(gzipHeaders || headers, false));
      } catch {
        cleanup();
        response.destroy();
        return;
      }
      /*
       * IMPLEMENTATION-HANDOFF [WP-GW-001] | F-GW-001 | COV-GW-STREAM
       * Verified at 62dec4617: after an upstream sends headers and part of its
       * body then closes, this IncomingMessage has no error/aborted handler.
       * The downstream keeps the partial JSON open until its own timeout.
       * Controlled loopback reproduction: handoff evidence
       * gateway-truncated-response-final.json; no gateway crash was observed.
       * Governing source: S-NODE-HTTP-24 (Node 24.19 HTTP response-close events).
       * Prerequisites: none. 1. Register one idempotent response-body cleanup
       * path before piping, covering error, aborted and incomplete close.
       * 2. If headers were sent, destroy the downstream response; otherwise
       * use failClosed. Never replay a partial response or a state-changing
       * request. 3. When the client leaves, destroy the active upstream request
       * and response and cancel retries; remove listeners after completion.
       * 4. Add loopback cases to gateway-restart.test.mjs for partial JSON,
       * mid-body close, client cancellation and a successful subsequent read.
       * Verify: TMPDIR=<writable-dir> node --test scripts/universe/gateway*.test.mjs
       * plus handoff reproduction/gateway-truncated-response.mjs. Assert one
       * upstream call, prompt downstream failure, no partial-success body and
       * a still-serving gateway. Media streaming and both HTTP/HTTPS regress.
       * Rollback only the gateway artifact; no database migration. Do not
       * infer this defect caused the public 502 outage: its cause is unknown.
       * Implementation added; retain this marker until dependent acceptance.
       */
      if (gzipHeaders) {
        encoder = createGzip({ level: 4 });
        encoder.on('error', bodyFailure);
        // An answer cut off half way never ends the encoder, so the reader
        // sees a broken transfer and not a shorter answer.
        upstreamResponse.pipe(encoder).pipe(response);
      } else {
        upstreamResponse.pipe(response);
      }
    });
    activeRequest = proxied;
    proxied.on('timeout', () => proxied.destroy(new Error('upstream timeout')));
    proxied.on('error', (error) => {
      if (clientGone || terminal || bodyFailed) return;
      if (response.headersSent) {
        cleanup();
        response.destroy();
        return;
      }
      const mayRetry = !receivedResponse && replayable && upstreamIsRestarting(error);
      if (mayRetry) refusedAt ??= performance.now();
      const delay = mayRetry ? restartRetryDelay(attempt, performance.now() - refusedAt) : null;
      if (delay !== null) {
        proxied.setTimeout(0);
        activeRequest = null;
        attempt += 1;
        pendingRetry = setTimeout(() => {
          pendingRetry = null;
          send();
        }, delay);
        return;
      }
      failClosed();
    });
    if (replayable) {
      proxied.end();
    } else {
      request.pipe(proxied);
    }
  };

  send();
}

/** Resolves a request path to a file inside the root, or null. */
function staticFile(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const candidate = resolve(join(ROOT, normalize(decoded)));
  if (candidate !== ROOT && !candidate.startsWith(ROOT + sep)) return null;
  if (!existsSync(candidate)) return null;
  const stats = statSync(candidate);
  if (stats.isDirectory()) {
    const index = join(candidate, 'index.html');
    return existsSync(index) ? index : null;
  }
  return candidate;
}

/*
 * Link previews. Each page is served with its own title, description and
 * picture (share-meta.mjs), so a shared link to a collection shows that
 * collection's art instead of one picture for the whole site. Section and
 * protocol cards ship with the build under resources/universe/share; the
 * per-collection cards live in the state directory, because the collection
 * list changes between releases (scripts/universe/share-cards.mjs makes both).
 */
const PUBLIC_ORIGIN = process.env.UNIVERSE_GATEWAY_PUBLIC_ORIGIN || 'https://explorer.bitcoinuniverse.io';
const SHARE_DIR = process.env.UNIVERSE_GATEWAY_SHARE_DIR
  || (process.env.STATE_DIRECTORY ? join(process.env.STATE_DIRECTORY.split(':')[0], 'share') : null);
const SHARE_CARD_PATH = /^\/share\/collection\/([A-Za-z0-9_.-]{1,80})\.jpg$/;
const SHARE_CATALOG_PATH = '/collection-cache/catalog/ordinals';

/** A card's URL path with a version from its file, so a re-rendered card is fetched again. */
function versionedCard(file, urlPath) {
  try {
    const stats = statSync(file);
    return stats.isFile() ? `${urlPath}?v=${Math.floor(stats.mtimeMs / 1000).toString(36)}` : null;
  } catch {
    return null;
  }
}

let shareCatalog = { body: null, bySlug: null, count: null };
function shareCollections() {
  const hit = hubCache.get(SHARE_CATALOG_PATH);
  if (!hit || hit.status !== 200 || !hit.body) return shareCatalog;
  if (shareCatalog.body !== hit.body) {
    try {
      const rows = (JSON.parse(hit.body.toString('utf8'))?.data?.collections || []).filter((row) => row?.slug && row?.name);
      const bySlug = new Map();
      for (const row of rows) {
        bySlug.set(row.slug, row);
        if (!bySlug.has(row.slug.toLowerCase())) bySlug.set(row.slug.toLowerCase(), row);
      }
      shareCatalog = { body: hit.body, bySlug, count: rows.length };
    } catch {
      shareCatalog = { body: hit.body, bySlug: null, count: null };
    }
  }
  return shareCatalog;
}

let shareProtocols = { mtimeMs: -1, names: {} };
function shareProtocolName(id) {
  const file = join(ROOT, 'resources', 'universe', 'share', 'protocols.json');
  try {
    const { mtimeMs } = statSync(file);
    if (mtimeMs !== shareProtocols.mtimeMs) shareProtocols = { mtimeMs, names: JSON.parse(readFileSync(file, 'utf8')) || {} };
  } catch {
    return null;
  }
  const name = shareProtocols.names[id];
  return typeof name === 'string' ? name : null;
}

export function shareContext() {
  const { bySlug, count } = shareCollections();
  return {
    origin: PUBLIC_ORIGIN,
    collectionCount: count,
    collection(slug) {
      const row = bySlug?.get(slug) || bySlug?.get(slug.toLowerCase());
      return row ? {
        slug: row.slug,
        name: String(row.name),
        items: Number(row.totalItems) || 0,
        verified: !!row.verified,
        description: typeof row.description === 'string' ? row.description : null,
      } : null;
    },
    collectionCard(slug) {
      if (!SHARE_DIR || !/^[A-Za-z0-9_.-]{1,80}$/.test(slug)) return null;
      const row = bySlug?.get(slug) || bySlug?.get(slug.toLowerCase());
      const name = row?.slug || slug;
      return versionedCard(join(SHARE_DIR, 'collection', `${name}.jpg`), `/share/collection/${name}.jpg`);
    },
    sectionCard(name) {
      return /^[a-z]{1,20}$/.test(name)
        ? versionedCard(join(ROOT, 'resources', 'universe', 'share', `${name}.jpg`), `/resources/universe/share/${name}.jpg`)
        : null;
    },
    protocolCard(id) {
      const file = id.replace(/_/g, '-');
      return /^[a-z0-9-]{1,40}$/.test(file)
        ? versionedCard(join(ROOT, 'resources', 'universe', 'share', 'protocol', `${file}.jpg`), `/resources/universe/share/protocol/${file}.jpg`)
        : null;
    },
    protocolName: shareProtocolName,
  };
}

/** The document for a page, with that page's link preview written in. */
function shareDocument(file, pathname) {
  const source = readFileSync(file, 'utf8');
  const localPath = pathname.replace(LOCALE_SEGMENT_PATH, '/');
  const html = withPreloads(source, routeMapFor(dirname(file)), localPath);
  try {
    return Buffer.from(rewriteShareMeta(html, shareMetaFor(pathname, shareContext())), 'utf8');
  } catch {
    return Buffer.from(html, 'utf8');
  }
}

function serveShareCard(response, slug) {
  const file = SHARE_DIR ? join(SHARE_DIR, 'collection', `${slug}.jpg`) : null;
  let size = 0;
  try {
    const stats = file ? statSync(file) : null;
    if (!stats?.isFile()) throw new Error('missing');
    size = stats.size;
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' });
    response.end('Not found');
    return;
  }
  response.writeHead(200, withSecurityHeaders({
    'content-type': 'image/jpeg',
    'content-length': String(size),
    'x-content-type-options': 'nosniff',
    'cache-control': 'public, max-age=86400',
  }, false));
  const stream = createReadStream(file);
  stream.on('error', () => response.destroy());
  stream.pipe(response);
}

/**
 * The finished compressed copy of a hash-named file that this reader accepts,
 * or null to send the plain file. The copies are written once per build by
 * precompress.mjs; a build without them is served as it always was.
 */
export function encodedCopy(file, acceptEncoding) {
  if (!HASHED_ASSET.test(file)) return null;
  const accepted = new Set();
  for (const entry of String(acceptEncoding || '').toLowerCase().split(',')) {
    const [name, ...parameters] = entry.split(';').map((part) => part.trim());
    if (!parameters.some((parameter) => /^q=0(\.0*)?$/.test(parameter))) accepted.add(name);
  }
  for (const [encoding, suffix] of [['br', '.br'], ['gzip', '.gz']]) {
    if (accepted.has(encoding) && existsSync(`${file}${suffix}`)) return { file: `${file}${suffix}`, encoding };
  }
  return null;
}

function serveFile(response, file, status = 200, pagePath = null, acceptEncoding = '') {
  const extension = extname(file).toLowerCase();
  const headers = {
    'content-type': CONTENT_TYPES.get(extension) || 'application/octet-stream',
    'x-content-type-options': 'nosniff',
    'cache-control': HASHED_ASSET.test(file)
      ? 'public, max-age=31536000, immutable'
      : LOGO_ASSET.test(file)
        ? 'public, max-age=86400, stale-while-revalidate=604800'
        : 'no-cache',
  };
  const copy = encodedCopy(file, acceptEncoding);
  if (HASHED_ASSET.test(file)) headers.vary = 'Accept-Encoding';
  if (copy) headers['content-encoding'] = copy.encoding;
  const source = copy ? copy.file : file;
  try {
    headers['content-length'] = String(statSync(source).size);
  } catch {
    // A file that vanished between the check and the read is a 404, not a crash.
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  const isHtml = headers['content-type'].startsWith('text/html');
  if (isHtml && pagePath !== null && file.endsWith(`${sep}index.html`)) {
    let body;
    try {
      body = shareDocument(file, pagePath);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    headers['content-length'] = String(body.length);
    response.writeHead(status, withSecurityHeaders(headers, true, file));
    response.end(body);
    return;
  }
  response.writeHead(
    status,
    withSecurityHeaders(headers, isHtml, isHtml ? file : undefined),
  );
  const stream = createReadStream(source);
  stream.on('error', () => response.destroy());
  stream.pipe(response);
}

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = new URL(request.url, 'http://gateway.invalid').pathname;
  } catch {
    response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Bad request');
    return;
  }

  if (pathname === '/__gateway/health') {
    response.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(JSON.stringify(healthDocument()));
    return;
  }

  if (pathname === '/__gateway/overlay-route') {
    const overlay = currentOverlayRoute();
    response.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(
      JSON.stringify({
        schemaVersion: OVERLAY_ROUTE_SCHEMA,
        dynamic: true,
        slot: overlay.slot,
        releaseSha: overlay.releaseSha,
        portfolioV2: overlay.portfolioV2,
      }),
    );
    return;
  }

  if (pathname === '/api/docs' || pathname === '/api/docs/') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, withSecurityHeaders({ allow: 'GET, HEAD' }, false));
      response.end();
      return;
    }
    response.writeHead(301, withSecurityHeaders({
      location: '/docs/api/rest',
      'cache-control': 'public, max-age=300',
    }, false));
    response.end();
    return;
  }

  const artRoute = artRouteFor(pathname);
  if (artRoute) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, withSecurityHeaders({ allow: 'GET, HEAD', 'cache-control': 'no-store' }, false));
      response.end();
      return;
    }
    art.serve(request, response, artRoute);
    return;
  }

  const showcaseRoute = showcaseRouteFor(pathname);
  if (showcaseRoute) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, withSecurityHeaders({ allow: 'GET, HEAD', 'cache-control': 'no-store' }, false));
      response.end();
      return;
    }
    showcase.serve(request, response, showcaseRoute);
    return;
  }

  const route = routeFor(pathname, request.url,
    request.method === 'GET' && (request.headers.accept || '').includes('text/html'));
  if (route) {
    // A route with no upstream is one this gateway refuses outright. It is
    // answered as absent rather than as forbidden, because saying "forbidden"
    // confirms the path exists behind here.
    if (route.hub && request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, withSecurityHeaders({ allow: 'GET, HEAD', 'cache-control': 'no-store' }, false));
      response.end();
      return;
    }
    if (!route.upstream) {
      response.writeHead(route.status || 404, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      response.end(JSON.stringify(route.body || { error: 'not-found' }));
      return;
    }
    if (route.hub === 'media') {
      serveHubMedia(request, response, route);
      return;
    }
    if (route.hub === 'data') {
      serveHubData(request, response, route).catch(() => {
        if (!response.headersSent) {
          response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          response.end(JSON.stringify({ error: 'upstream-unavailable' }));
        }
      });
      return;
    }
    const { search } = new URL(request.url, 'http://gateway');
    const cachedRoute = route.upstream === BACKEND
      ? backendCachedRouteFor(pathname, search, request.method)
      : route.dynamicOverlay
        ? chainPoolsRouteFor(pathname, search, request.method, route.upstream) ||
          ordRecordRouteFor(pathname, search, request.method, route.upstream)
        : null;
    if (cachedRoute) {
      serveHubData(request, response, cachedRoute).catch(() => {
        if (!response.headersSent) {
          response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          response.end(JSON.stringify({ error: 'upstream-unavailable' }));
        }
      });
      return;
    }
    const immutableKey = (request.method === 'GET' || request.method === 'HEAD')
      ? immutableApiKeyFor(pathname, new URL(request.url, 'http://gateway').search)
      : null;
    // The facts of a whole block for its picture: read once, then kept.
    const summaryHash = route.upstream === BACKEND && (request.method === 'GET' || request.method === 'HEAD')
      ? blockSummaryHashFor(pathname, search)
      : null;
    if (summaryHash) {
      blockSummaries.serve(request, response, summaryHash).catch(() => response.destroy());
      return;
    }
    if (immutableKey) {
      serveImmutableApi(request, response, immutableKey, route).catch(() => {
        if (!response.headersSent) {
          response.writeHead(502, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          response.end(JSON.stringify({ error: 'upstream-unavailable' }));
        }
      });
      return;
    }
    proxy(request, response, route);
    return;
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD' });
    response.end();
    return;
  }

  const localeRedirect = localeRedirectFor(pathname);
  if (localeRedirect) {
    const parsed = new URL(request.url, 'http://gateway.invalid');
    response.writeHead(LOCALE_BARE_PATH.test(pathname) ? 301 : 302, withSecurityHeaders({
      location: `${localeRedirect}${parsed.search}`,
      'cache-control': 'public, max-age=300',
    }, false));
    response.end();
    return;
  }

  const shareCard = SHARE_CARD_PATH.exec(pathname);
  if (shareCard) {
    serveShareCard(response, shareCard[1]);
    return;
  }

  const file = staticFile(pathname);
  if (file) {
    serveFile(response, file, 200, pathname, request.headers['accept-encoding']);
    return;
  }

  // A mining pool with no bundled logo is expected, not an error. The page
  // already falls back to the default mark, so serving it here keeps a dozen
  // 404s per page load out of the console and off the wire.
  if (MINING_POOL_LOGO.test(pathname)) {
    const fallback = join(ROOT, 'resources', 'mining-pools', 'default.svg');
    if (existsSync(fallback)) {
      serveFile(response, fallback);
      return;
    }
  }

  // Single page application: an unknown path is a client route, not a 404,
  // unless it looks like a missing asset request.
  // Peer addresses contain dots but are application identifiers, not assets.
  const peerPage = /^\/(?:(?:es|pt|zh)\/)?(?:(?:signet|testnet|testnet4)\/)?network\/global\/node\/[^/]+\/?$/.test(pathname);
  if (extname(pathname) && !peerPage) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  const index = spaFallbackFor(pathname);
  if (existsSync(index)) {
    serveFile(response, index, 200, pathname);
    return;
  }
  response.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' });
  response.end('Frontend build not present');
});

/**
 * WebSocket upgrades belong to the explorer backend, which attaches its socket
 * server to the whole HTTP server rather than to one path, so the path passes
 * through unchanged.
 */
server.on('upgrade', (request, socket, head) => {
  let pathname;
  try {
    pathname = new URL(request.url || '/', 'http://gateway.invalid').pathname;
  } catch {
    socket.destroy();
    return;
  }
  const route = websocketRouteFor(pathname, request.url || '/');
  if (!route) {
    socket.destroy();
    return;
  }
  const upstream = route.upstream;
  const secure = upstream.protocol === 'https:';
  const options = {
    host: upstream.hostname,
    port: Number(upstream.port || (secure ? 443 : 80)),
  };
  const wsRetryDelays = [250, 500, 1000];
  let wsAttempt = 0;
  let clientClosed = false;
  let activeProxied = null;
  let retryTimer = null;

  const cleanup = () => {
    clientClosed = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    activeProxied?.destroy();
    socket.destroy();
  };
  socket.on('error', cleanup);
  socket.on('close', () => {
    clientClosed = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  });

  const connectUpgrade = () => {
    if (clientClosed) return;
    let opened = false;
    const proxied = secure
      ? tls.connect({ ...options, servername: net.isIP(upstream.hostname) ? undefined : upstream.hostname }, () => {
        opened = true;
        connected(proxied);
      })
      : net.connect(options, () => {
        opened = true;
        connected(proxied);
      });
    activeProxied = proxied;
    proxied.on('error', (err) => {
      if (!opened && !clientClosed && upstreamIsRestarting(err) && wsAttempt < wsRetryDelays.length) {
        const delay = wsRetryDelays[wsAttempt++];
        proxied.destroy();
        retryTimer = setTimeout(() => {
          retryTimer = null;
          connectUpgrade();
        }, delay);
        return;
      }
      cleanup();
    });
  };
  const connected = (proxied) => {
    if (clientClosed) {
      proxied.destroy();
      return;
    }
    const lines = [`${request.method} ${route.path} HTTP/1.1`];
    for (const [name, value] of Object.entries(request.headers)) {
      if (name.toLowerCase() === 'host') continue;
      for (const item of Array.isArray(value) ? value : [value]) {
        lines.push(`${name}: ${item}`);
      }
    }
    lines.push(`Host: ${upstream.host}`, '', '');
    proxied.write(lines.join('\r\n'));
    if (head?.length) proxied.write(head);
    proxied.pipe(socket);
    socket.pipe(proxied);
  };
  connectUpgrade();
});

/**
 * Requests still being answered, and upgraded sockets still open, so a restart
 * can wait for the first and close the second.
 */
let inFlightRequests = 0;
const upgradedSockets = new Set();
const DRAIN_LIMIT_MS = Number(process.env.UNIVERSE_GATEWAY_DRAIN_MS || 30_000);
server.on('request', (_request, response) => {
  inFlightRequests += 1;
  response.once('close', () => { inFlightRequests -= 1; });
});
server.on('upgrade', (_request, socket) => {
  upgradedSockets.add(socket);
  socket.once('close', () => upgradedSockets.delete(socket));
});

server.headersTimeout = 60_000;
server.requestTimeout = 0;
server.keepAliveTimeout = 65_000;

/**
 * The first descriptor systemd passes to a socket-activated service.
 */
const SD_LISTEN_FDS_START = 3;

/**
 * Returns the descriptor of a listening socket handed over by systemd, or null
 * when this process has to open its own.
 *
 * This is what makes a deploy invisible. The backend and the overlay can be
 * restarted behind the gateway, which bridges the gap, but nothing could
 * bridge a restart of the gateway itself: the port went away with the process
 * and the edge answered 502 until it came back. With the socket held by
 * systemd instead, the port stays bound across the restart and arriving
 * connections wait in the kernel backlog rather than being refused.
 *
 * The pid check is not decoration. LISTEN_FDS and LISTEN_PID are inherited by
 * child processes, so a child that trusted them would try to listen on a
 * descriptor belonging to its parent.
 */
export function inheritedListenerFd(env = process.env, pid = process.pid) {
  if (env.LISTEN_PID !== String(pid)) return null;
  const count = Number(env.LISTEN_FDS);
  if (!Number.isInteger(count) || count < 1) return null;
  return SD_LISTEN_FDS_START;
}

/**
 * Listening is the default. A test that imports this file for its routing
 * table sets UNIVERSE_GATEWAY_NO_LISTEN so no socket is opened.
 *
 * The flag is explicit rather than a comparison against process.argv, because
 * the release directory is reached through a symlink and the two paths never
 * match there. That mistake takes the gateway down silently, with a clean exit
 * code and no error to read.
 */
if (process.env.UNIVERSE_GATEWAY_NO_LISTEN !== '1') {
  const inherited = inheritedListenerFd();
  const announce = () => {
    const overlay = currentOverlayRoute();
    process.stdout.write(
      `Universe Explorer gateway listening on ${
        inherited === null ? `${HOST}:${PORT}` : `the socket systemd passed on fd ${inherited}`
      }
` +
      `  overlay  ${overlay.upstream.origin}
` +
      `  backend  ${BACKEND.origin}
` +
      `  esplora  ${ESPLORA ? ESPLORA.origin : 'not configured, the backend owns /api/'}
` +
      `  static   ${ROOT}
`,
    );
  };
  if (inherited === null) {
    server.listen(PORT, HOST, announce);
  } else {
    server.listen({ fd: inherited }, announce);
  }

  // A restart must not cut a request short. The plan endpoints answer in a few
  // seconds, and the old five second cap ended those mid-response, which nginx
  // reported as a timeout. Under socket activation the listening socket stays
  // open in systemd, so new connections queue for the next process while this
  // one finishes what it has. Upgraded sockets are closed at once: the live
  // feed reconnects by itself, and an open feed would otherwise hold the
  // process until the cap.
  let draining = false;
  const drain = () => {
    if (draining) return;
    draining = true;
    server.close();
    server.closeIdleConnections?.();
    for (const socket of upgradedSockets) socket.destroy();
    const settle = setInterval(() => {
      server.closeIdleConnections?.();
      if (inFlightRequests === 0) process.exit(0);
    }, 100);
    settle.unref();
    setTimeout(() => process.exit(0), DRAIN_LIMIT_MS).unref();
  };
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, drain);
  // Opt out with UNIVERSE_GATEWAY_WARM_TIP=0, e.g. in tests that count upstream calls.
  if (!ESPLORA && process.env.UNIVERSE_GATEWAY_WARM_TIP !== '0') warmNewestBlock();
  const trim = () => mediaCache.trim().then(() => blockSummaries.trim());
  setTimeout(trim, 10 * 60_000).unref();
  setInterval(trim, 12 * 3600_000).unref();
  routeMapFor(ROOT);
  if (warmWanted('ART')) art.warm();
  if (warmWanted('SHOWCASE')) showcase.warm();
  if (hubWarmWanted()) startHubWarm(Date.now, process.env.STATE_DIRECTORY ? join(process.env.STATE_DIRECTORY.split(':')[0], 'hub-cache.json') : null);
}
