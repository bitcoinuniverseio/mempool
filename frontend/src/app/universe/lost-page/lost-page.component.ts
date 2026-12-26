import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, inject } from '@angular/core';
import { AsyncPipe, NgIf } from '@angular/common';
import { NavigationStart, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { LostPageService } from './lost-page.service';

/** Says that a page did not open and offers another try. */
@Component({
  selector: 'app-lost-page',
  standalone: true,
  imports: [AsyncPipe, NgIf],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section *ngIf="page.lost$ | async as url" role="alert">
      <svg viewBox="0 0 64 48" aria-hidden="true"><path d="M6 18a40 40 0 0 1 52 0M15 28a26 26 0 0 1 34 0M24 37a13 13 0 0 1 16 0M32 44v.1M10 4l44 40" /></svg>
      <h2 i18n="@@mempool.show.lost">This page did not open</h2>
      <p i18n="@@mempool.show.connection">Check your connection.</p>
      <button type="button" class="btn btn-primary" (click)="page.open(url)" i18n="@@mempool.common.try-again">Try again</button>
    </section>
  `,
  styles: [`
    section { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-lg); box-shadow: var(--u-shadow-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 12px; left: 50%; max-width: 360px; padding: 28px 20px; position: fixed; text-align: center; top: 50%; transform: translate(-50%, -50%); width: calc(100vw - 32px); z-index: 1200; }
    svg { color: var(--u-brand); fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 4; width: 72px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .btn { min-height: 52px; min-width: 180px; }
  `],
})
export class LostPageComponent implements OnInit, OnDestroy {
  readonly page = inject(LostPageService);
  private readonly router = inject(Router);
  private moves?: Subscription;
  ngOnInit(): void { this.moves = this.router.events.subscribe(event => { if (event instanceof NavigationStart) { this.page.lost$.next(null); } }); }
  ngOnDestroy(): void { this.moves?.unsubscribe(); }
}
