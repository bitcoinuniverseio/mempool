import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, map, startWith, switchMap, tap } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { HubArtComponent } from '../hub-art.component';
import {
  CollectionHealth,
  CollectionSortMode,
  CollectionTraitType,
  CollectionTraitValue,
  MISSING_TRAIT_VALUE_TOKEN,
  MetadataChangeReceipt,
  MetadataSnapshot,
  RarityQualification,
  TraitFilterSelection,
  compareMetadataSnapshots,
  decodeTraitFilterParam,
  encodeTraitFilterParam,
  evaluateRarityQualification,
  filterCollectionItems,
} from '../collection-metadata';
import {
  HubCollectionDetail, HubFloor, HubItem, HubTraitsResponse, UniverseHubService, formatBtc, formatCount,
} from '../universe-hub.service';

interface CollectionView {
  readonly slug: string;
  readonly state: 'loading' | 'ready' | 'pending' | 'missing';
  readonly detail: HubCollectionDetail | null;
  readonly floor: HubFloor | null;
  readonly traits: HubTraitsResponse | null | undefined;
  readonly health: CollectionHealth | null;
  readonly rarity: RarityQualification;
  readonly rawItems: readonly HubItem[] | null | undefined;
  readonly items: readonly HubItem[] | null | undefined;
  readonly selection: TraitFilterSelection;
  readonly activeFilterCount: number;
  readonly sort: CollectionSortMode;
  readonly supplyDiscrepancy: boolean;
}

