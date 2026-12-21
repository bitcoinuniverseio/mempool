import { ChangeDetectionStrategy, Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subscription, combineLatest, map, startWith, switchMap, tap } from 'rxjs';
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
  validateNextPageSession,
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
  readonly nextCursor: string | null;
  readonly loadingMore: boolean;
  readonly generationDrift: boolean;
  readonly driftReason: string | null;
  readonly pinnedGenerationId: string | null;
  readonly pinnedTraitIndexGeneration: string | null;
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
export class CollectionPageComponent implements OnDestroy {
  readonly skeleton = Array.from({ length: 12 });
  readonly formatBtc = formatBtc;
  readonly formatCount = formatCount;
  readonly missingToken = MISSING_TRAIT_VALUE_TOKEN;

  itemsCount(view: CollectionView): string {
    const shown = view.items?.length ?? 0;
    const loaded = view.rawItems?.length ?? shown;
    if (loaded > shown) {
      return `${shown} of ${loaded}`;
    }
    const total = view.detail?.items || 0;
    return total > shown ? `${shown} of ${formatCount(total)}` : String(shown);
  }

  hasPrices(items: readonly HubItem[] | null | undefined): boolean {
    return !!items?.some((item) => !!item.price);
  }

  private readonly retry$ = new BehaviorSubject<number>(0);
  private readonly extraPages$ = new BehaviorSubject<{
    slug: string;
    items: HubItem[];
    nextCursor: string | null;
    generationDrift: boolean;
    driftReason: string | null;
    seenCursors: Set<string>;
  }>({
    slug: '',
    items: [],
    nextCursor: null,
    generationDrift: false,
    driftReason: null,
    seenCursors: new Set(),
  });
  private readonly loadingMore$ = new BehaviorSubject<boolean>(false);
  private loadMoreSub: Subscription | null = null;
  private activeSlug = '';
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
    map(([params, query]) => {
      const slug = params.get('slug') || '';
      if (slug !== this.activeSlug) {
        this.activeSlug = slug;
        this.cancelLoadMore();
        this.extraPages$.next({
          slug,
          items: [],
          nextCursor: null,
          generationDrift: false,
          driftReason: null,
          seenCursors: new Set(),
        });
      }
      return {
        slug,
        selection: decodeTraitFilterParam(query.get('traits')),
        sort: this.parseSort(query.get('sort')),
      };
    }),
    switchMap(({ slug, selection, sort }) => combineLatest([
      this.hub.collection$(slug).pipe(startWith(undefined)),
      this.hub.floors$([slug]).pipe(map(m => m?.get(slug) || null), startWith(null)),
      this.hub.traits$(slug).pipe(startWith(undefined)),
      this.hub.itemsPage$(slug, 48).pipe(startWith(undefined)),
      this.extraPages$,
      this.loadingMore$,
    ]).pipe(
      map(([detail, floor, traits, firstPage, extra, loadingMore]) => {
        const health: CollectionHealth | null = traits?.health
          ? {
            ...traits.health,
            catalogSupply: traits.health.catalogSupply ?? detail?.items ?? null,
          }
          : null;
        const rarity = evaluateRarityQualification(health);
        let rawItems: HubItem[] | null | undefined;
        let nextCursor: string | null = null;
        let generationDrift = false;
        let driftReason: string | null = null;
        const pinnedGenerationId = firstPage?.generationId ?? health?.generationId ?? null;
        const pinnedTraitIndexGeneration = firstPage?.traitIndexGeneration ?? null;
        if (firstPage === undefined) {
          rawItems = undefined;
        } else if (firstPage === null) {
          rawItems = null;
        } else {
          const seen = new Set<string>();
          const merged: HubItem[] = [];
          for (const item of firstPage.items) {
            const key = `${item.protocol ?? 'unknown'}:${item.itemKey}`;
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(item);
            }
          }
          if (extra.slug === slug && (extra.items.length > 0 || extra.generationDrift)) {
            for (const item of extra.items) {
              const key = `${item.protocol ?? 'unknown'}:${item.itemKey}`;
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(item);
              }
            }
            nextCursor = extra.generationDrift ? null : extra.nextCursor;
            generationDrift = extra.generationDrift;
            driftReason = extra.driftReason;
          } else {
            nextCursor = firstPage.nextCursor;
          }
          rawItems = merged;
        }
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
          nextCursor,
          loadingMore,
          generationDrift,
          driftReason,
          pinnedGenerationId,
          pinnedTraitIndexGeneration,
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

  ngOnDestroy(): void {
    this.cancelLoadMore();
  }

  private cancelLoadMore(): void {
    if (this.loadMoreSub) {
      this.loadMoreSub.unsubscribe();
      this.loadMoreSub = null;
    }
    this.loadingMore$.next(false);
  }

  retry(slug: string): void {
    this.cancelLoadMore();
    this.hub.forget('collection:' + slug);
    this.hub.forget('traits:' + slug);
    this.hub.forget('trait-values:' + slug);
    this.hub.forget('items-page:' + slug);
    this.hub.forget('items:' + slug);
    this.hub.forget('floors:' + slug);
    this.expandedTraitValues.clear();
    this.extraPages$.next({
      slug,
      items: [],
      nextCursor: null,
      generationDrift: false,
      driftReason: null,
      seenCursors: new Set(),
    });
    this.retry$.next(this.retry$.value + 1);
  }

  loadMore(view: CollectionView): void {
    const cursor = view.nextCursor;
    if (!cursor || this.loadingMore$.value) {return;}
    this.cancelLoadMore();
    this.loadingMore$.next(true);
    const requestSlug = view.slug;
    const prev = this.extraPages$.value.slug === requestSlug
      ? this.extraPages$.value
      : { slug: requestSlug, items: [], nextCursor: null, generationDrift: false, driftReason: null, seenCursors: new Set<string>() };
    const seenKeys = new Set<string>(
      (view.rawItems ?? []).map(i => `${i.protocol ?? 'unknown'}:${i.itemKey}`),
    );
    this.loadMoreSub = this.hub.itemsPage$(requestSlug, 48, cursor).subscribe({
      next: page => {
        this.loadingMore$.next(false);
        this.loadMoreSub = null;
        if (!page) {return;}
        const validated = validateNextPageSession(
          {
            slug: this.activeSlug || requestSlug,
            protocol: view.detail?.protocol ?? null,
            network: view.detail?.network ?? 'mainnet',
            generationId: view.pinnedGenerationId,
            traitIndexGeneration: view.pinnedTraitIndexGeneration,
            inventoryHash: view.detail?.inventoryRevision ?? null,
            sort: view.sort,
            filterKey: encodeTraitFilterParam(view.selection) ?? '',
            seenCursors: prev.seenCursors,
            seenItemKeys: seenKeys,
          },
          {
            requestSlug,
            cursor,
            pageGenerationId: page.generationId,
            traitIndexGeneration: page.traitIndexGeneration,
            items: page.items,
            nextCursor: page.nextCursor,
          },
        );
        if (!validated.accepted) {
          // Reject foreign/invalid page BEFORE append, preserve verified rows, quarantine cursor.
          this.extraPages$.next({
            ...prev,
            slug: requestSlug,
            nextCursor: null,
            generationDrift: true,
            driftReason: validated.rejectionReason,
          });
          if (typeof document !== 'undefined') {
            setTimeout(() => {
              const target = document.getElementById('collection-drift-reload') ?? document.getElementById('collection-drift-recovery');
              target?.focus();
            }, 0);
          }
          return;
        }
        const nextSeen = new Set(prev.seenCursors);
        nextSeen.add(cursor);
        this.extraPages$.next({
          slug: requestSlug,
          items: [...prev.items, ...validated.acceptedItems],
          nextCursor: validated.nextCursor,
          generationDrift: false,
          driftReason: null,
          seenCursors: nextSeen,
        });
      },
      error: () => {
        this.loadingMore$.next(false);
        this.loadMoreSub = null;
      },
    });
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
