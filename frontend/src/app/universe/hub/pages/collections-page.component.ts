import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, map, startWith, switchMap } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { CollectionCardComponent } from '../collection-card.component';
import { RankedCollection, UniverseHubService } from '../universe-hub.service';

type SortKey = 'top' | 'floor' | 'size' | 'name';

const PAGE = 30;

const SORTS: ReadonlyArray<{ readonly key: SortKey; readonly label: string }> = [
  { key: 'top', label: 'Top' },
  { key: 'floor', label: 'Floor' },
  { key: 'size', label: 'Size' },
  { key: 'name', label: 'A–Z' },
];

/** Every Ordinals collection as a gallery of its own artwork. */
@Component({
  selector: 'app-collections-page',
  standalone: true,
  imports: [CommonModule, RouterModule, CollectionCardComponent],
  templateUrl: './collections-page.component.html',
  styleUrls: ['./pages.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionsPageComponent implements OnInit {
  readonly sorts = SORTS;
  readonly skeleton = Array.from({ length: 15 });
  /** Cards rendered so far; more appear on request so phones are not handed 161 artworks at once. */
  shown = PAGE;

  readonly query$ = new BehaviorSubject<string>('');
  readonly sort$ = new BehaviorSubject<SortKey>('top');
  private readonly retry$ = new BehaviorSubject<number>(0);

  readonly all$: Observable<RankedCollection[] | null | undefined> = this.retry$.pipe(
    switchMap(() => this.hub.ranked$().pipe(startWith(undefined))),
  );

  readonly view$ = combineLatest([this.all$, this.query$, this.sort$]).pipe(
    map(([all, query, sort]) => {
      if (!all) {return { state: all === null ? 'error' : 'loading', rows: [] as RankedCollection[], total: 0 };}
      const q = query.trim().toLowerCase();
      let rows = q ? all.filter(c => c.name.toLowerCase().includes(q) || c.slug.includes(q)) : all.slice();
      if (sort === 'floor') {rows.sort((a, b) => (b.floor?.floor || 0) - (a.floor?.floor || 0));}
      if (sort === 'size') {rows.sort((a, b) => (b.items ?? -1) - (a.items ?? -1));}
      if (sort === 'name') {rows.sort((a, b) => a.name.localeCompare(b.name));}
      return { state: rows.length ? 'ready' : 'empty', rows, total: all.length };
    }),
  );

  constructor(
    private hub: UniverseHubService,
    private route: ActivatedRoute,
    private router: Router,
    private seo: SeoService,
  ) {}

  ngOnInit(): void {
    this.seo.setTitle('Ordinals collections');
    this.seo.setDescription('Every Ordinals collection on Bitcoin, with artwork, floor prices and supply.');
    const params = this.route.snapshot.queryParamMap;
    const sort = params.get('sort') as SortKey | null;
    if (sort && SORTS.some(s => s.key === sort)) {this.sort$.next(sort);}
    this.query$.next(params.get('q') || '');
  }

  setQuery(value: string): void {
    this.shown = PAGE;
    this.query$.next(value);
    this.syncUrl();
  }

  setSort(key: SortKey): void {
    this.shown = PAGE;
    this.sort$.next(key);
    this.syncUrl();
  }

  showMore(): void { this.shown += PAGE; }

  retry(): void {
    this.hub.forget('collections');
    this.hub.forget('floors');
    this.retry$.next(this.retry$.value + 1);
  }

  trackSlug(_: number, c: RankedCollection): string { return c.slug; }

  private syncUrl(): void {
    const q = this.query$.value.trim();
    const sort = this.sort$.value;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { q: q || null, sort: sort === 'top' ? null : sort },
      replaceUrl: true,
    });
  }
}
