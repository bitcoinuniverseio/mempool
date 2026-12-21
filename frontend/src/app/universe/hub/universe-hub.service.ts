import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, defer, filter, map, merge, of, retry, shareReplay, switchMap, takeWhile, timeout, timer } from 'rxjs';
import {
  CollectionAttribute,
  CollectionHealth,
  CollectionTraitType,
  CollectionTraitValue,
  extractItemAttributes,
  normalizeTraitKey,
  sanitizeMetadataText,
  sanitizeMetadataUrl,
} from './collection-metadata';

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
  readonly items: number | null;
  readonly verified: boolean;
  readonly featured: boolean;
  readonly protocol: string | null;
}

export interface HubFloor {
  readonly slug: string;
  readonly floor: number | null;
  readonly listed: number | null;
  readonly change7d: number | null;
  readonly change30d: number | null;
}

export interface HubCollectionDetail extends HubCollection {
  readonly description: string | null;
  readonly creator: string | null;
  readonly website: string | null;
  readonly inscriptionMin: number | null;
  readonly inscriptionMax: number | null;
  readonly pending: boolean;
  readonly status: string;
  readonly source: string | null;
  readonly network: string | null;
  readonly inventoryRevision: string | null;
  readonly syncedAt: string | null;
}

export interface HubItemsPage {
  readonly items: readonly HubItem[];
  readonly nextCursor: string | null;
  readonly generationId: string | null;
  readonly traitIndexGeneration: string | null;
}

export interface HubTraitsResponse {
  readonly traits: readonly CollectionTraitType[];
  readonly nextCursor: string | null;
  readonly health: CollectionHealth | null;
}

