import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGAL_UPDATED, LOGS_DELETED_WITHIN, STATISTICS_DELETED_WITHIN, NOT_OFFERED_KEYS, OUTSIDE_PARTIES, STORED_ITEMS } from './privacy-inventory';
import { clearStoredData, RECENT_ON_KEY, remembersRecent, setRemembersRecent } from './browser-data';
import { StorageService } from '../../services/storage.service';

const APP = join(process.cwd(), 'src/app'), SERVER = join(process.cwd(), '../backend/src');
const files = (root: string, keep: (path: string) => boolean): string[] => (readdirSync(root, { recursive: true, encoding: 'utf8' }) as string[])
  .map(path => path.replaceAll('\\', '/')).filter(path => /\.(ts|js)$/.test(path) && !/(\.spec\.ts|\.test\.ts|__tests__|__fixtures__|\/testing\/)/.test(path) && keep(path)).sort();
const text = (root: string, path: string): string => readFileSync(join(root, path), 'utf8');
const source = files(APP, () => true).map(path => ({ path, body: text(APP, path) }));
const named = [...STORED_ITEMS.flatMap(item => item.keys), ...NOT_OFFERED_KEYS];
const isNamed = (key: string): boolean => named.some(name => name.endsWith('*') ? key.startsWith(name.slice(0, -1)) : key === name);

/** Files that write a key held in a variable. Every key they can write is a constant this test also sees. */
const WRITES_BY_VARIABLE = [
  'components/block/block-transactions.component.ts', 'services/storage.service.ts', 'shared/privacy/browser-data.ts', 'universe/command-center/command-history.ts',
  'universe/intelligence-platform/owner-key.service.ts', 'universe/portfolio/portfolio-alerts.service.ts', 'universe/portfolio/portfolio-watchlist.service.ts',
  'universe/pwa/connectivity-banner.component.ts', 'universe/universe-local.service.ts',
];

