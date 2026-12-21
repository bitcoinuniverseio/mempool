import { ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, catchError, combineLatest, forkJoin, map, of, shareReplay, startWith, switchMap } from 'rxjs';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { HubArtComponent } from './hub-art.component';
import { CollectionCardComponent } from './collection-card.component';
import { TokenRowComponent } from './token-row.component';
import { ArtWallComponent } from '../art/art-wall.component';
import { HUB_PROTOCOLS, HubProtocol } from './hub-protocols';
import {
  HubCollectionDetail, HubToken, RankedCollection, TokenKind, UniverseHubService,
  formatBtc, formatCount, formatSats,
} from './universe-hub.service';

interface OrbitItem {
  readonly key: string;
  readonly label: string;
  readonly image: string | null;
  readonly link: string;
  readonly logo: boolean;
  readonly tile?: 'light' | 'dark';
}

interface Community {
  readonly detail: HubCollectionDetail;
  readonly ranked: RankedCollection;
}

const TOKEN_TABS: ReadonlyArray<{ readonly kind: TokenKind; readonly label: string; readonly logo: string }> = [
  { kind: 'runes', label: 'Runes', logo: '/resources/universe/protocols/runes.png' },
  { kind: 'alkanes', label: 'Alkanes', logo: '/resources/universe/protocols/alkanes.png' },
  { kind: 'op20', label: 'OP-20', logo: '/resources/universe/protocols/op20.svg' },
];

/**
 * The home page's first screen: Bitcoin's collections, tokens, protocols and
 * communities, shown with their own artwork and live market numbers.
 */
@Component({
  selector: 'app-universe-showcase',
  standalone: true,
  imports: [CommonModule, RouterModule, HubArtComponent, CollectionCardComponent, TokenRowComponent, ArtWallComponent],
  templateUrl: './universe-showcase.component.html',
  styleUrls: ['./universe-showcase.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UniverseShowcaseComponent {
  /**
   * The home page places the block cubes straight under the first banner, so
   * it renders the showcase twice: the stage above the cubes and the
   * collection, token and protocol sections below them. Data is cached in the
   * hub service, so the two halves share one set of requests.
   */
  @Input() part: 'all' | 'stage' | 'sections' = 'all';

  @ViewChild('rail') rail?: ElementRef<HTMLElement>;

  readonly tabs = TOKEN_TABS;
  readonly protocols = HUB_PROTOCOLS;
  readonly skeleton = Array.from({ length: 5 });
  readonly rowSkeleton = Array.from({ length: 6 });

  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;
  readonly formatSats = formatSats;

  private readonly retry$ = new BehaviorSubject<number>(0);
  readonly tab$ = new BehaviorSubject<TokenKind>('runes');

  readonly collections$: Observable<RankedCollection[] | null | undefined> = this.retry$.pipe(
    switchMap(() => this.hub.ranked$().pipe(startWith(undefined))),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly top$ = this.collections$.pipe(map(list => list ? list.slice(0, 15) : list));

  readonly orbit$: Observable<{ inner: OrbitItem[]; outer: OrbitItem[] }> = this.collections$.pipe(
    map(list => {
      const inner: OrbitItem[] = this.protocols.slice(0, 8).map(p => ({
        key: 'p-' + p.id, label: p.name, image: p.logo, link: '/protocols/' + p.id, logo: true, tile: p.tile,
      }));
      const outer: OrbitItem[] = (list || []).filter(c => c.image).slice(0, 12).map(c => ({
        key: 'c-' + c.slug, label: c.name, image: c.image, link: '/collection/' + c.slug, logo: false,
      }));
      return { inner, outer };
    }),
  );

  readonly tokens$: Observable<{ kind: TokenKind; rows: HubToken[] | null | undefined }> = combineLatest([this.tab$, this.retry$]).pipe(
    switchMap(([kind]) => this.hub.tokens$(kind).pipe(
      map(rows => ({ kind, rows: rows ? rows.slice(0, 8) : rows })),
      startWith({ kind, rows: undefined }),
    )),
  );

  readonly communities$: Observable<Community[] | null | undefined> = this.collections$.pipe(
    switchMap(list => {
      if (list === undefined) {return of(undefined);}
      if (!list) {return of(null);}
      const picks = list.filter(c => c.image).slice(0, 9);
      if (!picks.length) {return of([]);}
      return forkJoin(picks.map(c => this.hub.collection$(c.slug).pipe(map(detail => detail ? { detail, ranked: c } : null)))).pipe(
        map(rows => {
          const ready = rows.filter((r): r is Community => !!r && !!r.detail.website);
          // Whole rows only: three or six cards, never an orphan.
          return ready.slice(0, ready.length >= 6 ? 6 : ready.length >= 3 ? 3 : ready.length);
        }),
        startWith(undefined),
      );
    }),
  );

  readonly protocolCount$: Observable<number | null> = this.api.getProtocols$().pipe(
    // Same count the protocol directory shows: Bitcoin protocols only.
    map(response => (response.protocols || []).filter(p => p.chain === 'bitcoin').length || null),
    catchError(() => of(null)),
  );

  constructor(private hub: UniverseHubService, private api: UniverseApiService) {}

  selectTab(kind: TokenKind): void {
    this.tab$.next(kind);
  }

  retry(): void {
    this.hub.forget('collections');
    this.hub.forget('floors');
    this.hub.forget(this.tab$.value);
    this.retry$.next(this.retry$.value + 1);
  }

  scrollRail(direction: 1 | -1): void {
    const el = this.rail?.nativeElement;
    if (!el) {return;}
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  tabLink(kind: TokenKind): Record<string, string> | null {
    return kind === 'runes' ? null : { tab: kind };
  }

  hostOf(url: string | null): string {
    if (!url) {return '';}
    try {
      return new URL(url).host.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  trackKey(_: number, item: { key: string }): string { return item.key; }
  trackSlug(_: number, item: { slug: string }): string { return item.slug; }
  trackToken(_: number, item: HubToken): string { return item.kind + item.id; }
  trackProtocol(_: number, item: HubProtocol): string { return item.id; }
  trackCommunity(_: number, item: Community): string { return item.detail.slug; }
}
