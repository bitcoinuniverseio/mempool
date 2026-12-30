import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { feeLevel } from './blockspace-kinds';
import { BlockspaceNavComponent } from './blockspace-nav.component';
import { BlockspaceApiService, BlockspaceRegimeEvent } from './blockspace.service';

/** Periods drawn at once. Older ones stay off the chart. */
const MOST = 12;

@Component({
  selector: 'app-blockspace-regimes',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, BlockspaceNavComponent, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl fees">
      <app-blockspace-nav heading="Fee trends" i18n-heading="@@mempool.room.trends" lede="When it was cheap, and when it was busy" i18n-lede="@@mempool.room.trends-lede" active="fees"></app-blockspace-nav>

      <div *ngIf="loading" class="panel waiting" role="status"><span class="visually-hidden" i18n="@@mempool.common.loading-s">Loading</span></div>
      <app-page-state [error]="error" (retry)="ngOnInit()"></app-page-state>
      <p *ngIf="!loading && !error && !periods.length" class="quiet" role="status" i18n="@@mempool.room.no-periods">No fee periods yet.</p>

      <section *ngIf="periods.length" class="panel" aria-labelledby="fees-now">
        <p id="fees-now" class="now">
          <strong>{{ last.median_feerate | number:'1.0-1' }}</strong> sat/vB
          <span class="level" [ngClass]="level(last.regime_type).tone">{{ level(last.regime_type).name }}</span>
        </p>
        <div class="scroll" tabindex="0" role="region" aria-label="Fee periods" i18n-aria-label="@@mempool.room.periods">
          <ol>
            <li *ngFor="let r of periods; trackBy: trackPeriod" [ngClass]="level(r.regime_type).tone">
              <a [routerLink]="('/block/' + r.start_height) | relativeUrl" [attr.aria-label]="label(r)" [title]="label(r)">
                <span class="column"><b>{{ r.median_feerate | number:'1.0-1' }}</b><i [style.height]="height(r)"></i></span>
                <span class="name">{{ level(r.regime_type).name }}</span>
                <span class="range">{{ lasted(r) }}</span>
              </a>
            </li>
          </ol>
        </div>
        <p class="quiet" i18n="@@mempool.room.middle">Middle fee of each period, in sat/vB</p>
      </section>
    </div>
  `,
  styles: [`
    .fees { padding-block: var(--u-space-4) var(--u-space-6); }
    .panel { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: var(--u-space-5); }
    .waiting { height: 320px; }
    .now { align-items: baseline; color: var(--u-text-secondary); display: flex; flex-wrap: wrap; gap: var(--u-space-2); margin: 0 0 var(--u-space-4); }
    .now strong { color: var(--u-text-primary); font-size: clamp(2.5rem, 1.2rem + 3vw, 4rem); line-height: 1; }
    .low { --tone: var(--success); }
    .mid { --tone: var(--u-chart-2); }
    .high { --tone: var(--u-state-pending); }
    .level { border: 1px solid var(--tone); border-radius: var(--u-radius-pill); color: var(--tone); font-size: var(--u-text-sm); font-weight: var(--u-weight-semibold); padding: 0 var(--u-space-3); }
    .scroll { overflow-x: auto; }
    ol { display: flex; gap: 6px; list-style: none; margin: 0; padding: 2px; }
    li { flex: 1 0 76px; max-width: 26rem; }
    li:first-child { margin-left: auto; } li:last-child { margin-right: auto; }
    a { border-radius: var(--u-radius-md); color: var(--u-text-primary); display: block; text-decoration: none; }
    a:focus-visible, .scroll:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 0; }
    .column { display: flex; flex-direction: column; height: clamp(200px, 24vw, 360px); justify-content: flex-end; }
    .column b { font-size: var(--u-text-lg); }
    .column i { background: color-mix(in srgb, var(--tone) 28%, var(--u-surface-raised)); border-radius: 8px 8px 0 0; border-top: 3px solid var(--tone); display: block; }
    a:hover i { background-color: color-mix(in srgb, var(--tone) 42%, var(--u-surface-raised)); }
    .name { border-top: 1px solid var(--u-border); display: block; font-weight: var(--u-weight-semibold); padding-top: var(--u-space-2); }
    .range, .quiet { color: var(--u-text-secondary); font-size: var(--u-text-sm); }
    .quiet { margin: var(--u-space-4) 0 0; }
  `],
})
export class BlockspaceRegimesComponent implements OnInit, OnDestroy {
  public regimes: BlockspaceRegimeEvent[] = [];
  public loading = true;
  public error = '';

  /** Oldest first, so time runs left to right. */
  periods: BlockspaceRegimeEvent[] = [];

  private sub?: Subscription;

  constructor(
    private blockspaceApi: BlockspaceApiService,
    private cd: ChangeDetectorRef,
  ) {}

  readonly level = feeLevel;

  get last(): BlockspaceRegimeEvent {
    return this.periods[this.periods.length - 1];
  }

  lasted(r: BlockspaceRegimeEvent): string {
    if (r.end_height === undefined) { return 'Now'; }
    const blocks = r.end_height - r.start_height + 1;
    return blocks === 1 ? $localize`:@@mempool.room.one-block:1 block` : $localize`:@@mempool.silent.blocks:${blocks}:INTERPOLATION: blocks`;
  }

  height(r: BlockspaceRegimeEvent): string {
    const top = Math.max(...this.periods.map((p) => p.median_feerate));
    return top > 0 ? Math.max(3, r.median_feerate / top * 80) + '%' : '3%';
  }

  label(r: BlockspaceRegimeEvent): string {
    const fee = Math.round(r.median_feerate * 10) / 10;
    return `${feeLevel(r.regime_type).name}, ${fee} sat/vB, ${r.start_height} → ${r.end_height ?? $localize`:@@mempool.room.now:now`}`;
  }

  trackPeriod = (_: number, r: BlockspaceRegimeEvent): string => r.regime_id;

  public ngOnInit(): void {
    this.sub?.unsubscribe();
    this.sub = this.blockspaceApi.watch(() => this.blockspaceApi.getRegimes()).subscribe(state => {
      this.regimes = state.kind === 'ready' ? state.data : [];
      this.periods = [...this.regimes].sort((a, b) => a.start_height - b.start_height).slice(-MOST);
      this.loading = state.kind === 'loading';
      this.error = state.kind === 'error' ? state.error : '';
      this.cd.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
