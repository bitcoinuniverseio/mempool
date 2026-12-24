import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, Input, OnDestroy } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';

/** After this long, a page that only says "Loading" looks broken. */
export const SLOW_AFTER_MS = 8000;

/**
 * What a page shows until its data is there: loading, a word when it takes
 * long, and a way to try again when it fails. Trying again reloads the page,
 * which is safe here because nothing on it has been filled in yet.
 */
@Component({
  selector: 'app-page-state',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div *ngIf="loading" class="state">
      <div class="spinner-border text-primary" aria-hidden="true"></div>
      <p role="status">{{ slow ? 'Still loading. This can take a minute.' : 'Loading…' }}</p>
    </div>
    <div *ngIf="error && !loading" class="state">
      <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 34a9 9 0 0 1 1 -18a12 12 0 0 1 22 4a7.500 7.500 0 0 1 -2 14M24 26v8M24 40v.1" /></svg>
      <p role="status">{{ error }}</p>
      <button type="button" class="btn btn-primary" (click)="again()">Retry</button>
    </div>
  `,
  styles: [`
    .state { align-items: center; color: var(--u-text-secondary); display: flex; flex-direction: column; gap: 12px; padding: 48px 16px; text-align: center; }
    p { font-size: 18px; margin: 0; }
    svg { height: 56px; width: 56px; }
    path { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    .btn { min-height: 44px; min-width: 120px; }
  `],
})
export class PageStateComponent implements OnDestroy {
  @Input() error: string | null | undefined | false = null;
  slow = false;
  private busy = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
    @Inject(DOCUMENT) private document: Document,
  ) {}

  @Input() set loading(value: boolean) {
    if (value === this.busy) { return; }
    this.busy = value;
    clearTimeout(this.timer);
    this.slow = false;
    // Only in a browser: a pending timer would hold a server render open.
    if (value && this.document.defaultView?.setTimeout && typeof window !== 'undefined') {
      this.timer = setTimeout(() => { this.slow = true; this.cdr.markForCheck(); }, SLOW_AFTER_MS);
    }
  }
  get loading(): boolean { return this.busy; }

  again(): void { this.document.location.reload(); }
  ngOnDestroy(): void { clearTimeout(this.timer); }
}
