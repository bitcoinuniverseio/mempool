import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, shareReplay, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { UniverseHubService } from '@app/universe/hub/universe-hub.service';

/**
 * On-chain art read from our own node through the gateway's `/api/v1/art`
 * routes (scripts/universe/art-service.mjs): inscriptions, runestones and
 * token operations, decoded from raw blocks and transactions.
 */

export interface ArtCounts {
  readonly inscriptions: number;
  readonly images: number;
  readonly runes: number;
  /** Absent in summaries built before Alkanes were counted. */
  readonly alkanes?: number;
  readonly etchings: number;
  readonly brc20: number;
  readonly tap: number;
  readonly bitmap: number;
  readonly names: number;
  readonly text: number;
  readonly html: number;
  readonly other: number;
}

export interface ArtImage { readonly id: string; readonly type: string; readonly size: number; readonly height?: number | null }
export interface ArtEtching { readonly txid: string; readonly name: string; readonly symbol: string | null; readonly height?: number | null }
export interface ArtToken { readonly protocol: 'brc20' | 'tap'; readonly tick: string; readonly op: string; readonly count: number; readonly id: string }
export interface ArtMint { readonly id: string; readonly count: number; readonly name?: string; readonly symbol?: string | null }
export interface ArtLabel { readonly id: string; readonly protocol: string; readonly label: string; readonly height?: number | null }

export interface ArtSummary {
  readonly counts: ArtCounts;
  readonly images: readonly ArtImage[];
  readonly etchings: readonly ArtEtching[];
  readonly tokens: readonly ArtToken[];
  readonly mints: readonly ArtMint[];
  readonly labels: readonly ArtLabel[];
  readonly height?: number | null;
  readonly hash?: string;
  readonly txCount?: number;
  readonly blocks?: ReadonlyArray<{ readonly hash: string; readonly height: number; readonly txCount: number; readonly images: number }>;
}

export interface TxInscription {
  readonly id: string;
  readonly type: string | null;
  readonly kind: 'image' | 'text' | 'json' | 'html' | 'audio' | 'video' | '3d' | 'delegate' | 'other';
  readonly size: number;
  readonly protocol?: string;
  readonly op?: string;
  readonly tick?: string;
  readonly amt?: string;
  readonly label?: string;
  readonly text?: string;
  readonly delegate?: string;
}

export interface TxArt {
  readonly txid: string;
  readonly inscriptions: readonly TxInscription[];
  readonly rune: { readonly kind: 'etch' | 'mint' | 'runestone'; readonly name?: string; readonly symbol?: string; readonly mint?: string; readonly id?: string } | null;
}

/** A rune id joined to its market name, symbol and art when the hub knows it. */
export interface NamedMint extends ArtMint {
  readonly name: string;
  readonly symbol: string | null;
  readonly image: string | null;
}

const READ_TIMEOUT_MS = 30_000;

/**
 * Long rune names (reserved names are 27 letters, mostly A) keep their start
 * and their distinctive end: AAA…BDVZBWFUCQWK.
 */
export function shortRuneName(name: string, max = 18): string {
  const letters = [...name];
  if (letters.length <= max) {return name;}
  return letters.slice(0, 3).join('') + '…' + letters.slice(-(max - 4)).join('');
}

/** Runes the market list leaves out but everyone knows by name. */
const KNOWN_RUNES: Readonly<Record<string, { name: string; symbol: string }>> = {
  '1:0': { name: 'UNCOMMON•GOODS', symbol: '⧉' },
};

export function artContentUrl(id: string): string {
  return `/api/v1/art/content/${id}`;
}

export function compactCount(n: number): string {
  if (n >= 1_000_000) {return (n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M';}
  if (n >= 10_000) {return Math.round(n / 1000) + 'k';}
  if (n >= 1_000) {return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';}
  return String(n);
}

@Injectable({ providedIn: 'root' })
export class OnchainArtService {
  private recentRead: Observable<ArtSummary | null> | null = null;
  private recentAt = 0;

  constructor(private http: HttpClient, private state: StateService, private hub: UniverseHubService) {}

  /** Art is decoded from Bitcoin mainnet only. */
  get available(): boolean {
    return !this.state.network;
  }

  recent$(): Observable<ArtSummary | null> {
    if (!this.recentRead || Date.now() - this.recentAt > 60_000) {
      this.recentAt = Date.now();
      this.recentRead = this.get<ArtSummary>('/api/v1/art/recent').pipe(shareReplay({ bufferSize: 1, refCount: false }));
    }
    return this.recentRead;
  }

  block$(hash: string): Observable<ArtSummary | null> {
    return this.get<ArtSummary>(`/api/v1/art/block/${hash}`);
  }

  tx$(txid: string): Observable<TxArt | null> {
    return this.get<TxArt>(`/api/v1/art/tx/${txid}`);
  }

  /** Rune mints with names, symbols and art from the hub's rune list; unknown ids keep their id. */
  namedMints$(mints: readonly ArtMint[]): Observable<NamedMint[]> {
    if (!mints.length) {return of([]);}
    return this.hub.tokens$('runes').pipe(
      map(rows => {
        const byId = new Map((rows || []).map(r => [r.id, r]));
        return mints.map(m => {
          const known = byId.get(m.id);
          const fixed = KNOWN_RUNES[m.id];
          return { ...m, name: m.name || known?.name || fixed?.name || `Rune ${m.id}`, symbol: m.symbol || known?.symbol || fixed?.symbol || null, image: known?.image || null };
        });
      }),
      catchError(() => of(mints.map(m => ({ ...m, name: m.name || KNOWN_RUNES[m.id]?.name || `Rune ${m.id}`, symbol: m.symbol || KNOWN_RUNES[m.id]?.symbol || null, image: null })))),
    );
  }

  private get<T>(url: string): Observable<T | null> {
    if (!this.available) {return of(null);}
    return this.http.get<T>(url).pipe(
      timeout(READ_TIMEOUT_MS),
      catchError(() => of(null)),
    );
  }
}

/**
 * Largest pieces first, but one transaction often carries a whole batch of
 * near-identical pieces. Each transaction shows at most two before any other
 * transaction's piece, so a single batch cannot fill the wall; the rest follow.
 */
export function mixImages(images: readonly ArtImage[], perTx = 2): ArtImage[] {
  const bySize = [...images].sort((a, b) => b.size - a.size);
  const seen = new Map<string, number>();
  const first: ArtImage[] = [];
  const rest: ArtImage[] = [];
  for (const image of bySize) {
    const tx = image.id.replace(/i\d+$/, '');
    const count = seen.get(tx) ?? 0;
    seen.set(tx, count + 1);
    (count < perTx ? first : rest).push(image);
  }
  return [...first, ...rest];
}

/** One pill per name: a bitmap or name inscribed twice in the window shows once. */
export function uniqueLabels<T extends { label: string }>(labels: readonly T[]): T[] {
  const seen = new Set<string>();
  return labels.filter(l => !seen.has(l.label) && !!seen.add(l.label));
}
