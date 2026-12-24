import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { BlockPropagationApiService, branchVerdict } from './block-propagation.service';
import { BlockPropagationOverview, BlockPropagationObservation, CompactBlockDetail, ForkRaceRecord, FibreObservation } from './block-propagation.models';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-overview', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  template: `
  <div class="container-xl py-4"><h1 class="h2 mb-3">Block relay</h1><nav class="nav nav-pills gap-2 mb-4" aria-label="Block relay pages">
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks' | relativeUrl">Overview</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks/live' | relativeUrl">Live</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/compact-blocks' | relativeUrl">Compact</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fork-races' | relativeUrl">Races</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/stale-tips' | relativeUrl">Orphans</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fibre' | relativeUrl">Fast relay</a></nav>
  
  <div *ngIf="loading" role="status" aria-busy="true">Loading…</div>
  <div *ngIf="loadError" class="text-muted" role="status">{{ loadError }}</div>
  <section *ngIf="overview"><h2 class="h5">Summary</h2><dl>
<dt>Sensors</dt><dd>{{ overview.active_sensors_count }}</dd>
<dt>Time to reach half</dt><dd>{{ overview.average_propagation_time_50_pct_ms }} ms</dd>
<dt>Time to reach 90%</dt><dd>{{ overview.average_propagation_time_90_pct_ms }} ms</dd>
<dt>Rebuilt without refetch</dt><dd>{{ overview.reconstruction_success_rate_pct }}%</dd></dl>
<div class="table-responsive" tabindex="0" role="region" aria-label="Recent blocks, scroll sideways"><table class="table table-hover"><thead><tr><th>Height</th><th>Hash</th><th>Transactions</th><th>Half (ms)</th><th>90% (ms)</th><th>Refetched</th><th>Seen via</th></tr></thead><tbody><tr *ngFor="let b of overview.recent_blocks"><td>{{ b.height }}</td><td><a [routerLink]="['/network/blocks' | relativeUrl, b.block_hash]">{{ b.block_hash | slice:0:18 }}…</a></td><td>{{ b.tx_count }}</td><td>{{ b.time_to_50_pct_sensors_ms }}</td><td>{{ b.time_to_90_pct_sensors_ms }}</td><td>{{ b.fallback_to_full_block_count }}</td><td><span *ngFor="let s of b.sensor_observations">{{ s.sensor_id }}: {{ s.relay_mechanism }}<br></span></td></tr></tbody></table></div>
<p *ngIf="!overview.recent_blocks.length">No recent blocks to show yet.</p></section></div>
  `
})
export class BlockPropagationOverviewComponent implements OnInit, OnDestroy {
  overview: BlockPropagationOverview | null = null;
  loading = false;
  loadError: string | null = null;
  readonly verdict = branchVerdict;
  private request?: Subscription;
  constructor(private api: BlockPropagationApiService) {}
  ngOnInit(): void {
    this.request = watchPropagation(this.api.networkChanged$ ?? of(''), () => this.api.getOverview$(), state => {
      this.overview = state.value; this.loading = state.loading; this.loadError = state.error;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
