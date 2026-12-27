import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { EMPTY, Subject, Subscription, merge } from 'rxjs';
import { catchError, startWith, switchMap } from 'rxjs/operators';
import { StateService } from '@app/services/state.service';
import { SilentPaymentsApiService, SilentPaymentCoverageOverview } from './silent-payments.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';

@Component({
  selector: 'app-silent-payments-coverage',
  standalone: true,
  imports: [PageStateComponent, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl silent">
      <div class="top"><h1 i18n="@@mempool.silent.coverage">Blocks you can search</h1><a [routerLink]="api.path('/payments/silent')" i18n="@@mempool.silent.about">About silent payments</a></div>

      <app-page-state [loading]="loading" [error]="error" (retry)="again.next()"></app-page-state>

      <ng-container *ngIf="!loading && overview">
        <section class="card">
          <ng-container *ngIf="latest !== null; else none">
            <h2 i18n="@@mempool.silent.up-to">Up to block {{ latest | number }}</h2>
            <p *ngIf="overview.last_updated">{{ overview.last_updated | date: 'longDate' }}</p>
            <ng-container *ngIf="newer > 0">
              <div class="bar" aria-hidden="true"><i [style.flex-grow]="overview.total_indexed_blocks || 1"></i><b [style.flex-grow]="newer"></b></div>
              <dl>
                <div><dt><i class="dot" aria-hidden="true"></i><span i18n="@@mempool.silent.searchable">Searchable</span></dt><dd i18n="@@mempool.silent.blocks">{{ overview.total_indexed_blocks | number }} blocks</dd></div>
                <div><dt><b class="dot" aria-hidden="true"></b><span i18n="@@mempool.silent.not-yet">Not yet</span></dt><dd>{{ newer | number }} {{ newer === 1 ? words.one : words.many }}</dd></div>
              </dl>
            </ng-container>
            <div class="go"><a class="btn btn-primary" [routerLink]="api.path('/payments/silent/scan')" i18n="@@mempool.silent.find">Find my payments</a></div>
          </ng-container>
          <ng-template #none><h2 i18n="@@mempool.silent.no-blocks">No blocks yet</h2></ng-template>
        </section>

        <section class="card" *ngIf="overview.recent_manifests.length">
          <h2 i18n="@@mempool.silent.newest">Newest</h2>
          <ul><li *ngFor="let block of overview.recent_manifests | slice:0:4"><a [routerLink]="api.path('/block/' + block.block_hash)">
            <img src="/resources/universe/chains/bitcoin.svg" alt="" width="40" height="40">
            <strong i18n="@@mempool.silent.block">Block {{ block.height | number }}</strong>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </a></li></ul>
        </section>
      </ng-container>
    </div>
  `,
  styles: [`
    .silent { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    .top { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1.5rem; justify-content: space-between; margin-bottom: 1rem; }
    .top a { align-items: center; color: inherit; display: inline-flex; min-height: 44px; text-decoration: underline; }
    h1 { font-weight: 700; margin: 0; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; min-height: 48px; }
    .bar { display: flex; gap: 4px; height: 28px; margin-top: 1rem; }
    .bar i, .bar b { border-radius: 6px; flex-basis: 8px; }
    .bar i, i.dot { background: var(--u-brand); }
    .bar b, b.dot { background: var(--u-surface-inset); border: 2px dashed var(--u-text-secondary); }
    dl { display: flex; flex-wrap: wrap; gap: .5rem 2rem; justify-content: space-between; margin: .75rem 0 0; }
    dt { align-items: center; color: var(--u-text-secondary); display: flex; font-weight: 400; gap: .5rem; }
    dd { font-size: 1.125rem; font-weight: 700; margin: 0; }
    .dot { border-radius: 4px; height: 16px; width: 16px; }
    ul { display: grid; gap: .5rem; list-style: none; margin: 1rem 0 0; padding: 0; }
    @media (min-width: 768px) { ul { grid-template-columns: 1fr 1fr; } }
    li a { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-sm); color: var(--u-text-primary); display: flex; gap: 1rem; min-height: 64px; padding: .5rem 1rem; text-decoration: none; }
    li a:hover { background: var(--u-brand-subtle); }
    li strong { flex: 1; font-size: 1.125rem; }
    li svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-width: 2; width: 24px; }
    .btn:focus-visible, a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  `],
})
export class SilentPaymentsCoverageComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    one: $localize`:@@mempool.silent.newer-one:newer block`,
    many: $localize`:@@mempool.silent.newer-many:newer blocks`,
  };
  overview: SilentPaymentCoverageOverview | null = null;
  loading = true;
  error: string | null = null;
  readonly again = new Subject<void>();
  private tip = -1;
  private sub = new Subscription();

  constructor(public api: SilentPaymentsApiService, private cd: ChangeDetectorRef, private state: StateService) {}

  get latest(): number | null { return this.overview?.latest_indexed_height ?? null; }
  /** Blocks mined since the last searchable one. Zero when the newest block is not known. */
  get newer(): number { return this.latest === null || !(this.tip > 0) ? 0 : Math.max(0, this.tip - this.latest); }

  ngOnInit(): void {
    this.sub.add(this.state.chainTip$.subscribe(height => { this.tip = height; this.cd.markForCheck(); }));
    this.sub.add(merge(this.api.networkChanges$, this.again).pipe(startWith(null), switchMap(() => {
      this.loading = true; this.overview = null; this.error = null; this.cd.markForCheck();
      return this.api.getCoverage$().pipe(catchError(() => {
        this.error = $localize`:@@mempool.common.off:Not available right now.`; this.loading = false; this.cd.markForCheck(); return EMPTY;
      }));
    })).subscribe(data => { this.overview = data; this.loading = false; this.cd.markForCheck(); }));
  }

  ngOnDestroy(): void { this.sub.unsubscribe(); }
}
