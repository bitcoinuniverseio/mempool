import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Observable, Subscription, of, switchMap } from 'rxjs';
import { ArtImage, ArtSummary, NamedMint, OnchainArtService, artContentUrl, compactCount, mixImages, uniqueLabels } from './onchain-art.service';
import { cropToSubject, pictureKey } from './art-crop';
import { sizedArt } from '@app/universe/hub/art-size';
import { StorageService } from '@app/services/storage.service';
import { protocolLogo } from '@app/universe/protocol-badge/protocol-badge.component';

type Logo = { readonly src: string; readonly tile: 'light' | 'dark' };
const logo = (id: string): Logo => protocolLogo(id) || { src: '/resources/universe/protocols/ordinals.svg', tile: 'dark' };

interface Stat { readonly key: string; readonly label: string; readonly value: number; readonly logo: Logo | null; readonly glyph?: string }

/** Set on this device once somebody chose to see pictures nobody has checked. */
const SHOW_NEW_IMAGES = 'explorer-show-new-images';

/** Below this many bytes an image is pixel art: scale it with hard edges. */
const PIXEL_ART_BYTES = 2048;

/**
 * Fresh artwork and token activity decoded from recent blocks (or one block),
 * read from our own node. Image mosaic first, then new runes, mints and tickers.
 *
 * Anyone can write any picture to the chain, and nobody checks it first, so
 * none is requested until the visitor asks. The home gallery has nothing else
 * to show and stays away until then.
 */
