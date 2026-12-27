import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, Subject } from 'rxjs';
import { GlobalNetworkApiService, GlobalNetworkOverview } from './global-network.service';
import { StateService } from '@app/services/state.service';
import { globalRead$ } from './global-network-observations';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { GLOBAL_STYLES, GlobalHeadComponent, PeerRingComponent, ReachPictureComponent, programs } from './global-look';

@Component({
  selector: 'app-global-network-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, GlobalHeadComponent, PeerRingComponent, ReachPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-global-head heading="Bitcoin runs on computers like yours" i18n-heading="@@mempool.nodes.o-title"></app-global-head>
      <section class="panel">
        <app-reach-picture></app-reach-picture>
        <h2 i18n="@@mempool.nodes.reach">Can others reach my node?</h2>
        <a class="btn btn-primary" [routerLink]="'/network/global/self-check' | relativeUrl" i18n="@@mempool.nodes.check-mine">Check my node</a>
      </section>
      <section class="panel">
        <h2 i18n="@@mempool.nodes.ours">Our node right now</h2>
      <app-page-state [loading]="loading" [error]="error" (retry)="retry()"></app-page-state>
        <ng-container *ngIf="!loading && overview as o">
          <app-peer-ring [total]="o.total_reachable_nodes" [locked]="o.bip324_v2_adoption_percentage === null ? null : o.active_epoch.v2_nodes"></app-peer-ring>
          <ul class="bars" *ngIf="programs(o.top_user_agents) as list" aria-label="Programs they run" i18n-aria-label="@@mempool.nodes.programs-run">
            <li *ngFor="let p of list"><img *ngIf="p.core" class="core" src="/resources/universe/brands/bitcoin-core.png" width="36" height="36" alt=""><svg *ngIf="!p.core" viewBox="0 0 36 36" aria-hidden="true"><rect x="4" y="6" width="28" height="19" rx="3" /><path d="M12 31h12M18 25v6" /></svg><span class="name">{{ p.name }}</span><b>{{ p.count | number }}</b><span class="bar" aria-hidden="true"><i [style.width.%]="p.count / o.total_reachable_nodes * 100"></i></span></li>
          </ul>
          <p *ngIf="o.geographic_distribution.length" i18n="@@mempool.nodes.more-in">More in {{ country(o.geographic_distribution[0].country) }} than anywhere else.</p>
          <a class="btn btn-outline-primary" [routerLink]="'/network/global/nodes' | relativeUrl" i18n="@@mempool.nodes.see-them">See them all</a>
          <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.nodes.network">Network</dt><dd>{{ o.active_epoch.network }}</dd><dt i18n="@@mempool.nodes.seen-at">Seen at</dt><dd>{{ o.last_updated | date:'medium' }}</dd><dt i18n="@@mempool.nodes.seen-by">Seen by</dt><dd>{{ o.active_epoch.scope }}</dd></dl></details>
        </ng-container>
      </section>
    </div>
  `,
  styles: [GLOBAL_STYLES, `
    .bars { display: grid; gap: 16px; list-style: none; margin: 8px 0 0; padding: 0; text-align: left; width: 100%; }
    .bars li { align-items: center; display: grid; gap: 6px 12px; grid-template-columns: 36px minmax(0, 1fr) auto; }
    .bars svg { color: var(--u-text-secondary); fill: none; height: 36px; stroke: currentColor; stroke-linecap: round; stroke-width: 2.500; width: 36px; }
    .name { overflow-wrap: anywhere; }
    .bar { background: var(--u-surface-inset); border-radius: 6px; grid-column: 1 / -1; height: 12px; overflow: hidden; }
    .bar i { background: var(--u-brand); border-radius: 6px; display: block; height: 100%; }
  `],
})
export class GlobalNetworkOverviewComponent implements OnInit, OnDestroy {
  readonly programs = programs;
  /** "DE" becomes "Germany". */
  country(code: string): string { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code; } catch { return code; } }
  overview: GlobalNetworkOverview | null = null;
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
    this.sub.add(globalRead$(this.state, this.retrySignal, () => this.api.getOverview$()).subscribe(result => {
      this.overview = result.value;
      this.loading = result.kind === 'loading'; this.error = result.error; this.cd.markForCheck();
    }));
  }
  retry(): void { this.retrySignal.next(); }
  ngOnDestroy(): void { this.sub.unsubscribe(); this.retrySignal.complete(); }
}
