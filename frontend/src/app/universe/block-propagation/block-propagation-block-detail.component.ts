import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, of, combineLatest } from 'rxjs';
import { BlockPropagationApiService, branchVerdict } from './block-propagation.service';
import { BlockPropagationOverview, BlockPropagationObservation, CompactBlockDetail, ForkRaceRecord, FibreObservation } from './block-propagation.models';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-block-detail', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  template: `
  <div class="container-xl py-4"><h1 class="h2 mb-3">Block details</h1><nav class="nav nav-pills gap-2 mb-4" aria-label="Block relay pages">
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks' | relativeUrl">Overview</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks/live' | relativeUrl">Live</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/compact-blocks' | relativeUrl">Compact</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fork-races' | relativeUrl">Races</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/stale-tips' | relativeUrl">Orphans</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fibre' | relativeUrl">Fast relay</a></nav>
  
  <div *ngIf="loading" role="status" aria-busy="true">Loading…</div>
  <div *ngIf="loadError" class="text-muted" role="status">{{ loadError }}</div>
  <section *ngIf="block"><h2 class="h5">Block {{ block.height }}</h2><p class="font-monospace text-break">{{ block.block_hash }}</p>
<dl><dt>Transactions / size</dt><dd>{{ block.tx_count }} / {{ block.block_size_bytes }} bytes</dd>
<dt>Time to reach 50% / 90% / 100%</dt><dd>{{ block.time_to_50_pct_sensors_ms }} / {{ block.time_to_90_pct_sensors_ms }} / {{ block.time_to_100_pct_sensors_ms }} ms</dd>
<dt>Average rebuild time</dt><dd>{{ block.average_reconstruction_duration_ms }} ms</dd>
<dt>Refetched / ID clashes</dt><dd>{{ block.fallback_to_full_block_count }} / {{ block.short_id_collision_count }}</dd></dl>

<div class="table-responsive" tabindex="0" role="region" aria-label="Sensors, scroll sideways"><table class="table table-hover"><thead><tr><th>Sensor</th><th>Region</th><th>Via</th><th>First seen (ms)</th><th>Checked (ms)</th></tr></thead><tbody><tr *ngFor="let s of block.sensor_observations"><td>{{ s.sensor_id }}</td><td>{{ s.region }}</td><td>{{ s.relay_mechanism }}</td><td>{{ s.stages.header_first_seen_ms }}</td><td>{{ s.stages.validation_complete_ms }}</td></tr></tbody></table></div></section></div>
  `
})
export class BlockPropagationBlockDetailComponent implements OnInit, OnDestroy {
  block: BlockPropagationObservation | null = null;
  loading = false;
  loadError: string | null = null;
  readonly verdict = branchVerdict;
  private request?: Subscription;
  constructor(private route: ActivatedRoute, private api: BlockPropagationApiService) {}
  ngOnInit(): void {
    this.request = watchPropagation(combineLatest([this.api.networkChanged$ ?? of(''), this.route.paramMap]), ([, params]) => this.api.getBlock$(params.get('blockHash') || ''), state => {
      this.block = state.value; this.loading = state.loading; this.loadError = state.error;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
