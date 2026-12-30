import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { LightningReliabilityApiService, LightningReliabilityOverview } from './lightning-reliability.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { sourceOff } from '@app/universe/page-state/source-off';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { LIGHTNING_STYLES, LightningHeadComponent, LightningOffComponent, ShareRingComponent } from './lightning-look';

@Component({
  selector: 'app-lightning-reliability-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, LightningHeadComponent, LightningOffComponent, ShareRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-lightning-head heading="Is this node reliable?" i18n-heading="@@mempool.ln-rel.is-this-node-reliable"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-lightning-off *ngIf="off" says="We do not watch Lightning nodes yet"></app-lightning-off>
      <ng-container *ngIf="!loading && overview">
        <section class="panel">
          <app-share-ring [value]="overview.fleet_average_uptime_percentage" label="online" i18n-label="@@mempool.ln-rel.online"></app-share-ring>
          <p i18n="@@mempool.ln-rel.across-n-nodes-last-30-days">Across {{ overview.total_probed_nodes | number }} nodes, last 30 days</p>
        </section>
        <h2 class="mid" i18n="@@mempool.ln-rel.most-reliable">Most reliable</h2>
        <ul class="rows">
          <li class="link" *ngFor="let node of overview.top_reliable_nodes"><a [routerLink]="['/lightning/node' | relativeUrl, node.pubkey, 'reliability']"><b>{{ node.alias || node.pubkey.slice(0, 12) }}</b><span class="bar" aria-hidden="true"><i [style.width.%]="node.uptime"></i></span><span i18n="@@mempool.ln-rel.n-online">{{ node.uptime.toFixed(2) }}% online</span></a></li>
        </ul>
        <ng-container *ngIf="closed.total">
          <h2 class="mid" i18n="@@mempool.ln-rel.closed-in-the-last-24-hours">Closed in the last 24 hours</h2>
          <section class="panel">
            <div class="split" aria-hidden="true"><i *ngFor="let c of closed.parts" [ngClass]="c.look" [style.flex-grow]="c.count"></i></div>
            <ul class="rows"><li *ngFor="let c of closed.parts"><span class="key"><i [ngClass]="c.look" aria-hidden="true"></i>{{ c.name }}</span><b>{{ c.count | number }}</b></li></ul>
          </section>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [LIGHTNING_STYLES, `
    .bar { background: var(--u-surface-inset); border-radius: 6px; flex: 1 1 100%; height: 10px; order: 3; overflow: hidden; }
    .bar i { background: var(--u-brand); display: block; height: 100%; }
    .split { display: flex; gap: 3px; height: 26px; width: 100%; }
    .split i { border-radius: 6px; min-width: 6px; }
    .key { align-items: center; display: inline-flex; gap: 10px; }
    .key i { border-radius: 5px; height: 18px; width: 18px; }
    .agreed { background: var(--u-state-proven); }
    .alone { background: var(--u-state-pending); }
    .cheat { background: var(--u-state-unavailable); }
  `],
})
export class LightningReliabilityOverviewComponent implements OnInit, OnDestroy {
  overview: LightningReliabilityOverview | null = null;
  loading = true;
  error: string | null = null;
  off = false;
  /** How channels ended, only the ways that happened. */
  get closed(): { total: number; parts: { name: string; count: number; look: string }[] } {
    const c = this.overview?.recent_closures_24h;
    const parts = [{ name: $localize`:@@mempool.ln-rel.both-sides-agreed:Both sides agreed`, count: c?.cooperative ?? 0, look: 'agreed' }, { name: $localize`:@@mempool.ln-rel.one-side-left-alone:One side left alone`, count: c?.unilateral ?? 0, look: 'alone' }, { name: $localize`:@@mempool.ln-rel.caught-cheating:Caught cheating`, count: c?.penalty ?? 0, look: 'cheat' }].filter(p => p.count > 0);
    return { total: parts.reduce((sum, p) => sum + p.count, 0), parts };
  }
  private sub = new Subscription();

  constructor(
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getOverview$().subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.off = sourceOff(err);
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
