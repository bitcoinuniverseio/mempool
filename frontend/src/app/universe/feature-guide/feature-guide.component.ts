import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Input, OnDestroy, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FeatureGuide, featureGuideFor } from './feature-guide';

/** Below this height a page has a title and little else. */
const QUIET_HEIGHT = 420;
/** Long enough for live data to arrive first, so a full page never flashes its guide. */
const QUIET_CHECKS_MS = [1800, 5000];

/**
 * How a feature works, in three numbered steps, with one line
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
        <li class="fg-step" *ngFor="let step of guide.steps; let i = index">
          <span class="fg-num" aria-hidden="true">{{ i + 1 }}.</span>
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
