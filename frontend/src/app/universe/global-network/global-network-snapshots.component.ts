import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, Subject } from 'rxjs';
import { GlobalNetworkApiService, GlobalNetworkSnapshot, GlobalNetworkSnapshotsReport } from './global-network.service';
import { StateService } from '@app/services/state.service';
import { globalRead$ } from './global-network-observations';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { GLOBAL_STYLES, GlobalHeadComponent, softwareOf } from './global-look';

@Component({
  selector: 'app-global-network-snapshots',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, GlobalHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-global-head heading="How many nodes ours talked to" i18n-heading="@@mempool.nodes.h-title"></app-global-head>
      <app-page-state [loading]="loading" [error]="error" (retry)="retry()"></app-page-state>
      <section *ngIf="!loading && report && !snapshots.length" class="panel"><div role="status"><h2 i18n="@@mempool.nodes.h-none">Nothing saved yet</h2></div><a class="btn btn-primary" [routerLink]="'/network/global/self-check' | relativeUrl" i18n="@@mempool.nodes.check-mine">Check my node</a></section>
      <ol *ngIf="!loading && snapshots.length">
        <li *ngFor="let s of snapshots.slice(0, shown)">
          <details><summary><span>{{ s.timestamp_utc | date:'d MMM, HH:mm' }}</span><b>{{ s.total_nodes | number }}</b><span class="bar" aria-hidden="true"><i [style.width.%]="most ? s.total_nodes / most * 100 : 0"></i></span></summary>
            <dl class="more"><dt i18n="@@mempool.nodes.encrypted">Encrypted</dt><dd>{{ s.v2_percentage === null ? unknown : s.v2_percentage + '%' }}</dd><dt i18n="@@mempool.nodes.block">Block</dt><dd>{{ s.block_height | number }}</dd>
              <ng-container *ngIf="s.top_clients.length"><dt i18n="@@mempool.nodes.programs">Programs</dt><dd *ngFor="let c of s.top_clients">{{ software(c.client).name }}: {{ c.count | number }}</dd></ng-container>
              <ng-container *ngIf="s.geo_distribution.length"><dt i18n="@@mempool.nodes.countries">Countries</dt><dd *ngFor="let g of s.geo_distribution">{{ g.country }}: {{ g.count | number }}</dd></ng-container>
              <ng-container *ngIf="s.top_asns.length"><dt i18n="@@mempool.nodes.isps">Internet providers</dt><dd *ngFor="let a of s.top_asns">{{ a.org }}: {{ a.count | number }}</dd></ng-container>
              <dt i18n="@@mempool.nodes.network">Network</dt><dd>{{ s.network }}</dd><dt i18n="@@mempool.nodes.seen-by">Seen by</dt><dd>{{ s.scope }}</dd></dl></details>
        </li>
      </ol>
      <p *ngIf="!loading && snapshots.length > shown" class="mid"><button type="button" class="btn btn-outline-primary" (click)="shown = shown + 12" i18n="@@mempool.common.show-more">Show more</button></p>
    </div>
  `,
  styles: [GLOBAL_STYLES, `
    ol { list-style: none; margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
    li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin-bottom: 8px; }
    summary { align-items: center; display: grid; gap: 8px 12px; grid-template-columns: 1fr auto auto; min-height: 64px; padding: 12px 16px; }
    .bar { background: var(--u-surface-inset); border-radius: 6px; grid-column: 1 / -1; height: 14px; order: 1; overflow: hidden; }
    .bar i { background: var(--u-brand); border-radius: 6px; display: block; height: 100%; }
    summary::after { margin-inline-start: 0; }
    .more { padding: 0 16px; }
  `],
})
export class GlobalNetworkSnapshotsComponent implements OnInit, OnDestroy {
  readonly unknown = $localize`:@@mempool.nodes.unknown:Not known`;
  readonly software = softwareOf;
  shown = 12;
  get most(): number { return Math.max(0, ...this.snapshots.map(s => s.total_nodes)); }
  snapshots: GlobalNetworkSnapshot[] = [];
  report: GlobalNetworkSnapshotsReport | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();
  private retrySignal = new Subject<void>();
  constructor(
    private api: GlobalNetworkApiService,
    private cd: ChangeDetectorRef,
    private state: StateService | null = inject(StateService, { optional: true })
  ) {}
  ngOnInit(): void {
    this.sub.add(globalRead$(this.state, this.retrySignal, () => this.api.getSnapshots$()).subscribe(result => {
      this.report = result.value; this.snapshots = result.value?.snapshots ?? [];
      this.loading = result.kind === 'loading'; this.error = result.error; this.cd.markForCheck();
    }));
  }
  retry(): void { this.retrySignal.next(); }
  ngOnDestroy(): void { this.sub.unsubscribe(); this.retrySignal.complete(); }
}
