import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, defer, filter, map, merge, of, retry, shareReplay, switchMap, takeWhile, timeout, timer } from 'rxjs';
import { agoText } from '@app/universe/time-ago';

/**
 * Collections, tokens and artwork from the Universe hub, read through this
 * origin's `/hub` proxy (see scripts/universe/gateway.mjs). Every read is
 * memoised for the session and fails soft: a failed read emits `null` so a
 * page can show a retry state instead of breaking.
 */

const HUB = '/hub';
const READ_TIMEOUT_MS = 25_000;
/** How long the ranked list waits for slow floor batches before it shows. */
const FLOOR_WAIT_MS = 6_000;

export interface HubCollection {
  readonly slug: string;
  readonly name: string;
  readonly image: string | null;
  readonly items: number;
  readonly verified: boolean;
  readonly featured: boolean;
  readonly protocol: string;
}

export interface HubFloor {
  readonly slug: string;
  readonly floor: number | null;
  readonly listed: number | null;
  readonly change7d: number | null;
  readonly change30d: number | null;
  /** How old the numbers are, e.g. "9 days ago". Null while they are current. */
  readonly age: string | null;
}

/** Past this a floor is no longer today's, and a change that ends on it misleads. */
export const FLOOR_CURRENT_MS = 24 * 3_600_000;

/** The age of a floor that is no longer current, else null. */
export function floorAge(timestamp: unknown, now = Date.now()): string | null {
  const at = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN;
  const old = now - at;
  return old > FLOOR_CURRENT_MS ? agoText(Math.floor(old / 86_400_000), 'days') : null;
}

export interface HubCollectionDetail extends HubCollection {
  readonly description: string | null;
  readonly creator: string | null;
  readonly website: string | null;
  readonly inscriptionMin: number | null;
  readonly inscriptionMax: number | null;
}

export interface HubItem {
  readonly inscriptionId: string;
  /** The item's own name, e.g. "NodeMonkes #5089", when the collection names it. */
  readonly name: string | null;
  readonly number: number | null;
  readonly image: string;
  readonly price: number | null;
  readonly contentType: string | null;
}

/** A collection with its market floor, when one is known. */
export interface RankedCollection extends HubCollection {
  readonly floor: HubFloor | null;
}

export type TokenKind = 'runes' | 'alkanes' | 'op20';

export interface HubToken {
  readonly kind: TokenKind;
  readonly id: string;
  readonly name: string;
  readonly symbol: string | null;
  readonly image: string | null;
  /** Price of one unit in sats, when traded. */
  readonly price: number | null;
  /** Traded volume in sats over the reported period. */
  readonly volume: number | null;
  readonly holders: number | null;
  readonly trades: number | null;
  readonly change: number | null;
  readonly progress: number | null;
  readonly link: string;
  readonly external: boolean;
}

/** Twelve hues used to give a token without artwork a distinct, stable orb. */
const ORB_HUES = [328, 280, 18, 160, 200, 45, 350, 250, 120, 190, 300, 30];
export function orbHue(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {h = (h * 31 + seed.charCodeAt(i)) >>> 0;}
  return ORB_HUES[h % ORB_HUES.length];
}

/**
 * Collections whose catalog image is a flat colour tile: the protocol's own
 * mark reads better and is the image the community itself uses.
 */
const COLLECTION_ART: Readonly<Record<string, string>> = {
  bitmap: '/resources/universe/protocols/bitmap.png',
};

function hubPath(path: string | null | undefined): string | null {
  if (!path) {return null;}
  if (path.startsWith('/collection-media/') || path.startsWith('/universe-media/') || path.startsWith('/ordinals/')) {
    return HUB + path;
  }
  if (path.startsWith('https://cdn.idclub.io/alkanes/')) {
    return '/hub-ext/idclub' + path.slice('https://cdn.idclub.io'.length);
  }
  if (path.startsWith('https://bitcoinuniverse.io/img/op20/')) {
    return '/hub-site' + path.slice('https://bitcoinuniverse.io'.length);
  }
  return null;
}

