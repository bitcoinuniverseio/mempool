import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, retry, shareReplay, startWith, timer } from 'rxjs';

export type ShowcaseChain = 'zcash' | 'dogecoin';

export interface ShowcaseCollection {
  readonly id: string;
  readonly name: string;
  readonly image: string | null;
  readonly supply: number | null;
  readonly minted?: number | null;
  readonly progress?: number | null;
  readonly owners?: number | null;
  readonly floor?: number | null;
  readonly volume?: number | null;
  readonly volume30d?: number | null;
  readonly change7d?: number | null;
  readonly protocol: string;
  readonly website: string | null;
  readonly x: string | null;
  readonly market?: string | null;
  readonly description?: string | null;
}

export interface ShowcaseToken {
  readonly id: string;
  readonly tick: string;
  readonly symbol?: string | null;
  readonly image?: string | null;
  readonly holders: number | null;
  readonly supply: number | null;
  readonly minted?: number | null;
  readonly progress: number | null;
  readonly price?: number | null;
  readonly change24h?: number | null;
  readonly status?: string | null;
  readonly protocol: string;
  readonly website?: string | null;
  readonly x?: string | null;
}

export interface ShowcaseArt {
  readonly id: string;
  readonly image: string;
  readonly label: string | null;
  readonly price: number | null;
  readonly height?: number | null;
  readonly number?: number | null;
  readonly at?: string | null;
}

export interface ChainShowcase {
  readonly chain: ShowcaseChain;
  readonly updatedAt: string;
  readonly source: { readonly name: string; readonly url?: string; readonly ownNode: boolean; readonly artFromOwnNode?: boolean };
  readonly stats: { readonly collections: number | null; readonly tokens: number | null; readonly runes: number | null; readonly inscriptions: number | null };
  readonly collections: ShowcaseCollection[];
  readonly tokens: ShowcaseToken[];
  readonly runes: ShowcaseToken[];
  readonly art: ShowcaseArt[];
  readonly artKind: 'newest' | 'sales';
}

/** undefined while loading, null when it failed, the showcase once read. */
export type ShowcaseReading = ChainShowcase | null | undefined;

/**
 * Reads the gateway's Zcash and Dogecoin showcases. One request per chain per
 * visit: the stage above the block cubes and the sections below them share it.
 */
@Injectable({ providedIn: 'root' })
export class ChainShowcaseService {
  private readonly cache = new Map<ShowcaseChain, Observable<ShowcaseReading>>();

  constructor(private http: HttpClient) {}

  showcase$(chain: ShowcaseChain): Observable<ShowcaseReading> {
    let hit = this.cache.get(chain);
    if (!hit) {
      hit = this.http.get<ChainShowcase>(`/api/v1/showcase/${chain}`).pipe(
        retry({ count: 1, delay: () => timer(1500) }),
        map(body => (body && Array.isArray(body.collections) ? body : null)),
        catchError(() => {
          this.cache.delete(chain);
          return of(null);
        }),
        startWith(undefined),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.cache.set(chain, hit);
    }
    return hit;
  }

  forget(chain: ShowcaseChain): void {
    this.cache.delete(chain);
  }
}