@Component({
  selector: 'app-art-wall',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './art-wall.component.html',
  styleUrls: ['./art-wall.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArtWallComponent implements OnInit, OnChanges, OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    noneBlock: $localize`:@@mempool.show.none-block:No inscriptions or runes in this block.`,
    noneRecent: $localize`:@@mempool.show.none-recent:No inscriptions or runes in recent blocks.`,
    inscription: $localize`:@@mempool.show.inscription:Inscription`,
    block: $localize`:@@mempool.show.w-block:block`,
  };
  /** When set, show this block only; otherwise the last 24 blocks. */
  @Input() blockHash: string | null = null;
  /** Heading level text; empty hides the heading row. */
  @Input() heading = $localize`:@@mempool.show.fresh:Fresh on chain`;
  /** How many images to show before "Show more". */
  @Input() limit = 24;
  /** Compact mode drops the token rows (used inside block pages). */
  @Input() compact = false;
  /** Pictures only, in an even grid: no counts, no token rows. */
  @Input() gallery = false;

  state: 'loading' | 'ready' | 'empty' | 'error' = 'loading';
  summary: ArtSummary | null = null;
  stats: Stat[] = [];
  images: ArtImage[] = [];
  mints: NamedMint[] = [];
  labels: ArtSummary['labels'] = [];
  shown = 24;
  readonly logos = {
    ordinals: logo('ordinals'), runes: logo('runes'), alkanes: logo('alkanes'), brc20: logo('brc20'),
    tap: logo('tap'), bitmap: logo('bitmap'), names: logo('names'),
  };
  failed = new Set<string>();
  loaded = new Set<string>();
  /** Zoomed copies of trait layers, keyed by inscription id. */
  crops = new Map<string, string>();
  /** Pale art, which needs a dark tile behind it. */
  light = new Set<string>();
  private pictures = new Map<string, string>();

  /** Whether this visitor asked to see pictures nobody has checked. */
  revealed = false;

  private sub?: Subscription;

  constructor(private art: OnchainArtService, private cd: ChangeDetectorRef, private host: ElementRef<HTMLElement>, private storage: StorageService) {
    this.revealed = this.storage.getValue(SHOW_NEW_IMAGES) === '1';
  }

  get available(): boolean {
    return this.art.available;
  }

  /** The home gallery is pictures only, so it waits for the visitor's choice. */
  get present(): boolean {
    return this.available && (!this.gallery || this.revealed);
  }

  /** The choice is kept on this device, for every page with new pictures. */
  reveal(show: boolean): void {
    this.revealed = show;
    if (show) { this.storage.setValue(SHOW_NEW_IMAGES, '1'); } else { this.storage.removeItem(SHOW_NEW_IMAGES); }
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnChanges(): void {
    if (this.sub) {this.load();}
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  retry(): void {
    this.load();
  }

  private load(): void {
    this.sub?.unsubscribe();
    this.state = 'loading';
    this.shown = this.pageSize();
    this.failed.clear();
    this.loaded.clear();
    this.crops.clear();
    this.light.clear();
    this.pictures.clear();
    if (!this.present) {
      this.state = 'empty';
      return;
    }
    const read$: Observable<ArtSummary | null> = this.blockHash ? this.art.block$(this.blockHash) : this.art.recent$();
    this.sub = read$.pipe(
      switchMap(summary => {
        this.apply(summary);
        return summary && !this.compact && !this.gallery ? this.art.namedMints$(summary.mints.slice(0, 8)) : of([] as NamedMint[]);
      }),
    ).subscribe(mints => {
      this.mints = mints.filter(m => m.count > 0);
      this.cd.markForCheck();
    });
  }

  private apply(summary: ArtSummary | null): void {
    this.summary = summary;
    if (!summary) {
      this.state = 'error';
      this.cd.markForCheck();
      return;
    }
    const c = summary.counts;
    const stats: Stat[] = [
      { key: 'images', label: $localize`:@@mempool.show.l-images:Images`, value: c.images, logo: this.logos.ordinals },
      { key: 'runes', label: $localize`:@@mempool.show.l-runes:Rune moves`, value: c.runes, logo: this.logos.runes },
      { key: 'alkanes', label: 'Alkanes', value: c.alkanes ?? 0, logo: this.logos.alkanes },
      { key: 'brc20', label: 'BRC-20', value: c.brc20, logo: this.logos.brc20 },
      { key: 'tap', label: 'TAP', value: c.tap, logo: this.logos.tap },
      { key: 'bitmap', label: 'Bitmap', value: c.bitmap, logo: this.logos.bitmap },
      { key: 'names', label: $localize`:@@mempool.show.l-names:Names`, value: c.names, logo: this.logos.names },
      { key: 'text', label: $localize`:@@mempool.show.l-text:Text`, value: c.text + c.html, logo: null, glyph: 'Aa' },
    ];
    this.stats = stats.filter(s => s.value > 0);
    // Larger files are usually finished pieces; tiny ones are often trait layers.
    this.images = mixImages(summary.images);
    this.shown = this.pageSize();
    // Names first; a run of block bitmaps is already counted in the Bitmap chip, so three are enough.
    const labels = uniqueLabels(summary.labels);
    this.labels = [...labels.filter(l => l.protocol !== 'bitmap'), ...labels.filter(l => l.protocol === 'bitmap').slice(0, 3)];
    const anything = c.inscriptions + c.runes > 0;
    this.state = anything ? 'ready' : 'empty';
    this.cd.markForCheck();
  }

  get visibleImages(): ArtImage[] {
    const live = this.images.filter(i => !this.failed.has(i.id)).slice(0, this.shown);
    // The gallery ends on a full row.
    const cols = this.columns();
    return this.gallery && live.length > cols ? live.slice(0, live.length - live.length % cols) : live;
  }

  get moreCount(): number {
    return Math.max(0, this.images.filter(i => !this.failed.has(i.id)).length - this.shown);
  }

  showMore(): void {
    this.shown += this.pageSize();
  }

  /**
   * Fill whole rows. The grid has as many columns as fit (88 px tiles on
   * phones, 112 px from 768 px) and the first tile takes four cells, so the
   * count is columns x rows minus three, with rows chosen to land near limit.
   */
  pageSize(): number {
    const cols = this.columns();
    const target = this.wide() ? this.limit : Math.min(this.limit, 12);
    // The first tile takes four cells, except in the even gallery grid.
    const extra = this.gallery ? 0 : 3;
    const rows = Math.max(2, Math.round((target + extra) / cols));
    return cols * rows - extra;
  }

  private wide(): boolean {
    return (typeof window !== 'undefined' ? window.innerWidth : 1280) >= 768;
  }

  private columns(): number {
    const viewport = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const wide = this.wide();
    const width = this.host.nativeElement.clientWidth || Math.min(viewport - 32, 1296);
    const min = wide ? 112 : 88;
    const gap = wide ? 10 : 8;
    return Math.max(3, Math.floor((width + gap) / (min + gap)));
  }

  src(id: string): string {
    return sizedArt(artContentUrl(id), 'medium') as string;
  }

  pixel(image: ArtImage): boolean {
    return image.size <= PIXEL_ART_BYTES || image.type === 'image/bmp';
  }

  /** Trait layers are zoomed to their subject; a blank canvas is dropped. */
  onLoad(id: string, event?: Event): void {
    if (!this.crops.has(id)) {
      if (this.gallery && this.repeats(id, event?.target as HTMLImageElement | null)) {
        this.failed.add(id);
        this.cd.markForCheck();
        return;
      }
      const crop = cropToSubject(event?.target as HTMLImageElement | null);
      if (crop?.kind === 'empty') {
        this.failed.add(id);
        this.cd.markForCheck();
        return;
      }
      if (crop?.light) { this.light.add(id); }
      if (crop?.kind === 'crop') {
        this.crops.set(id, crop.url);
        this.cd.markForCheck();
        return;
      }
    }
    this.loaded.add(id);
    this.cd.markForCheck();
  }

  /** Whether the gallery already shows this drawing under another id. */
  private repeats(id: string, img: HTMLImageElement | null): boolean {
    const key = pictureKey(img);
    if (!key) { return false; }
    const first = this.pictures.get(key);
    if (first === undefined) { this.pictures.set(key, id); }
    return first !== undefined && first !== id;
  }

  onError(id: string): void {
    this.failed.add(id);
    this.cd.markForCheck();
  }

  /** A stable colour for a name, so the same rune always wears the same coin. */
  hue(name: string | null | undefined): number {
    let h = 0;
    for (const ch of name || '') { h = (h * 31 + ch.codePointAt(0)!) % 360; }
    return h;
  }

  /** The first letter of a name, skipping spacers. */
  initial(name: string | null | undefined): string {
    const m = (name || '').match(/[\p{L}\p{N}]/u);
    return m ? m[0].toUpperCase() : '◆';
  }

  count(n: number): string {
    return compactCount(n);
  }

  blockSpan(): string {
    const blocks = this.summary?.blocks;
    if (!blocks?.length) {return '';}
    return blocks.length === 1 ? '1 block' : `${blocks.length} blocks`;
  }

  trackId(_: number, item: { id: string }): string {
    return item.id;
  }

  trackKey(_: number, item: { key: string }): string {
    return item.key;
  }

  trackTx(_: number, item: { txid: string }): string {
    return item.txid;
  }
}
