import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, map, of, startWith, switchMap, tap } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { HubArtComponent } from '../hub-art.component';
import {
  HubCollectionDetail, HubFloor, HubItem, UniverseHubService, formatBtc, formatCount,
} from '../universe-hub.service';

interface CollectionView {
  readonly state: 'loading' | 'ready' | 'missing';
  readonly detail: HubCollectionDetail | null;
  readonly floor: HubFloor | null;
  readonly items: HubItem[] | null | undefined;
}

/** One collection: its banner, numbers, links and the artwork itself. */
@Component({
  selector: 'app-collection-page',
  standalone: true,
  imports: [CommonModule, RouterModule, HubArtComponent],
  templateUrl: './collection-page.component.html',
  styleUrls: ['./pages.scss', './collection-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionPageComponent {
  readonly skeleton = Array.from({ length: 12 });
  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;

  itemsCount(view: CollectionView): string {
    const shown = view.items?.length || 0;
    const total = view.detail?.items || 0;
    return total > shown ? `${shown} of ${formatCount(total)}` : String(shown);
  }

  hasPrices(items: HubItem[] | null | undefined): boolean {
    return !!items?.some(item => !!item.price);
  }
  private readonly retry$ = new BehaviorSubject<number>(0);

  readonly view$: Observable<CollectionView> = combineLatest([this.route.paramMap, this.retry$]).pipe(
    map(([params]) => params.get('slug') || ''),
    switchMap(slug => combineLatest([
      this.hub.collection$(slug).pipe(startWith(undefined)),
      this.hub.floors$([slug]).pipe(map(m => m?.get(slug) || null), startWith(null)),
      this.hub.items$(slug, 48).pipe(startWith(undefined)),
    ])),
    map(([detail, floor, items]) => ({
      state: detail === undefined ? 'loading' : detail ? 'ready' : 'missing',
      detail: detail || null,
      floor,
      items,
    } as CollectionView)),
    tap(view => {
      if (view.detail) {
        this.seo.setTitle(view.detail.name);
        this.seo.setDescription(`${view.detail.name}: ${formatCount(view.detail.items)} Ordinals on Bitcoin.`);
      }
    }),
  );

  constructor(private route: ActivatedRoute, private hub: UniverseHubService, private seo: SeoService) {}

  tradeUrl(slug: string): string {
    return 'https://bitcoinuniverse.io/trade/ordinals/' + encodeURIComponent(slug);
  }

  hostOf(url: string | null): string {
    if (!url) {return '';}
    try {
      return new URL(url).host.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  retry(slug: string): void {
    this.hub.forget('collection:' + slug);
    this.hub.forget('items:' + slug);
    this.hub.forget('floors:' + slug);
    this.retry$.next(this.retry$.value + 1);
  }

  /** "#5089" for "NodeMonkes #5089", otherwise the name or inscription number. */
  itemLabel(item: HubItem, collection: string | null | undefined): string {
    if (item.name) {
      const short = collection && item.name.startsWith(collection) ? item.name.slice(collection.length).trim() : item.name;
      return short || item.name;
    }
    return item.number !== null ? '#' + item.number.toLocaleString('en-US') : item.inscriptionId.slice(0, 8);
  }

  trackItem(_: number, item: HubItem): string { return item.inscriptionId; }
}
