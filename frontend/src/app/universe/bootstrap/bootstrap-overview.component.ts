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
      <h1>Start a Bitcoin node faster</h1>
      <nav class="nav nav-pills" aria-label="Node setup pages">
        <a *ngFor="let tab of tabs" class="nav-link" [class.active]="!tab.path" [attr.aria-current]="tab.path ? null : 'page'" [routerLink]="'/node/bootstrap' + tab.path | relativeUrl">{{ tab.name }}</a>
      </nav>

      <section class="how">
        <ol>
          <li><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8v30M20 27l12 12 12-12M12 46v8h40v-8" /></svg><b>Get a snapshot</b><span>Who owns which coins, at one block.</span></li>
          <li><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="12" width="44" height="16" rx="4" /><rect x="10" y="34" width="44" height="16" rx="4" /><path d="M18 20h12M18 42h12" /><circle cx="45" cy="20" r="2" /><circle cx="45" cy="42" r="2" /></svg><b>Use your node</b><span>It follows new blocks right away.</span></li>
          <li><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 7 12 15v15c0 13 8 22 20 27 12-5 20-14 20-27V15zM22 32l7 7 13-15" /></svg><b>Old blocks get checked</b><span>All of them, while you use it.</span></li>
        </ol>
        <div class="go">
          <a *ngIf="ready('planning_status')" class="btn btn-primary" [routerLink]="'/node/bootstrap/planner' | relativeUrl">Plan my node</a>
          <a *ngIf="ready('verification_store_status')" class="btn btn-outline-primary" [routerLink]="'/node/bootstrap/verify' | relativeUrl">Check a snapshot</a>
          <a *ngIf="!ready('planning_status') && !ready('verification_store_status')" class="btn btn-primary" href="https://github.com/bitcoin/bitcoin/blob/master/doc/assumeutxo.md" target="_blank" rel="noopener noreferrer">See how in Bitcoin Core<span class="visually-hidden"> (opens a new tab)</span></a>
        </div>
      </section>

      <app-page-state [loading]="loading" [error]="!off && error" (retry)="load()"></app-page-state>

      <ng-container *ngIf="!loading && overview">
        <ng-container *ngIf="overview.featured_snapshots?.length">
          <h2>Snapshots</h2>
          <ul>
            <li *ngFor="let s of overview.featured_snapshots">
              <a [routerLink]="['/node/bootstrap/snapshot' | relativeUrl, s.height]">
                <svg viewBox="0 0 24 24" aria-hidden="true" [class.good]="s.status === 'pinned_core'"><circle cx="12" cy="12" r="10" /><path [attr.d]="s.status === 'pinned_core' ? 'm7.500 12.500 3 3 6-7' : 'M8 12h8'" /></svg>
                <span><b>Block {{ s.height | number }}</b>{{ s.status === 'pinned_core' ? 'Checked' : 'Not checked yet' }} · {{ size(s.file_size_bytes) }}</span>
              </a>
            </li>
          </ul>
        </ng-container>
        <ng-container *ngIf="overview.observed_nodes?.length">
          <h2>Our node</h2>
          <ul>
            <li *ngFor="let node of overview.observed_nodes" class="node">
              <b>Block {{ node.tip_height | number }}</b>
              <span class="bar" role="img" [attr.aria-label]="(node.sync_percent | number:'1.0-1') + '% synced'"><i [style.width.%]="node.sync_percent"></i></span>
              <span>{{ node.sync_percent | number:'1.0-1' }}% synced</span>
            </li>
          </ul>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); }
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
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); list-style: none; margin: 0; padding: 0; }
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
  readonly size = gigabytes;
  readonly tabs = [
    { name: 'Start', path: '' }, { name: 'Snapshots', path: '/snapshots' }, { name: 'Check', path: '/verify' }, { name: 'Plan', path: '/planner' }, { name: 'Progress', path: '/chainstates' },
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