/** Server files that open a connection only to our own machines, or that this site does not run. */
const OWN_OR_UNUSED: Readonly<Record<string, string>> = {
  'api/about.routes.ts': 'not mounted here', 'api/acceleration/acceleration.routes.ts': 'accelerator, not offered', 'api/services/acceleration.ts': 'accelerator, not offered',
  'api/services/stratum.ts': 'own', 'api/services/wallets.ts': 'not mounted here', 'api/liquid/liquid.routes.ts': 'Liquid site only', 'sync-assets.ts': 'Liquid site only',
  'api/admin-adapter/deployment-control.client.ts': 'own', 'api/bitcoin/address-index.ts': 'own', 'api/bitcoin/address-summary-reads.ts': 'own', 'api/bitcoin/bitcoin-api.ts': 'own',
  'api/bitcoin/esplora-api.ts': 'own', 'api/bitcoin/operated-index.ts': 'own', 'api/bitcoin/utxo-reconstruction.source.ts': 'own',
  'api/intelligence/bootstrap/snapshot-verifier.ts': 'snapshot files, started by the operator', 'api/intelligence/compact-filters/core-filter-source.ts': 'own',
  'api/intelligence/lightning-resilience/lightning-source.ts': 'own', 'api/intelligence/verification/incident-source.ts': 'own', 'api/lightning/lnd/lnd-api.ts': 'own',
  'api/liquid-observatory/elements-node-source.ts': 'own', 'api/liquid-observatory/liquid-paired-source.ts': 'own', 'api/taproot-assets/taproot-assets.authority.ts': 'own',
  'api/taproot-assets/taproot-proof.ts': 'own', 'api/zcash-privacy/zcash-owned-reader.ts': 'own', 'replication/replicator.ts': 'own', 'tasks/pools-updater.ts': 'list of mining pools, nothing from visitors',
  'utils/axios-query.ts': 'price sources, switched off',
};
/** Our own records keep no visitor addresses: they live longer than the web server's. */
const LOGS_ADDRESS = /logger\.\w+\([^;]*(?:remoteAddress|x-forwarded-for|req\.ip)/;
const OPENS = /\bfetch\(|axios\.(?:get|post|put|request|create)|https?\.(?:request|get)\(|new WebSocket\(|(?:net|tls)\.connect\(/;

/** Of both lists and both pages. When it changes, set LEGAL_UPDATED to the day of the change. */
const FINGERPRINT: Readonly<Record<string, string>> = { '2026-12-26': 'f625df98b39ee2da' };

describe('privacy page and terms', () => {
  it('names every key the browser stores', () => {
    const missing: string[] = [];
    for (const { path, body } of source) {
      for (const [, key] of body.matchAll(/(?:setValue|setItem)\(\s*['"`]([^'"`]+)['"`]\s*,/g)) { if (!isNamed(key)) { missing.push(`${path}: ${key}`); } }
      for (const [, , key] of body.matchAll(/const ([A-Z_]*(?:KEY|DB_NAME)) ?= ?['"`]((?:universe)[^'"`]*)['"`]/g)) { if (!isNamed(key)) { missing.push(`${path}: ${key}`); } }
      for (const [, cookie] of body.matchAll(/document\.cookie = [`'"]([a-zA-Z_-]+)=/g)) { if (!STORED_ITEMS.some(item => item.place === 'cookie' && item.keys.includes(cookie))) { missing.push(`${path}: cookie ${cookie}`); } }
    }
    const worker = text(join(APP, '..'), 'universe-service-worker.js');
    for (const [, cache] of worker.matchAll(/_CACHE = '([^']+)'/g)) { if (!isNamed(cache)) { missing.push(`service worker: ${cache}`); } }
    expect(missing).toEqual([]);
  });

  it('knows every file that stores something under a variable name', () => {
    const found = source.filter(({ body }) => /(?:localStorage|sessionStorage|[sS]torage)\??\.setItem\(\s*(?!['"`])/.test(body)).map(({ path }) => path);
    expect(found).toEqual(WRITES_BY_VARIABLE);
    expect(source.filter(({ body }) => /sessionStorage\??\.setItem|indexedDB\.open\((?!VAULT_DB_NAME)/.test(body)).map(({ path }) => path)).toEqual([]);
  });

  it('names every outside party our server connects to', () => {
    const listed = OUTSIDE_PARTIES.flatMap(party => party.files);
    const opening = files(SERVER, () => true).filter(path => OPENS.test(text(SERVER, path)));
    expect(opening.filter(path => !listed.includes(path) && !(path in OWN_OR_UNUSED))).toEqual([]);
    expect(Object.keys(OWN_OR_UNUSED).filter(path => !opening.includes(path))).toEqual([]);
    expect(listed.filter(path => path !== 'rpc-api/jsonrpc.ts' && !files(SERVER, name => name === path).length)).toEqual([]);
    const gateway = text(join(process.cwd(), '../scripts/universe'), 'gateway.mjs');
    const hosts = [...new Set([...gateway.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]+)/g)].map(match => match[1]))].filter(host => !/(^|\.)bitcoinuniverse\.io$/.test(host));
    expect(hosts).toEqual(['cdn.idclub.io']);
  });

  it('sends nothing from the browser to anybody else', () => {
    const direct = source.filter(({ body }) => /(?:fetch|new WebSocket|new EventSource|sendBeacon|http(?:Client)?\.(?:get|post)(?:<[^(]*>)?)\(\s*['"`](?:https?|wss?):/.test(body)).map(({ path }) => path);
    expect(direct).toEqual([]);
  });

  it('writes no visitor address to the server records', () => {
    expect(files(SERVER, path => !path.startsWith('api/admin-adapter/')).filter(path => LOGS_ADDRESS.test(text(SERVER, path)))).toEqual([]);
  });

  it('is not released before the life of the server logs and statistics is confirmed', () => {
    expect([LOGS_DELETED_WITHIN, STATISTICS_DELETED_WITHIN]).toEqual([expect.stringMatching(/\d/), expect.stringMatching(/\d/)]);
  });

  it('carries the date of its last change', () => {
    const pages = ['privacy-policy', 'terms-of-service'].map(name => text(APP, `components/${name}/${name}.component.html`)).join('');
    const now = createHash('sha256').update(JSON.stringify([STORED_ITEMS, OUTSIDE_PARTIES]) + pages.replace(/\s+/g, ' ')).digest('hex').slice(0, 16);
    expect(FINGERPRINT[LEGAL_UPDATED]).toBe(now);
  });
});

describe('what a browser keeps', () => {
  let place: { pathname: string; hash: string };
  beforeEach(() => {
    const held = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: unknown) => { held.set(key, String(value)); },
      removeItem: (key: string) => { held.delete(key); }, key: (index: number) => [...held.keys()][index] ?? null, get length() { return held.size; } });
    place = { pathname: '/', hash: '' };
    vi.stubGlobal('window', { location: place });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const storage = (): StorageService => new StorageService(null as never, null as never);
  const kept = (): string[] => Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!).sort();

  it('stores nothing at the start, and still knows the usual chart ranges', () => {
    const service = storage();
    service.setValue('time-preference-ltr', 'false'); service.setValue('audit-preference', 'show'); service.setValue('theme-preference', 'default');
    expect(kept()).toEqual([]);
    expect([service.getValue('graphWindowPreference'), service.getValue('miningWindowPreference'), service.getValue('theme-preference')]).toEqual(['2h', '1w', null]);
  });
  it('keeps a choice, also the way back to the default', () => {
    const service = storage();
    service.setValue('audit-preference', 'hide'); expect(storage().getValue('audit-preference')).toBe('hide');
    service.setValue('audit-preference', 'show'); expect(storage().getValue('audit-preference')).toBe('show');
  });
  it('follows a link to a chart range without storing it', () => {
    Object.assign(place, { pathname: '/graphs/mempool', hash: '#1y' });
    const service = storage(); expect(service.getValue('graphWindowPreference')).toBe('1y'); expect(kept()).toEqual([]);
    service.setValue('graphWindowPreference', '1m'); expect(service.getValue('graphWindowPreference')).toBe('1m'); expect(kept()).toEqual(['graphWindowPreference']);
  });
  it('removes what earlier versions stored unasked', () => {
    localStorage.setItem('referralCode', 'x'); localStorage.setItem('universe.pwa.visits', '4'); storage(); expect(kept()).toEqual([]);
  });
  it('remembers opened pages only for somebody who asked, and drops what was kept unasked', () => {
    localStorage.setItem('universe.recent.v2', '[1]'); localStorage.setItem('universe.command.recent.v1', '[1]'); localStorage.setItem('universe.bookmarks.v2', '[]');
    expect(remembersRecent()).toBe(false); storage(); expect(kept()).toEqual(['universe.bookmarks.v2']);
    setRemembersRecent(true); localStorage.setItem('universe.recent.v2', '[1]'); storage();
    expect(remembersRecent()).toBe(true); expect(kept()).toEqual(['universe.bookmarks.v2', RECENT_ON_KEY, 'universe.recent.v2']);
    setRemembersRecent(false); expect(kept()).toEqual(['universe.bookmarks.v2']);
  });
  it('deletes every named key and leaves foreign ones alone', () => {
    for (const key of STORED_ITEMS.filter(item => item.place === 'browser').flatMap(item => item.keys)) { localStorage.setItem(key.replace('*', '.v2.x'), '1'); }
    localStorage.setItem('other-app', '1'); clearStoredData(); expect(kept()).toEqual(['other-app']);
  });
});