/** One collection: its banner, traits, membership coverage, attributes, and artwork. */
@Component({
  selector: 'app-collection-page',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, HubArtComponent],
  templateUrl: './collection-page.component.html',
  styleUrls: ['./pages.scss', './collection-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionPageComponent {
  readonly skeleton = Array.from({ length: 12 });
  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;
  readonly missingToken = MISSING_TRAIT_VALUE_TOKEN;

  private readonly retry$ = new BehaviorSubject<number>(0);
  readonly expandedTraitValues = new Map<string, Observable<CollectionTraitValue[] | null | undefined>>();
  readonly openTraits = new Set<string>();

  /** Local metadata change receipt pilot (never leaves browser). */
  priorSnapshotJson = '';
  currentSnapshotJson = '';
  metadataDiffReceipt: MetadataChangeReceipt | null = null;
  metadataDiffError: string | null = null;
  exportedMetadataReceiptJson: string | null = null;

  readonly view$: Observable<CollectionView> = combineLatest([
    this.route.paramMap,
    this.route.queryParamMap,
    this.retry$,
  ]).pipe(
    map(([params, query]) => ({
      slug: params.get('slug') || '',
      selection: decodeTraitFilterParam(query.get('traits')),
      sort: this.parseSort(query.get('sort')),
    })),
    switchMap(({ slug, selection, sort }) => combineLatest([
      this.hub.collection$(slug).pipe(startWith(undefined)),
      this.hub.floors$([slug]).pipe(map(m => m?.get(slug) || null), startWith(null)),
      this.hub.traits$(slug).pipe(startWith(undefined)),
      this.hub.items$(slug, 48).pipe(startWith(undefined)),
    ]).pipe(
      map(([detail, floor, traits, rawItems]) => {
        const health: CollectionHealth | null = traits?.health
          ? {
            ...traits.health,
            catalogSupply: traits.health.catalogSupply ?? detail?.items ?? null,
          }
          : null;
        const rarity = evaluateRarityQualification(health);
        const items = rawItems ? filterCollectionItems(rawItems, selection, sort, rarity.published) : rawItems;
        const activeFilterCount = Object.values(selection.selected).reduce((sum, list) => sum + list.length, 0);
        const supplyDiscrepancy =
          detail?.items !== null &&
          detail?.items !== undefined &&
          health?.supply !== null &&
          health?.supply !== undefined &&
          detail.items !== health.supply;
        const state: CollectionView['state'] =
          detail === undefined
            ? 'loading'
            : !detail
              ? 'missing'
              : detail.pending
                ? 'pending'
                : 'ready';
        return {
          slug,
          state,
          detail: detail || null,
          floor,
          traits,
          health,
          rarity,
          rawItems,
          items,
          selection,
          activeFilterCount,
          sort,
          supplyDiscrepancy,
        };
      }),
    )),
    tap(view => {
      if (view.detail) {
        this.seo.setTitle(view.detail.name);
        const protoLabel = view.detail.protocol ? view.detail.protocol.toUpperCase() : 'Bitcoin';
        this.seo.setDescription(`${view.detail.name}: ${formatCount(view.detail.items)} ${protoLabel} items.`);
      }
    }),
  );

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private hub: UniverseHubService,
    private seo: SeoService,
  ) {}

  private parseSort(raw: string | null): CollectionSortMode {
    if (raw === 'price-asc' || raw === 'price-desc' || raw === 'number-asc' || raw === 'number-desc' || raw === 'rarity-asc') {
      return raw;
    }
    return 'default';
  }

  tradeUrl(slug: string, protocol: string | null): string {
    const seg = protocol && /^[a-z0-9_-]{1,24}$/.test(protocol) && protocol !== 'ordinal' ? protocol : 'ordinals';
    return `https://bitcoinuniverse.io/trade/${encodeURIComponent(seg)}/${encodeURIComponent(slug)}`;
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
    this.hub.forget('traits:' + slug);
    this.hub.forget('trait-values:' + slug);
    this.hub.forget('items:' + slug);
    this.hub.forget('floors:' + slug);
    this.expandedTraitValues.clear();
    this.retry$.next(this.retry$.value + 1);
  }

  toggleTraitDrawer(slug: string, trait: CollectionTraitType): void {
    if (this.openTraits.has(trait.id)) {
      this.openTraits.delete(trait.id);
      return;
    }
    this.openTraits.add(trait.id);
    if (!this.expandedTraitValues.has(trait.id)) {
      if (trait.values.length > 0) {
        this.expandedTraitValues.set(trait.id, new BehaviorSubject([...trait.values]).asObservable());
      } else {
        this.expandedTraitValues.set(
          trait.id,
          this.hub.traitValues$(slug, trait.id).pipe(startWith(undefined)),
        );
      }
    }
  }

  isTraitSelected(selection: TraitFilterSelection, normalizedType: string, valueKey: string): boolean {
    return (selection.selected[normalizedType] ?? []).includes(valueKey);
  }

  toggleTraitValue(current: TraitFilterSelection, normalizedType: string, valueKey: string): void {
    const existing = current.selected[normalizedType] ?? [];
    const nextVals = existing.includes(valueKey)
      ? existing.filter((v) => v !== valueKey)
      : [...existing, valueKey];
    const nextSelected: Record<string, readonly string[]> = { ...current.selected };
    if (nextVals.length > 0) {
      nextSelected[normalizedType] = nextVals;
    } else {
      delete nextSelected[normalizedType];
    }
    const encoded = encodeTraitFilterParam({ selected: nextSelected });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { traits: encoded },
      queryParamsHandling: 'merge',
    });
  }

  clearFilters(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { traits: null, sort: null },
      queryParamsHandling: 'merge',
    });
  }

  setSort(mode: string): void {
    const sort = this.parseSort(mode);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { sort: sort === 'default' ? null : sort },
      queryParamsHandling: 'merge',
    });
  }

  /** Local metadata change receipt comparison (browser-only, zero tracking). */
  runMetadataDiff(): void {
    this.metadataDiffError = null;
    this.metadataDiffReceipt = null;
    this.exportedMetadataReceiptJson = null;
    try {
      const prior = JSON.parse(this.priorSnapshotJson) as MetadataSnapshot;
      const current = JSON.parse(this.currentSnapshotJson) as MetadataSnapshot;
      this.metadataDiffReceipt = compareMetadataSnapshots(prior, current);
      if (!this.metadataDiffReceipt.valid) {
        this.metadataDiffError = this.metadataDiffReceipt.rejectionReason;
      }
    } catch {
      this.metadataDiffError = 'Provide valid JSON for both pinned metadata snapshots.';
    }
  }

  exportMetadataDiff(): void {
    if (!this.metadataDiffReceipt) {return;}
    this.exportedMetadataReceiptJson = JSON.stringify(this.metadataDiffReceipt, null, 2);
  }

  /** "#5089" for "NodeMonkes #5089", otherwise the name or inscription number. */
  itemLabel(item: HubItem, collection: string | null | undefined): string {
    if (item.name) {
      const short = collection && item.name.startsWith(collection) ? item.name.slice(collection.length).trim() : item.name;
      return short || item.name;
    }
    return item.number !== null ? '#' + item.number.toLocaleString('en-US') : item.itemKey.slice(0, 12);
  }

  itemRouterLink(item: HubItem): string[] | null {
    if (item.inscriptionId) {return ['/inscription', item.inscriptionId];}
    return null;
  }

  trackItem(_: number, item: HubItem): string { return `${item.protocol ?? 'unknown'}:${item.itemKey}`; }
  trackTrait(_: number, trait: CollectionTraitType): string { return trait.id; }
  trackTraitValue(_: number, val: CollectionTraitValue): string { return val.id; }
}