function num(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Inscription artwork served from the Universe Ord authority. */
export function inscriptionArt(inscriptionId: string): string {
  return `${HUB}/ordinals/content/${inscriptionId}`;
}

/**
 * A rune's picture, read from its etching by our own node: the transaction's
 * first inscription when that is an image. The market list names only the
 * etching, and not every etching has a picture, so the server decides.
 */
export function etchingArt(etchingTxid: string | null | undefined): string | null {
  const txid = etchingTxid?.trim() || '';
  return /^[0-9a-f]{64}$/.test(txid) && !/^0+$/.test(txid) ? `/api/v1/art/etching/${txid}` : null;
}

/** Fewer pieces than this and a collection's floor says little about it. */
const SMALL_COLLECTION = 100;

@Injectable({ providedIn: 'root' })
export class UniverseHubService {
  private readonly cache = new Map<string, Observable<unknown>>();
  private rankedRead: Observable<RankedCollection[] | null> | null = null;

  constructor(private http: HttpClient) {}

  private read<T, R>(key: string, url: string, project: (body: T) => R): Observable<R | null> {
    const hit = this.cache.get(key) as Observable<R | null> | undefined;
    if (hit) {return hit;}
    const request = this.http.get<T>(url).pipe(
      timeout(READ_TIMEOUT_MS),
      // Upstream caches can be cold on the first read; one quiet retry saves a visible error.
      retry({ count: 1, delay: 1200 }),
      map(project),
      catchError(() => {
        this.cache.delete(key);
        return of(null);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.cache.set(key, request);
    return request;
  }

  /** Drops a memoised read so a Try again reaches the network. */
  forget(prefix: string): void {
    for (const key of Array.from(this.cache.keys())) {
      if (key.startsWith(prefix)) {this.cache.delete(key);}
    }
    if ('collections'.startsWith(prefix) || prefix.startsWith('floors')) {this.rankedRead = null;}
  }

  collections$(): Observable<HubCollection[] | null> {
    return this.read<any, HubCollection[]>('collections', `${HUB}/collection-cache/catalog/ordinals`, body => {
      const rows: any[] = body?.data?.collections || [];
      return rows
        .filter(row => row && row.slug && row.name && row.state !== 'hidden')
        .map(row => ({
          slug: String(row.slug),
          name: String(row.name).trim(),
          image: COLLECTION_ART[String(row.slug)] || hubPath(row.imageUrl),
          items: num(row.totalItems) || 0,
          verified: !!row.verified,
          featured: !!row.featured,
          protocol: row.assetProtocol || 'ordinal',
        }));
    });
  }

  floors$(slugs: readonly string[]): Observable<Map<string, HubFloor> | null> {
    const list = Array.from(new Set(slugs)).slice(0, 60);
    if (!list.length) {return of(new Map());}
    const key = 'floors:' + list.join(',');
    const url = `${HUB}/satflow/collection-stats/floors?type=ordinals&slugs=${encodeURIComponent(list.join(','))}`;
    return this.read<any, Map<string, HubFloor>>(key, url, body => {
      const out = new Map<string, HubFloor>();
      for (const row of body?.data || []) {
        const age = floorAge(row.timestamp);
        out.set(row.slug, {
          slug: row.slug,
          floor: num(row.floor),
          listed: num(row.listedCount),
          change7d: age ? null : num(row.sevenDayChange),
          change30d: age ? null : num(row.thirtyDayChange),
          age,
        });
      }
      return out;
    });
  }

  /**
   * Every collection with its floor, artwork first, then by market size
   * (floor times supply), so the best known communities lead.
   */
  ranked$(): Observable<RankedCollection[] | null> {
    if (!this.rankedRead) {
      this.rankedRead = this.collections$().pipe(
        switchMap(list => {
          if (!list) {return of(null);}
          const batches: string[][] = [];
          let current: string[] = [];
          let length = 0;
          for (const c of list) {
            if (current.length && (length + c.slug.length + 3 > 420 || current.length >= 40)) {
              batches.push(current);
              current = [];
              length = 0;
            }
            current.push(c.slug);
            length += c.slug.length + 3;
          }
          if (current.length) {batches.push(current);}
          // Floors arrive in batches. The list waits for all of them, but no
          // longer than FLOOR_WAIT_MS: after that it shows what it has and
          // updates as each slow batch lands.
          return defer(() => {
            const got: (Map<string, HubFloor> | null | undefined)[] = batches.map(() => undefined);
            let late = false;
            const settled = () => got.every(g => g !== undefined);
            return merge(
              ...batches.map((b, i) => this.floors$(b).pipe(map(m => { got[i] = m; }))),
              timer(FLOOR_WAIT_MS).pipe(map(() => { late = true; })),
            ).pipe(
              filter(() => late || settled()),
              map(() => {
                const floors = new Map<string, HubFloor>();
                for (const m of got) {m?.forEach((v, k) => floors.set(k, v));}
                const size = (c: RankedCollection) => (c.floor?.floor || 0) * Math.max(c.items, 1);
                // In a tiny set one hopeful listing is the floor, so tiny sets never lead.
                const small = (c: RankedCollection) => Number(c.items < SMALL_COLLECTION);
                return list
                  .map(c => ({ ...c, floor: floors.get(c.slug) || null }))
                  .sort((a, b) => (Number(!!b.image) - Number(!!a.image)) || (small(a) - small(b)) || (size(b) - size(a)) || a.name.localeCompare(b.name));
              }),
              takeWhile(() => !settled(), true),
            );
          });
        }),
        catchError(() => of(null)),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
    }
    return this.rankedRead.pipe(map(rows => {
      if (!rows) {this.rankedRead = null;}
      return rows;
    }));
  }

  collection$(slug: string): Observable<HubCollectionDetail | null> {
    return this.read<any, HubCollectionDetail>('collection:' + slug,
      `${HUB}/collection-cache/collections/${encodeURIComponent(slug)}`, body => {
        const row = body?.data;
        if (!row) {throw new Error('missing');}
        const website = typeof row.website_url === 'string' && /^https:\/\//.test(row.website_url) ? row.website_url : null;
        return {
          slug: row.slug,
          name: String(row.name || row.slug).trim(),
          image: COLLECTION_ART[String(row.slug)] || hubPath(row.image_url),
          items: num(row.total_items) || 0,
          verified: !!row.verified,
          featured: !!row.featured,
          protocol: row.asset_protocol || 'ordinal',
          description: row.description || null,
          creator: row.creator || null,
          website,
          inscriptionMin: num(row.inscription_min),
          inscriptionMax: num(row.inscription_max),
        };
      });
  }

  items$(slug: string, limit = 48): Observable<HubItem[] | null> {
    return this.read<any, HubItem[]>(`items:${slug}:${limit}`,
      `${HUB}/collection-cache/collections/${encodeURIComponent(slug)}/market-items?limit=${limit}&listingStatus=all&sort=price&sortDirection=asc`,
      body => {
        const rows: any[] = body?.items || body?.data || [];
        const seen = new Set<string>();
        const out: HubItem[] = [];
        for (const row of rows) {
          const id: string = row.inscriptionId || row.inscription_id || row.listingData?.ask?.inscriptionId;
          if (!id || seen.has(id) || !/^[0-9a-f]{64}i\d+$/.test(id)) {continue;}
          seen.add(id);
          const display = hubPath(row.universe?.displayUrl);
          out.push({
            inscriptionId: id,
            name: typeof (row.name || row.collectionItemName) === 'string' ? String(row.name || row.collectionItemName).trim() || null : null,
            number: num(row.inscriptionNumber ?? row.inscription_number ?? row.listingData?.ask?.inscriptionNumber),
            image: display || inscriptionArt(id),
            price: num(row.price ?? row.listingData?.price),
            contentType: row.universe?.contentType || row.listingData?.ask?.inscriptionContentType || null,
          });
        }
        return out;
      });
  }

  runes$(): Observable<HubToken[] | null> {
    return this.read<any, HubToken[]>('runes', `${HUB}/runes/market?duration=7d`, body => {
      const rows: any[] = body?.data || [];
      return rows.map(row => ({
        kind: 'runes' as const,
        id: String(row.runeId),
        name: String(row.name || row.ticker),
        symbol: row.symbol || null,
        image: etchingArt(row.etchingTxid),
        price: num(row.floorSats),
        volume: num(row.volumeSats),
        holders: num(row.holders),
        trades: num(row.trades),
        change: num(row.changePercent ?? row.priceChange),
        progress: null,
        // Plain: the router encodes it. Encoded here as well, every rune opened as "not a rune".
        link: '/rune/' + String(row.runeId),
        external: false,
      }));
    });
  }

  alkanes$(): Observable<HubToken[] | null> {
    return this.read<any, HubToken[]>('alkanes',
      `${HUB}/alkanes/trade?page=1&limit=60&query=&order=trades&direction=desc&duration=all`, body => {
        const rows: any[] = body?.data || [];
        return rows.filter(row => row?.id && row?.name).map(row => ({
          kind: 'alkanes' as const,
          id: String(row.id),
          name: String(row.name),
          symbol: row.symbol && row.symbol !== row.name ? String(row.symbol) : null,
          image: hubPath(row.image),
          price: num(row.floorPrice ?? row.price),
          volume: num(row.totalTradingVolume ?? row.volume),
          holders: num(row.holders),
          trades: num(row.totalTradingCount ?? row.trades),
          change: num(row.priceChange30d ?? row.changePercent),
          progress: null,
          link: 'https://bitcoinuniverse.io/trade/alkanes/' + encodeURIComponent(String(row.id)),
          external: true,
        }));
      });
  }

  op20$(): Observable<HubToken[] | null> {
    return this.read<any, HubToken[]>('op20',
      `${HUB}/op20/indexer?tick=&status=all&limit=60&offset=1&orderBy=0&orderDir=DESC`, body => {
        const rows: any[] = body?.data || [];
        return rows.filter(row => row?.ticker).map(row => {
          const supply = num(row.supply);
          const minted = num(row.mintedAmount);
          return {
            kind: 'op20' as const,
            id: String(row.ticker),
            name: String(row.ticker),
            symbol: null,
            image: hubPath(row.img),
            price: null,
            volume: null,
            holders: num(row.holders),
            trades: null,
            change: null,
            progress: supply && minted !== null ? Math.min(1, minted / supply) : num(row.progress),
            link: 'https://bitcoinuniverse.io/trade/op_return/' + encodeURIComponent(String(row.ticker)),
            external: true,
          };
        });
      });
  }

  tokens$(kind: TokenKind): Observable<HubToken[] | null> {
    return kind === 'runes' ? this.runes$() : kind === 'alkanes' ? this.alkanes$() : this.op20$();
  }

  btcUsd$(): Observable<number | null> {
    return this.read<any, number>('prices', `${HUB}/market/prices`, body => {
      const value = num(body?.btcUsd);
      if (value === null) {throw new Error('missing');}
      return value;
    });
  }
}

/** Sats as a short BTC string: 0.0272, 1.28, 12.4. */
export function formatBtc(sats: number | null | undefined): string {
  if (sats === null || sats === undefined || !Number.isFinite(sats)) {return '?';}
  const btc = sats / 1e8;
  if (btc === 0) {return '0';}
  if (btc >= 100) {return btc.toFixed(0);}
  if (btc >= 1) {return btc.toFixed(2);}
  if (btc >= 0.01) {return btc.toFixed(4);}
  return btc.toPrecision(2);
}

/** Compact count: 1.2k, 34k, 1.1M. */
export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {return '?';}
  if (value >= 1e9) {return (value / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';}
  if (value >= 1e6) {return (value / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';}
  if (value >= 1e4) {return Math.round(value / 1e3) + 'k';}
  if (value >= 1e3) {return (value / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';}
  return String(Math.round(value));
}

/**
 * Sats as a short unit price: 51k sats, 2.25 sats, 0.63 sats. A price too
 * small to show at two decimals reads "<0.01 sats" rather than a false zero,
 * and a price nobody gave us reads "Not known".
 */
export function formatSats(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {return 'Not known';}
  if (value < 0.01) {return '<0.01 sats';}
  if (value >= 1e8) {return formatBtc(value) + ' BTC';}
  if (value >= 1000) {return formatCount(value) + ' sats';}
  if (value >= 10) {return Math.round(value) + ' sats';}
  return (Math.round(value * 100) / 100) + ' sats';
}
