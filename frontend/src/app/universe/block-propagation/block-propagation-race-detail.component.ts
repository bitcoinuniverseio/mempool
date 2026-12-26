import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, of, combineLatest } from 'rxjs';
import { BlockPropagationApiService, branchVerdict } from './block-propagation.service';
import { BlockPropagationOverview, BlockPropagationObservation, CompactBlockDetail, ForkRaceRecord, FibreObservation } from './block-propagation.models';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-race-detail', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  template: `
  <div class="container-xl py-4"><h1 class="h2 mb-3">Block race</h1><nav class="nav nav-pills gap-2 mb-4" aria-label="Block relay pages">
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks' | relativeUrl">Overview</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks/live' | relativeUrl">Live</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/compact-blocks' | relativeUrl">Compact</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fork-races' | relativeUrl">Races</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/stale-tips' | relativeUrl">Orphans</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fibre' | relativeUrl">Fast relay</a></nav>
  
  <div *ngIf="loading" role="status" aria-busy="true">Loading…</div>
  <div *ngIf="loadError" class="text-muted" role="status">{{ loadError }}</div>
  <section *ngIf="race"><h2 class="h5">{{ race.race_id }}: height {{ race.divergence_height }}</h2>
<p>Seen {{ race.discovered_at_utc | date:'medium' }}. Result: <strong>{{ race.resolution_status }}</strong></p>
<div class="card p-3 mb-3" *ngFor="let b of race.branches"><h3 class="h6">{{ b.branch_id }}: {{ verdict(race, b) }}</h3><code class="text-break">{{ b.tip_block_hash }}</code>
<p>Height {{ b.tip_height }}; total work {{ b.accumulated_work }}</p><p>First seen by {{ b.first_observed_sensor_id }} at {{ b.first_observed_utc | date:'medium' }}</p><p>Pool: {{ b.mined_by_pool || 'Not reported' }}</p></div>
<ul><li *ngFor="let note of race.notes">{{ note }}</li></ul></section></div>
  `
})
export class BlockPropagationRaceDetailComponent implements OnInit, OnDestroy {
  race: ForkRaceRecord | null = null;
  loading = false;
  loadError: string | null = null;
  readonly verdict = branchVerdict;
  private request?: Subscription;
  constructor(private route: ActivatedRoute, private api: BlockPropagationApiService) {}
  ngOnInit(): void {
    this.request = watchPropagation(combineLatest([this.api.networkChanged$ ?? of(''), this.route.paramMap]), ([, params]) => this.api.getForkRace$(params.get('raceId') || ''), state => {
      this.race = state.value; this.loading = state.loading; this.loadError = state.error;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
