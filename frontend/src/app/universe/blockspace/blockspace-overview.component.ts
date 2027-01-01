import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, ElementRef, HostListener, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { UNKNOWN, blockspaceValue, blockspaceShare } from './blockspace-format';
import { BlockspaceKind, MapTile, blockspaceKind, feeLevel, mapTiles } from './blockspace-kinds';
import { BlockspaceNavComponent } from './blockspace-nav.component';
import { BlockspaceApiService, BlockspaceCompositionPoint, BlockspaceOverview, BlockspaceSemanticClass } from './blockspace.service';

type Measure = 'space' | 'fees';
interface Slice extends BlockspaceKind { readonly id: string; readonly space: number | null; readonly fees: number | null; readonly count: number }

/** Below this share a tile is too thin to read or tap, so it is named under the map instead. */
const THIN = { wide: 0.8, narrow: 3 };
const FULL_BLOCK = 4_000_000;
/** The space around the button of a tile, both sides together. */
const TILE_GAP = 6;

@Component({
  selector: 'app-blockspace-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, BlockspaceNavComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './blockspace-overview.component.html',
  styleUrls: ['./blockspace-overview.component.scss'],
})
export class BlockspaceOverviewComponent implements OnInit, OnDestroy {
  public overview: BlockspaceOverview | null = null;
  public loading = true;
  public error = '';

  measure: Measure = 'space';
  slices: Slice[] = [];
  tiles: MapTile<Slice>[] = [];
  thin: Slice[] = [];
  picked: Slice | null = null;
  blocks: BlockspaceCompositionPoint[] = [];

  private narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  private sub?: Subscription;
  private box = { width: 0, height: 0 };
  private boxWatch?: ResizeObserver;

  /** The map comes and goes with the data, so each new one is measured again. */
  @ViewChild('map') set map(ref: ElementRef<HTMLElement> | undefined) {
    this.boxWatch?.disconnect();
    if (!ref || typeof ResizeObserver === 'undefined') { return; }
    this.boxWatch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width === this.box.width && height === this.box.height) { return; }
      this.box = { width, height };
      this.cd.detectChanges();
    });
    this.boxWatch.observe(ref.nativeElement);
  }

  constructor(
    private blockspaceApi: BlockspaceApiService,
    private cd: ChangeDetectorRef,
  ) {}

  readonly value = blockspaceValue;
  readonly share = blockspaceShare;
  readonly level = feeLevel;

  public ngOnInit(): void {
    this.sub?.unsubscribe();
    this.sub = this.blockspaceApi.watch(() => this.blockspaceApi.getOverview()).subscribe(state => {
      this.overview = state.kind === 'ready' ? state.data : null;
      this.loading = state.kind === 'loading';
      this.error = state.kind === 'error' ? state.error : '';
      this.slices = (this.overview?.taxonomy_classes ?? []).map((c) => this.slice(c));
      this.draw();
      this.cd.markForCheck();
    });
  }

  show(measure: Measure): void {
    this.measure = measure;
    this.draw();
  }

  size(slice: Slice): number | null {
    return this.measure === 'space' ? slice.space : slice.fees;
  }

  /** True if the tile is at most this wide or this high, in pixels. True until the map is measured, so nothing is cut off. */
  fits(tile: MapTile<Slice>, width: number, height = width): boolean {
    return !this.box.width || tile.w / 100 * this.box.width - TILE_GAP <= width || tile.h / 100 * this.box.height - TILE_GAP <= height;
  }

  pct(part: unknown, total: unknown): string {
    return typeof part === 'number' && part > 0 && typeof total === 'number' && total > 0 ? Math.min(100, part / total * 100) + '%' : '0%';
  }

  percent(share: number | null): string {
    const text = blockspaceValue(share);
    return text === UNKNOWN ? text : text + '%';
  }

  blockLabel(b: BlockspaceCompositionPoint): string {
    return $localize`:@@mempool.room.block:Block` + ` ${b.block_height}: ` + [$localize`:@@mempool.room.pay:Payments` + ' ' + this.share(b.monetary_weight, b.total_weight), $localize`:@@mempool.room.data:Data` + ' ' + this.share(b.arbitrary_data_weight, b.total_weight), $localize`:@@mempool.room.merged:Merged coins` + ' ' + this.share(b.consolidation_weight, b.total_weight)].join(', ');
  }

  fullness(b: BlockspaceCompositionPoint): string {
    return this.pct(b.total_weight, FULL_BLOCK);
  }

  trackSlice = (_: number, tile: MapTile<Slice>): string => tile.item.id;
  trackBlock = (_: number, b: BlockspaceCompositionPoint): number => b.block_height;

  @HostListener('window:resize')
  onResize(): void {
    const narrow = window.innerWidth < 640;
    if (narrow !== this.narrow) {
      this.narrow = narrow;
      this.draw();
      this.cd.markForCheck();
    }
  }

  public ngOnDestroy(): void {
    this.boxWatch?.disconnect();
    this.sub?.unsubscribe();
  }

  private slice(c: BlockspaceSemanticClass): Slice {
    return { ...blockspaceKind(c), id: c.class_id, space: c.weight_share_percentage, fees: c.fee_share_percentage, count: c.tx_count_24h };
  }

  private draw(): void {
    const known = this.slices.filter((s) => (this.size(s) ?? -1) >= 0);
    const thin = this.narrow ? THIN.narrow : THIN.wide;
    this.thin = known.filter((s) => this.size(s)! < thin);
    this.tiles = mapTiles(known.filter((s) => this.size(s)! >= thin), (s) => this.size(s)!, this.narrow ? 0.9 : 2.6);
    this.picked = this.slices.find((s) => s.id === this.picked?.id) ?? this.tiles[0]?.item ?? null;
    // Oldest first, so time runs left to right.
    this.blocks = [...(this.overview?.composition_timeseries ?? [])].sort((a, b) => a.block_height - b.block_height).slice(this.narrow ? -10 : -24);
  }
}
