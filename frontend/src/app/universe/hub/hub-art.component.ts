import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { orbHue } from './universe-hub.service';
import { ArtSize, sizedArt } from './art-size';

/**
 * Artwork with a graceful fallback. A soft sheen holds the place while real
 * artwork loads, then it fades in. When there is none, or it fails to load, a
 * coloured orb with the symbol or initial stands in, so a grid never shows a
 * broken image.
 */
/**
 * Sources that failed every retry in this visit, such as a rune whose etching
 * carries no inscription. The orb shows at once instead of three more misses.
 */
const MISSING_ART = new Set<string>();

@Component({
  selector: 'app-hub-art',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="art" data-clip-ok [class.loaded]="loaded" [class.waiting]="!loaded && !failed && !retrying" [class.whole]="whole" [class.pixel]="pixel" [style.--orb-hue]="hue">
      <span class="orb" *ngIf="failed || retrying" aria-hidden="true"><svg viewBox="0 0 100 100"><text x="50" y="50">{{ glyph }}</text></svg></span>
      <img *ngIf="current && !failed" [src]="current" [attr.alt]="alt" [attr.loading]="eager ? 'eager' : 'lazy'"
        decoding="async" (load)="onLoad($event)" (error)="onError()" draggable="false">
    </span>
  `,
  styles: [`
    :host { display: block; width: 100%; height: 100%; }
    .art {
      position: relative; display: block; width: 100%; height: 100%; overflow: hidden;
      border-radius: inherit;
      background:
        radial-gradient(120% 120% at 30% 20%, hsl(var(--orb-hue) 85% 68%), hsl(calc(var(--orb-hue) + 40) 70% 38%) 60%, hsl(calc(var(--orb-hue) + 70) 60% 18%));
    }
    .art.loaded { background: var(--u-surface-sunken); }
    /* While real art loads: a quiet sheen, not a letter that then swaps out. */
    .art.waiting { background: var(--u-skeleton); }
    /* A strip that slides by: a moving background repaints on every frame, also off screen. */
    .art.waiting::before {
      content: ''; position: absolute; inset: 0 auto 0 0; width: 300%;
      background: linear-gradient(100deg, var(--u-skeleton) 30%, var(--u-skeleton-sheen) 50%, var(--u-skeleton) 70%);
      animation: art-sheen 1.4s ease-in-out infinite;
    }
    @keyframes art-sheen { from { transform: translateX(-66.6667%); } to { transform: none; } }
    .orb {
      position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
      color: #fff; font-weight: 800;
    }
    /* The letter grows with the tile, from 14px to 64px. The drawing scales by
       itself: measuring the tile with a container closed the page in older
       WebKit when the phone was turned. */
    .orb svg { flex: none; width: 100%; min-width: 37px; max-width: 168px; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.3)); }
    .orb text { fill: currentColor; font-size: 38px; letter-spacing: -0.02em; text-anchor: middle; dominant-baseline: central; }
    img {
      position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
      opacity: 0; transition: opacity 360ms ease, transform 600ms cubic-bezier(.2,.7,.2,1);
      transform: scale(1.03);
    }
    .loaded img { opacity: 1; transform: scale(1); }
    /* Very tall or wide art shows whole instead of losing its head or edges. */
    .whole img { object-fit: contain; }
    .pixel img { image-rendering: pixelated; }
    @media (prefers-reduced-motion: reduce) { img { transition: none; transform: none; } .art.waiting::before { animation: none; } }
  `],
})
export class HubArtComponent implements OnChanges, OnDestroy {
  @Input() src: string | null = null;
  @Input() name = '';
  @Input() symbol: string | null = null;
  @Input() eager = false;
  @Input() pixelated = false;
  @Input() alt = '';
  /** How large it is drawn. The server sends a copy cut to fit. */
  @Input() size: ArtSize = 'medium';

  loaded = false;
  /** The source being shown: `src`, or `src` tagged for a retry after a failed read. */
  current: string | null = null;
  private attempts = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  pixel = false;
  /** Far from square: shown whole rather than cropped. */
  whole = false;
  /** A first read failed. The orb stands in while the next tries run quietly. */
  retrying = false;
  failed = false;
  hue = 300;
  glyph = '';

  constructor(private cd: ChangeDetectorRef) {}

  ngOnChanges(): void {
    this.clearRetry();
    this.attempts = 0;
    this.loaded = false;
    this.retrying = false;
    this.whole = false;
    // Art that failed every try earlier in this visit is not asked for again.
    this.failed = !this.src || MISSING_ART.has(this.src);
    this.current = this.failed ? null : sizedArt(this.src, this.size);
    this.hue = orbHue(this.name || this.symbol || '?');
    const clean = (this.name || '').replace(/[^A-Za-z0-9]/g, '');
    this.glyph = this.symbol && this.symbol.length <= 3 ? this.symbol : (clean.charAt(0) || '?').toUpperCase();
  }

  onLoad(event?: Event): void {
    const img = event?.target as HTMLImageElement | undefined;
    // Small sources are pixel art: scale them up crisp, never blurred.
    this.pixel = this.pixelated || (!!img && img.naturalWidth > 0 && img.naturalWidth <= 160);
    const ratio = img && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
    this.whole = ratio > 1.5 || ratio < 0.67;
    this.retrying = false;
    this.loaded = true;
    this.cd.markForCheck();
  }

  /**
   * A busy moment upstream can fail one read of art that is really there. Try
   * twice more, a little later each time. The orb stands in from the first
   * miss, so a row never looks empty while it waits.
   */
  onError(): void {
    this.loaded = false;
    if (this.src && this.attempts < 2) {
      this.attempts++;
      this.retrying = true;
      const src = sizedArt(this.src, this.size) as string;
      const tag = (src.includes('?') ? '&' : '?') + 'retry=' + this.attempts;
      this.current = null;
      this.clearRetry();
      this.retryTimer = setTimeout(() => {
        this.current = src + tag;
        this.cd.markForCheck();
      }, 1500 * this.attempts);
      this.cd.markForCheck();
      return;
    }
    if (this.src) { MISSING_ART.add(this.src); }
    this.retrying = false;
    this.failed = true;
    this.cd.markForCheck();
  }

  ngOnDestroy(): void {
    this.clearRetry();
  }

  private clearRetry(): void {
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = undefined; }
  }
}
