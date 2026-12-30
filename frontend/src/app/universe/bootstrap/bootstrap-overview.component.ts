import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, timer, of } from 'rxjs';
import { switchMap, catchError } from 'rxjs/operators';
import { BootstrapApiService, BootstrapOverview } from './bootstrap.service';
import { gigabytes } from './snapshot-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';

@Component({
  selector: 'app-bootstrap-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <h1 i18n="@@mempool.snapshot.start-a-bitcoin-node-faster">Start a Bitcoin node faster</h1>
      <nav class="nav nav-pills" aria-label="Node setup pages" i18n-aria-label="@@mempool.snapshot.node-setup-pages">
        <a *ngFor="let tab of tabs" class="nav-link" [class.active]="!tab.path" [attr.aria-current]="tab.path ? null : 'page'" [routerLink]="'/node/bootstrap' + tab.path | relativeUrl">{{ tab.name }}</a>
      </nav>

      <section class="how">
        <ol>
          <li><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8v30M20 27l12 12 12-12M12 46v8h40v-8" /></svg><b i18n="@@mempool.snapshot.get-a-snapshot">Get a snapshot</b><span i18n="@@mempool.snapshot.who-owns-which-coins-at-one-block">Who owns which coins, at one block.</span></li>
          <li><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="12" width="44" height="16" rx="4" /><rect x="10" y="34" width="44" height="16" rx="4" /><path d="M18 20h12M18 42h12" /><circle cx="45" cy="20" r="2" /><circle cx="45" cy="42" r="2" /></svg><b i18n="@@mempool.snapshot.use-your-node">Use your node</b><span i18n="@@mempool.snapshot.it-follows-new-blocks-right-away">It follows new blocks right away.</span></li>
          <li><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 7 12 15v15c0 13 8 22 20 27 12-5 20-14 20-27V15zM22 32l7 7 13-15" /></svg><b i18n="@@mempool.snapshot.old-blocks-get-checked">Old blocks get checked</b><span i18n="@@mempool.snapshot.all-of-them-while-you-use-it">All of them, while you use it.</span></li>
        </ol>
        <div class="go">
          <a *ngIf="ready('planning_status')" class="btn btn-primary" [routerLink]="'/node/bootstrap/planner' | relativeUrl" i18n="@@mempool.snapshot.plan-my-node">Plan my node</a>
          <a *ngIf="ready('verification_store_status')" class="btn btn-outline-primary" [routerLink]="'/node/bootstrap/verify' | relativeUrl" i18n="@@mempool.snapshot.check-a-snapshot">Check a snapshot</a>
          <a *ngIf="!ready('planning_status') && !ready('verification_store_status')" class="btn btn-primary" href="https://github.com/bitcoin/bitcoin/blob/master/doc/assumeutxo.md" target="_blank" rel="noopener noreferrer"><ng-container i18n="@@mempool.snapshot.see-how-in-bitcoin-core">See how in Bitcoin Core</ng-container><span class="visually-hidden" i18n="@@mempool.snapshot.opens-a-new-tab"> (opens a new tab)</span></a>
        </div>
      </section>

      <app-page-state [loading]="loading" [error]="!off && error" (retry)="load()"></app-page-state>

      <ng-container *ngIf="!loading && overview">
        <ng-container *ngIf="overview.featured_snapshots?.length">
          <h2 i18n="@@mempool.snapshot.snapshots">Snapshots</h2>
          <ul>
            <li *ngFor="let s of overview.featured_snapshots">
              <a [routerLink]="['/node/bootstrap/snapshot' | relativeUrl, s.height]">
                <svg viewBox="0 0 24 24" aria-hidden="true" [class.good]="s.status === 'pinned_core'"><circle cx="12" cy="12" r="10" /><path [attr.d]="s.status === 'pinned_core' ? 'm7.500 12.500 3 3 6-7' : 'M8 12h8'" /></svg>
                <span><b i18n="@@mempool.snapshot.block-n">Block {{ s.height | number }}</b>{{ s.status === 'pinned_core' ? txt.checked : txt.unchecked }} · {{ size(s.file_size_bytes) }}</span>
              </a>
            </li>
          </ul>
        </ng-container>
        <ng-container *ngIf="overview.observed_nodes?.length">
          <h2 i18n="@@mempool.snapshot.our-node">Our node</h2>
          <ul>
            <li *ngFor="let node of overview.observed_nodes" class="node">
              <b i18n="@@mempool.snapshot.block-n">Block {{ node.tip_height | number }}</b>
              <span class="bar" role="img" [attr.aria-label]="synced(node.sync_percent)"><i [style.width.%]="node.sync_percent"></i></span>
              <span i18n="@@mempool.snapshot.n-synced">{{ node.sync_percent | number:'1.0-1' }}% synced</span>
            </li>
          </ul>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 32px 0 12px; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 7px; }
    @media (min-width: 480px) { .nav-link { padding-inline: 14px; } }
    svg { fill: none; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    .how { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: 24px 16px; }
    ol { display: grid; gap: 20px; list-style: none; margin: 0; padding: 0; }
    ol li { align-items: center; display: grid; gap: 0 16px; grid-template-columns: 72px 1fr; }
    ol svg { background: var(--u-brand-subtle); border-radius: 18px; grid-row: 1 / 3; height: 72px; padding: 12px; width: 72px; }
    ol b { align-self: end; font-size: 1.15rem; }
    ol span { align-self: start; color: var(--u-text-secondary); }
    .go { display: grid; gap: 12px; margin-top: 24px; }
    .go p { color: var(--u-text-secondary); font-size: 1.1rem; margin: 0; text-align: center; }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; padding-inline: 24px; }
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); list-style: none; margin: 0; padding: 0; }
    ul a, .node { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 14px; padding: 16px; text-decoration: none; }
    ul a { align-items: center; }
    ul a:hover { border-color: var(--u-brand); }
    ul a b { display: block; font-size: 1.1rem; }
    ul svg { flex: none; height: 40px; stroke: var(--u-text-muted); stroke-width: 2; width: 40px; }
    ul svg.good { stroke: var(--u-state-proven); }
    .node { flex-direction: column; gap: 8px; }
    .bar { background: var(--u-surface-inset); border-radius: 999px; height: 12px; overflow: hidden; }
    .bar i { background: var(--u-brand); border-radius: 999px; display: block; height: 100%; }
    @media (min-width: 768px) {
      .how { padding: 36px 24px; }
      ol { grid-template-columns: repeat(3, 1fr); }
      ol li { display: flex; flex-direction: column; gap: 6px; text-align: center; }
      ol b, ol span { align-self: center; }
      ol svg { height: 104px; padding: 18px; width: 104px; }
      .go { display: flex; justify-content: center; }
    }
  `],
})
export class BootstrapOverviewComponent implements OnInit, OnDestroy {
  synced(percent: number): string { const n = Math.round(percent * 10) / 10; return $localize`:@@mempool.snap-home.synced:${n}:n:% synced`; }
  /** Words the page switches between. */
  readonly txt = {
    checked: $localize`:@@mempool.stamp.checked:Checked`,
    unchecked: $localize`:@@mempool.stamp.unchecked:Not checked yet`,
  };
  readonly size = gigabytes;
  readonly tabs = [
    { name: $localize`:@@mempool.snap-say.t-start:Start`, path: '' }, { name: $localize`:@@mempool.snapshot.snapshots:Snapshots`, path: '/snapshots' }, { name: $localize`:@@mempool.common.check:Check`, path: '/verify' }, { name: $localize`:@@mempool.snap-say.t-plan:Plan`, path: '/planner' }, { name: $localize`:@@mempool.snap-say.t-progress:Progress`, path: '/chainstates' },
  ];
  /** Hidden only when the server says this step cannot work yet. */
  ready(step: 'planning_status' | 'verification_store_status'): boolean { return !this.off && (!this.overview || this.overview[step] === 'available'); }
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  overview: BootstrapOverview | null = null;
  private sub?: Subscription;

  constructor(
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }
  load(): void {
    this.sub?.unsubscribe();
    this.sub = this.bootstrapApi.networkChanged$
      .pipe(
        switchMap(() => {
          this.overview = null;
          this.loading = true;
          this.error = null;
          this.off = false;
          this.cdr.markForCheck();
          return timer(0, 15000).pipe(
            switchMap(() =>
              this.bootstrapApi.getOverview$().pipe(
                catchError((err) => {
                  this.off = sourceOff(err);
                  this.overview = null;
                  this.error =
                    $localize`:@@mempool.common.off:Not available right now.`;
                  return of(null);
                })
              )
            )
          );
        })
      )
      .subscribe({
        next: (data) => {
          this.overview = data;
          if (data) { this.error = null; this.off = false; }
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
          this.loading = false;
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
