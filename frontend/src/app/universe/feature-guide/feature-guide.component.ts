import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnDestroy, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FeatureGuide, GuideIcon, featureGuideFor } from './feature-guide';

/** Stroke paths on a 24px grid, drawn with currentColor. */
const ICONS: Record<GuideIcon, string> = {
  wallet: 'M3 7a2 2 0 0 1 2-2h12v4M3 7v10a2 2 0 0 0 2 2h14V9H5a2 2 0 0 1-2-2zM16 14h.01',
  coins: 'M9 7a6 3 0 1 0 12 0 6 3 0 1 0-12 0M9 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M3 12a6 3 0 0 0 6 3M3 12v5c0 1.7 2.7 3 6 3 1.5 0 2.9-.3 4-.7',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  key: 'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z',
  link: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  bolt: 'M13 2L3 14h9l-1 8 10-12h-9z',
  cube: 'M21 16V8l-9-5-9 5v8l9 5zM3.3 7L12 12l8.7-5M12 22V12',
  pickaxe: 'M14 10L4 20M4.5 9.5C7 5 13 3 19 5c2 6 0 12-4.5 14.5M12 7l5 5',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
  node: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 6v6l4 2',
  check: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M8 12l3 3 5-6',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14M21 21l-5-5',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
  'eye-off': 'M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3 3.6M6.6 6.6C3.9 8.4 2 12 2 12s4 6 10 6a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  chart: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  layers: 'M12 2l10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
  gauge: 'M12 14l4-4M3.3 19a10 10 0 1 1 17.4 0',
  sparkle: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z',
  stamp: 'M5 22h14M5 18h14v-3a2 2 0 0 0-2-2h-3V9a3 3 0 1 0-4 0v4H7a2 2 0 0 0-2 2z',
  server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h.01M7 17h.01M11 7h6M11 17h6',
};

/** Below this height a page has a title and little else. */
const QUIET_HEIGHT = 420;
/** Long enough for live data to arrive first, so a full page never flashes its guide. */
const QUIET_CHECKS_MS = [1800, 5000];

/**
 * How a feature works, as a picture: three icons joined by arrows, one line
 * of summary and two live places to try next. The master page shows it under
 * every feature route that has a guide (see feature-guide.ts).
 */
@Component({
  selector: 'app-universe-feature-guide',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="fg-wrap" *ngIf="guide" [open]="open">
      <summary class="fg-toggle">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/></svg>
        <span i18n="@@universe.feature-guide.title">How it works</span>
      </summary>
    <section class="feature-guide" aria-labelledby="feature-guide-title">
      <div class="fg-head">
        <h2 id="feature-guide-title" class="visually-hidden" i18n="@@universe.feature-guide.title">How it works</h2>
        <p class="fg-summary">{{ guide.summary }}</p>
      </div>
      <ol class="fg-steps">
        <li class="fg-step" *ngFor="let step of guide.steps; let i = index" [style.--fg-i]="i">
          <span class="fg-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path [attr.d]="icon(step.icon)"/></svg>
          </span>
          <span class="fg-num" aria-hidden="true">{{ i + 1 }}</span>
          <span class="fg-label">{{ step.label }}</span>
        </li>
      </ol>
      <nav class="fg-links" i18n-aria-label="@@mempool.guide.try-next" aria-label="Try next">
        <a *ngFor="let link of guide.links" class="fg-link" [routerLink]="link.path">
          {{ link.label }}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
        </a>
      </nav>
    </section>
    </details>
  `,
  styleUrls: ['./feature-guide.component.scss'],
})
export class FeatureGuideComponent implements OnDestroy {
  guide: FeatureGuide | null = null;
  /** A page with next to nothing on it opens its own picture instead of looking empty. */
  open = false;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    @Optional() private host?: ElementRef<HTMLElement>,
    @Optional() private cdr?: ChangeDetectorRef
  ) {}

  @Input() set url(value: string | null) {
    const next = featureGuideFor(value || '');
    if (next === this.guide) { return; }
    this.guide = next;
    this.open = false;
    this.clear();
    if (next && typeof window !== 'undefined') {
      this.timers = QUIET_CHECKS_MS.map((ms) => setTimeout(() => this.openWhenQuiet(), ms));
    }
  }

  ngOnDestroy(): void {
    this.clear();
  }

  icon(name: GuideIcon): string {
    return ICONS[name];
  }

  private openWhenQuiet(): void {
    const page = this.host?.nativeElement?.previousElementSibling as HTMLElement | null;
    if (this.open || !page || page.tagName === 'ROUTER-OUTLET') { return; }
    if (page.getBoundingClientRect().height < QUIET_HEIGHT) {
      this.open = true;
      this.cdr?.markForCheck();
    }
  }

  private clear(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }
}
