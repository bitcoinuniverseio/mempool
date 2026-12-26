import { ChangeDetectionStrategy, Component, ElementRef, Input, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, catchError, combineLatest, map, of, shareReplay, startWith, switchMap } from 'rxjs';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { HubArtComponent } from './hub-art.component';
import { CollectionCardComponent } from './collection-card.component';
import { TokenRowComponent } from './token-row.component';
import { ArtWallComponent } from '../art/art-wall.component';
import { HUB_PROTOCOLS, HubProtocol } from './hub-protocols';
import {
  HubToken, RankedCollection, TokenKind, UniverseHubService,
} from './universe-hub.service';

interface OrbitItem {
  readonly key: string;
  readonly label: string;
  readonly image: string | null;
  readonly link: string;
  readonly logo: boolean;
  readonly tile?: 'light' | 'dark';
}

const TOKEN_TABS: ReadonlyArray<{ readonly kind: TokenKind; readonly label: string; readonly logo: string }> = [
  { kind: 'runes', label: 'Runes', logo: '/resources/universe/protocols/runes.png' },
  { kind: 'alkanes', label: 'Alkanes', logo: '/resources/universe/protocols/alkanes.png' },
  { kind: 'op20', label: 'OP-20', logo: '/resources/universe/protocols/op20.svg' },
];

const TOKEN_ROWS = 8;

/**
 * The home page's first screen: Bitcoin's collections, tokens and
 * protocols, shown with their own artwork and live market numbers.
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
  /** As many as the rows that come, so the list keeps its height. */
  readonly rowSkeleton = Array.from({ length: TOKEN_ROWS });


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
      map(rows => ({ kind, rows: rows ? rows.slice(0, TOKEN_ROWS) : rows })),
      startWith({ kind, rows: undefined }),
    )),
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

  /** Free lines under a short list where it has two columns. */
  wideRoom(rows: number): number { return Math.ceil(TOKEN_ROWS / 2) - Math.ceil(rows / 2); }

  tabLink(kind: TokenKind): Record<string, string> | null {
    return kind === 'runes' ? null : { tab: kind };
  }

  trackKey(_: number, item: { key: string }): string { return item.key; }
  trackSlug(_: number, item: { slug: string }): string { return item.slug; }
  trackToken(_: number, item: HubToken): string { return item.kind + item.id; }
  trackProtocol(_: number, item: HubProtocol): string { return item.id; }
}
