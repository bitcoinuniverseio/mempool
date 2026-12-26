import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription, Subject } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { globalRead$, selectedGlobalNetwork } from './global-network-observations';
import { GlobalNetworkApiService, GlobalNetworkObservation, GlobalNetworkNodesReport } from './global-network.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { GLOBAL_STYLES, GlobalHeadComponent, PeerRingComponent, lockSays, softwareOf } from './global-look';

@Component({
  selector: 'app-global-network-nodes',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, FormsModule, GlobalHeadComponent, PeerRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-global-head heading="Who our node talks to" i18n-heading="@@mempool.nodes.n-title"></app-global-head>
      <app-page-state [loading]="loading" [error]="error" (retry)="retry()"></app-page-state>
      <ng-container *ngIf="!loading && !error && report">
        <app-peer-ring *ngIf="!totalCount" [total]="0"></app-peer-ring>
        <div *ngIf="totalCount" class="tools">
          <div class="pills" role="group" aria-label="Show" i18n-aria-label="@@mempool.follow.show"><button *ngFor="let f of filters" type="button" class="btn" [class.btn-primary]="transportFilter === f.id" [class.btn-outline-primary]="transportFilter !== f.id" [attr.aria-pressed]="transportFilter === f.id" (click)="transportFilter = f.id; applyFilter()">{{ f.name }}</button></div>
          <input *ngIf="totalCount > 8 || searchQuery" type="search" class="form-control" placeholder="Program or address" i18n-placeholder="@@mempool.nodes.program" aria-label="Find a node" i18n-aria-label="@@mempool.nodes.find" [(ngModel)]="searchQuery" (ngModelChange)="applyFilter()">
        </div>
        <p role="status" class="quiet count" *ngIf="totalCount">{{ filteredNodes.length ? filteredNodes.length + (totalCount > nodes.length ? ' / ' + (totalCount | number) : '') + ' ' + (filteredNodes.length === 1 && totalCount === 1 ? words.node : words.nodes) : words.none }}</p>
        <ul class="cards">
          <li *ngFor="let node of filteredNodes">
            <a [routerLink]="['/network/global/node' | relativeUrl, node.endpoint_id]"><b>{{ software(node.user_agent).name }}</b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></a>
            <span class="quiet">{{ node.endpoint_id }}</span>
            <span [class.good]="node.transport_v2 === true">{{ lockSays(node.transport_v2) }}</span>
            <span *ngIf="node.latency_ms !== null && node.latency_ms >= 0" i18n="@@mempool.nodes.answers-ms">Answers in {{ node.latency_ms | number:'1.0-0' }} ms</span>
          </li>
        </ul>
        <div class="turn" *ngIf="totalCount > nodes.length || offset">
          <button type="button" class="btn btn-outline-primary" (click)="previousPage()" [disabled]="offset === 0" i18n="@@mempool.nodes.previous">Previous</button>
          <button type="button" class="btn btn-outline-primary" (click)="nextPage()" [disabled]="offset + nodes.length >= totalCount" i18n="@@mempool.nodes.next">Next</button>
        </div>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.nodes.network">Network</dt><dd>{{ report.chain_network }}</dd><dt i18n="@@mempool.nodes.first-block">First block</dt><dd>{{ report.genesis_hash }}</dd><dt i18n="@@mempool.nodes.seen-at">Seen at</dt><dd>{{ report.observed_at_utc | date:'medium' }}</dd><dt i18n="@@mempool.nodes.seen-by">Seen by</dt><dd>{{ report.scope }}</dd></dl></details>
      </ng-container>
    </div>
  `,
  styles: [GLOBAL_STYLES, `
    .tools { display: flex; flex-wrap: wrap; gap: 12px; }
    .pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .pills .btn { min-height: 44px; padding-inline: 16px; }
    .tools input { flex: 1 1 240px; min-height: 48px; }
    .count { margin: 12px 0; }
    .cards a { align-items: center; color: inherit; display: flex; gap: 8px; justify-content: space-between; min-height: 44px; text-decoration: none; }
    .cards li { position: relative; }
    .cards a::after { border-radius: var(--u-radius-lg); content: ''; inset: 0; position: absolute; }
    .cards li:hover { border-color: var(--u-brand); }
    .cards svg { fill: none; flex: none; height: 24px; stroke: var(--u-brand); stroke-linecap: round; stroke-width: 2.500; width: 24px; }
    .turn { display: flex; gap: 12px; justify-content: center; }
  `],
})
export class GlobalNetworkNodesComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    node: $localize`:@@mempool.nodes.w-node:node`,
    nodes: $localize`:@@mempool.nodes.w-nodes:nodes`,
    none: $localize`:@@mempool.nodes.no-match:Nothing matches.`,
  };
  readonly software = softwareOf;
  readonly lockSays = lockSays;
  readonly filters = [{ id: 'all', name: $localize`:@@mempool.connect.t-all:All` }, { id: 'v2', name: $localize`:@@mempool.nodes.encrypted:Encrypted` }, { id: 'v1', name: $localize`:@@mempool.nodes.not-encrypted:Not encrypted` }];
  nodes: GlobalNetworkObservation[] = [];
  filteredNodes: GlobalNetworkObservation[] = [];
  report: GlobalNetworkNodesReport | null = null;
  totalCount = 0;
  offset = 0;
  loading = true;
  error: string | null = null;
  searchQuery = '';
  transportFilter = 'all';
  private pageContext = '';
  private sub = new Subscription();
  private retrySignal = new Subject<void>();
  constructor(private api: GlobalNetworkApiService, private cd: ChangeDetectorRef,
    private state: StateService | null = inject(StateService, { optional: true })) {}
  ngOnInit(): void {
    this.sub.add(globalRead$(this.state, this.retrySignal, () => {
      const context = selectedGlobalNetwork(this.state);
      if (context !== this.pageContext) { this.offset = 0; this.pageContext = context; }
      return this.api.getNodes$(100, this.offset);
    }).subscribe(result => {
      this.report = result.value; this.nodes = result.value?.nodes ?? []; this.totalCount = result.value?.total ?? 0;
      this.applyFilter(); this.loading = result.kind === 'loading'; this.error = result.error; this.cd.markForCheck();
    }));
  }
  retry(): void { this.retrySignal.next(); }
  nextPage(): void { if (!this.loading && this.offset + this.nodes.length < this.totalCount) { this.offset += 100; this.retry(); } }
  previousPage(): void { if (!this.loading && this.offset > 0) { this.offset = Math.max(0, this.offset - 100); this.retry(); } }
  applyFilter(): void {
    const q = this.searchQuery.toLowerCase().trim();
    this.filteredNodes = this.nodes.filter(node => {
      if (this.transportFilter === 'v2' && node.transport_v2 !== true) { return false; }
      if (this.transportFilter === 'v1' && node.transport_v2 !== false) { return false; }
      return !q || node.endpoint_id.toLowerCase().includes(q) || node.user_agent.toLowerCase().includes(q)
        || !!(node.asn && String(node.asn).includes(q)) || !!(node.country_code && node.country_code.toLowerCase().includes(q));
    });
    this.cd.markForCheck();
  }
  ngOnDestroy(): void { this.sub.unsubscribe(); this.retrySignal.complete(); }
}
