import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, map, startWith, switchMap, tap } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { TokenRowComponent } from '../token-row.component';
import { HubToken, TokenKind, UniverseHubService } from '../universe-hub.service';

const TABS: ReadonlyArray<{ readonly kind: TokenKind; readonly label: string; readonly logo: string }> = [
  { kind: 'runes', label: 'Runes', logo: '/resources/universe/protocols/runes.png' },
  { kind: 'alkanes', label: 'Alkanes', logo: '/resources/universe/protocols/alkanes.png' },
  { kind: 'op20', label: 'OP-20', logo: '/resources/universe/protocols/op20.svg' },
];

const PAGE = 40;

interface TokensView {
  readonly kind: TokenKind;
  readonly state: 'loading' | 'ready' | 'empty' | 'error';
  readonly rows: HubToken[];
  readonly total: number;
}

/** Runes, Alkanes and OP-20 tokens ranked by market, with their own art. */
@Component({
  selector: 'app-tokens-page',
  standalone: true,
  imports: [CommonModule, RouterModule, TokenRowComponent],
  templateUrl: './tokens-page.component.html',
  styleUrls: ['./pages.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TokensPageComponent {
  readonly tabs = TABS;
  readonly skeleton = Array.from({ length: 10 });
  shown = PAGE;
  readonly query$ = new BehaviorSubject<string>('');
  private readonly retry$ = new BehaviorSubject<number>(0);

  readonly kind$: Observable<TokenKind> = this.route.queryParamMap.pipe(
    map(params => {
      const tab = params.get('tab') as TokenKind | null;
      return tab && TABS.some(t => t.kind === tab) ? tab : 'runes';
    }),
    tap(kind => {
      const label = TABS.find(t => t.kind === kind)?.label || 'Tokens';
      this.seo.setTitle(label + ' tokens');
      this.seo.setDescription(`Top ${label} tokens on Bitcoin with their artwork, price and activity.`);
    }),
  );

  readonly view$: Observable<TokensView> = combineLatest([this.kind$, this.retry$]).pipe(
    switchMap(([kind]) => combineLatest([this.hub.tokens$(kind).pipe(startWith(undefined)), this.query$]).pipe(
      map(([rows, query]) => {
        if (rows === undefined) {return { kind, state: 'loading', rows: [], total: 0 } as TokensView;}
        if (rows === null) {return { kind, state: 'error', rows: [], total: 0 } as TokensView;}
        const q = query.trim().toLowerCase();
        const filtered = q ? rows.filter(t => t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q)) : rows;
        return { kind, state: filtered.length ? 'ready' : 'empty', rows: filtered, total: rows.length } as TokensView;
      }),
    )),
  );

  constructor(
    private hub: UniverseHubService,
    private route: ActivatedRoute,
    private router: Router,
    private seo: SeoService,
  ) {}

  setQuery(value: string): void {
    this.shown = PAGE;
    this.query$.next(value);
  }

  showMore(): void { this.shown += PAGE; }

  select(kind: TokenKind): void {
    this.shown = PAGE;
    this.query$.next('');
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab: kind === 'runes' ? null : kind }, replaceUrl: true });
  }

  retry(kind: TokenKind): void {
    this.hub.forget(kind);
    this.retry$.next(this.retry$.value + 1);
  }

  trackToken(_: number, t: HubToken): string { return t.kind + t.id; }
}