export interface HubItem {
  readonly itemKey: string;
  readonly inscriptionId: string | null;
  readonly protocol: string | null;
  /** The item's own name, e.g. "NodeMonkes #5089", when the collection names it. */
  readonly name: string | null;
  readonly number: number | null;
  readonly image: string | null;
  readonly price: number | null;
  readonly contentType: string | null;
  readonly generationId: string | null;
  readonly rarityRank: number | null;
  readonly rarityScore: number | null;
  readonly attributes: readonly CollectionAttribute[];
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
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') {return null;}
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function protocolValue(value: unknown): string | null {
  if (typeof value !== 'string') {return null;}
  const trimmed = sanitizeMetadataText(value).trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function safeText(value: unknown): string | null {
  if (typeof value !== 'string') {return null;}
  const clean = sanitizeMetadataText(value).trim();
  return clean.length > 0 ? clean : null;
}

/** Inscription artwork served from the Universe Ord authority. */
export function inscriptionArt(inscriptionId: string): string {
  return `${HUB}/ordinals/content/${inscriptionId}`;
}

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

  collections$(protocolCatalog = 'ordinals'): Observable<HubCollection[] | null> {
    const safeCatalog = /^[a-z0-9_-]{1,32}$/.test(protocolCatalog) ? protocolCatalog : 'ordinals';
    return this.read<any, HubCollection[]>(`collections:${safeCatalog}`, `${HUB}/collection-cache/catalog/${safeCatalog}`, body => {
      const rows: any[] = body?.data?.collections || [];
      return rows
        .filter(row => row && row.slug && row.name && row.state !== 'hidden')
        .map(row => ({
          slug: String(row.slug),
          name: sanitizeMetadataText(String(row.name)).trim(),
          image: COLLECTION_ART[String(row.slug)] || hubPath(row.imageUrl),
          items: num(row.totalItems ?? row.total_items),
          verified: !!row.verified,
          featured: !!row.featured,
          protocol: protocolValue(row.assetProtocol ?? row.asset_protocol ?? row.collection_type),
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
        out.set(row.slug, {
          slug: row.slug,
          floor: num(row.floor),
          listed: num(row.listedCount),
          change7d: num(row.sevenDayChange),
          change30d: num(row.thirtyDayChange),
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
                const size = (c: RankedCollection) => (c.floor?.floor || 0) * Math.max(c.items ?? 0, 1);
                return list
                  .map(c => ({ ...c, floor: floors.get(c.slug) || null }))
                  .sort((a, b) => (Number(!!b.image) - Number(!!a.image)) || (size(b) - size(a)) || a.name.localeCompare(b.name));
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
        const topStatus = safeText(body?.status ?? row?.status ?? row?.publication_status);
        const isPending = topStatus === 'pending' || (row && !safeText(row.slug) && !safeText(row.collection_id) && topStatus === 'pending');
        if (!row && !isPending) {throw new Error('missing');}
        const effectiveSlug = safeText(row?.slug) || safeText(row?.collection_id) || slug;
        const website = sanitizeMetadataUrl(row?.website_url ?? row?.websiteUrl);
        return {
          slug: effectiveSlug,
          name: safeText(row?.name) || effectiveSlug,
          image: COLLECTION_ART[effectiveSlug] || hubPath(row?.image_url ?? row?.imageUrl),
          items: num(row?.total_items ?? row?.totalItems),
          verified: !!row?.verified,
          featured: !!row?.featured,
          protocol: protocolValue(row?.asset_protocol ?? row?.assetProtocol ?? row?.collection_type),
          description: safeText(row?.description),
          creator: safeText(row?.creator),
          website,
          inscriptionMin: num(row?.inscription_min ?? row?.inscriptionMin),
          inscriptionMax: num(row?.inscription_max ?? row?.inscriptionMax),
          pending: isPending,
          status: topStatus || 'ready',
          source: safeText(row?.source),
          network: safeText(row?.network),
          inventoryRevision: row?.inventory_revision !== null && row?.inventory_revision !== undefined ? String(row.inventory_revision) : null,
          syncedAt: safeText(row?.synced_at ?? row?.syncedAt),
        };
      });
  }

  traits$(slug: string): Observable<HubTraitsResponse | null> {
    return this.read<any, HubTraitsResponse>('traits:' + slug,
      `${HUB}/collection-cache/collections/${encodeURIComponent(slug)}/traits`, body => {
        const rawTraits: any[] = Array.isArray(body?.data) ? body.data : [];
        const traits: CollectionTraitType[] = rawTraits
          .filter(t => t && (t.id || t.key))
          .map(t => {
            const key = safeText(t.key) || String(t.id);
            const rawVals: any[] = Array.isArray(t.values) ? t.values : [];
            const values: CollectionTraitValue[] = rawVals
              .filter(v => v && (v.id !== undefined || v.value !== undefined))
              .map(v => ({
                id: String(v.id ?? v.normalized ?? v.value),
                value: v.value === null ? 'null' : sanitizeMetadataText(String(v.value)),
                normalized: normalizeTraitKey(String(v.normalized ?? v.value ?? '')),
                totalCount: num(v.totalCount ?? v.total_count ?? v.count),
                matchingCount: num(v.matchingCount ?? v.matching_count),
                supplyPercentage: num(v.supplyPercentage ?? v.supply_percentage),
              }));
            return {
              id: String(t.id ?? normalizeTraitKey(key)),
              key,
              normalized: normalizeTraitKey(String(t.normalized ?? key)),
              valueCount: num(t.valueCount ?? t.value_count),
              values,
            };
          });
        const h = body?.health;
        const health: CollectionHealth | null = h && typeof h === 'object' ? {
          collectionId: safeText(h.collectionId) || slug,
          status: safeText(h.status) || 'unknown',
          generationId: safeText(h.generationId),
          supply: num(h.supply),
          catalogSupply: num(h.catalogSupply ?? h.catalog_supply),
          metadataCoverage: num(h.metadataCoverage),
          traitCoverage: num(h.traitCoverage),
          processedCount: num(h.processedCount ?? h.processed),
          missingCount: num(h.missingCount ?? h.missing),
          excludedCount: num(h.excludedCount ?? h.excluded),
          disputedCount: num(h.disputedCount ?? h.disputed),
          inventoryRevision: h.inventoryRevision !== undefined && h.inventoryRevision !== null ? String(h.inventoryRevision) : null,
          observedAt: safeText(h.observedAt ?? h.updatedAt),
          source: safeText(h.source),
          network: safeText(h.network),
        } : null;
        return {
          traits,
          nextCursor: safeText(body?.nextCursor),
          health,
        };
      });
  }

  traitValues$(slug: string, traitId: string): Observable<CollectionTraitValue[] | null> {
    return this.read<any, CollectionTraitValue[]>(`trait-values:${slug}:${traitId}`,
      `${HUB}/collection-cache/collections/${encodeURIComponent(slug)}/traits/${encodeURIComponent(traitId)}/values`, body => {
        const rows: any[] = Array.isArray(body?.data) ? body.data : [];
        return rows
          .filter(v => v && (v.id !== undefined || v.value !== undefined))
          .map(v => ({
            id: String(v.id ?? v.normalized ?? v.value),
            value: v.value === null ? 'null' : sanitizeMetadataText(String(v.value)),
            normalized: normalizeTraitKey(String(v.normalized ?? v.value ?? '')),
            totalCount: num(v.totalCount ?? v.total_count ?? v.count),
            matchingCount: num(v.matchingCount ?? v.matching_count),
            supplyPercentage: num(v.supplyPercentage ?? v.supply_percentage),
          }));
      });
  }

  itemsPage$(slug: string, limit = 48, cursor?: string | null): Observable<HubItemsPage | null> {
    const cursorPart = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    return this.read<any, HubItemsPage>(`items-page:${slug}:${limit}:${cursor || ''}`,
      `${HUB}/collection-cache/collections/${encodeURIComponent(slug)}/market-items?limit=${limit}&listingStatus=all&sort=price&sortDirection=asc${cursorPart}`,
      body => {
        const rows: any[] = body?.items || body?.data || [];
        const seen = new Set<string>();
        const out: HubItem[] = [];
        const pageGenerationId = safeText(body?.generationId ?? body?.generation_id ?? body?.health?.generationId);
        const traitIndexGeneration = safeText(body?.traitIndexGeneration ?? body?.trait_index_generation ?? body?.health?.traitIndexGeneration);
        for (const row of rows) {
          if (!row || typeof row !== 'object') {continue;}
          const rawInscriptionId = safeText(row.inscriptionId ?? row.inscription_id ?? row.listingData?.ask?.inscriptionId);
          const validInscriptionId = rawInscriptionId && /^[0-9a-f]{64}i\d+$/.test(rawInscriptionId) ? rawInscriptionId : null;
          const nativeKey = validInscriptionId
            || safeText(row.itemId ?? row.item_id ?? row.assetId ?? row.asset_id ?? row.tokenId ?? row.token_id)
            || (row.id !== null && row.id !== undefined ? String(row.id).trim() : null);
          if (!nativeKey) {continue;}
          const protocol = protocolValue(row.protocol ?? row.assetProtocol ?? row.asset_protocol);
          const dedupeKey = `${protocol ?? 'unknown'}:${nativeKey}`;
          if (seen.has(dedupeKey)) {continue;}
          seen.add(dedupeKey);
          const display = hubPath(row.universe?.displayUrl ?? row.imageUrl ?? row.image_url);
          out.push({
            itemKey: nativeKey,
            inscriptionId: validInscriptionId,
            protocol,
            name: safeText(row.name ?? row.collectionItemName ?? row.meta?.name),
            number: num(row.inscriptionNumber ?? row.inscription_number ?? row.listingData?.ask?.inscriptionNumber),
            image: display || (validInscriptionId ? inscriptionArt(validInscriptionId) : null),
            price: num(row.price ?? row.listingData?.price),
            contentType: safeText(row.universe?.contentType ?? row.listingData?.ask?.inscriptionContentType ?? row.contentType),
            generationId: safeText(row.generationId ?? row.generation_id ?? pageGenerationId),
            rarityRank: num(row.rarityRank ?? row.rarity_rank ?? row.rarity?.rank),
            rarityScore: num(row.rarityScore ?? row.rarity_score ?? row.rarity?.score),
            attributes: extractItemAttributes(row),
          });
        }
        const rawNextCursor = body?.nextCursor ?? body?.next_cursor ?? body?.pagination?.nextCursor ?? null;
        const nextCursor = typeof rawNextCursor === 'string' && rawNextCursor.trim().length > 0 ? rawNextCursor.trim() : null;
        return {
          items: out,
          nextCursor,
          generationId: pageGenerationId,
          traitIndexGeneration,
        };
      });
  }

  items$(slug: string, limit = 48, cursor?: string | null): Observable<HubItem[] | null> {
    return this.itemsPage$(slug, limit, cursor).pipe(
      map(page => (page ? [...page.items] : null)),
    );
  }

  runes$(): Observable<HubToken[] | null> {
    return this.read<any, HubToken[]>('runes', `${HUB}/runes/market?duration=7d`, body => {
      const rows: any[] = body?.data || [];
      return rows.map(row => ({
        kind: 'runes' as const,
        id: String(row.runeId),
        name: String(row.name || row.ticker),
        symbol: row.symbol || null,
        image: row.etchingTxid && /^[0-9a-f]{64}$/.test(row.etchingTxid) && !/^0+$/.test(row.etchingTxid) ? inscriptionArt(row.etchingTxid + 'i0') : null,
        price: num(row.floorSats),
        volume: num(row.volumeSats),
        holders: num(row.holders),
        trades: num(row.trades),
        change: num(row.changePercent ?? row.priceChange),
        progress: null,
        link: '/rune/' + encodeURIComponent(String(row.runeId)),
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
            link: 'https://bitcoinuniverse.io/index/op20?tick=' + encodeURIComponent(String(row.ticker)),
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
  if (sats === null || sats === undefined || !Number.isFinite(sats)) {return '–';}
  const btc = sats / 1e8;
  if (btc === 0) {return '0';}
  if (btc >= 100) {return btc.toFixed(0);}
  if (btc >= 1) {return btc.toFixed(2);}
  if (btc >= 0.01) {return btc.toFixed(4);}
  return btc.toPrecision(2);
}

/** Compact count: 1.2k, 34k, 1.1M. */
export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {return '–';}
  if (value >= 1e9) {return (value / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';}
  if (value >= 1e6) {return (value / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';}
  if (value >= 1e4) {return Math.round(value / 1e3) + 'k';}
  if (value >= 1e3) {return (value / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';}
  return String(Math.round(value));
}

/**
 * Sats as a short unit price: 51k sats, 2.25 sats, 0.63 sats. A price too
 * small to show at two decimals reads "<0.01 sats" rather than a false zero,
 * and no price at all reads as a dash.
 */
export function formatSats(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {return '–';}
  if (value < 0.01) {return '<0.01 sats';}
  if (value >= 1e8) {return formatBtc(value) + ' BTC';}
  if (value >= 1000) {return formatCount(value) + ' sats';}
  if (value >= 10) {return Math.round(value) + ' sats';}
  return (Math.round(value * 100) / 100) + ' sats';
}
