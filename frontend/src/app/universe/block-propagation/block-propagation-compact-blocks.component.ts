import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { BlockPropagationApiService, branchVerdict } from './block-propagation.service';
import { BlockPropagationOverview, BlockPropagationObservation, CompactBlockDetail, ForkRaceRecord, FibreObservation } from './block-propagation.models';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-compact-blocks', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  template: `
  <div class="container-xl py-4"><h1 class="h2 mb-3">Compact blocks</h1><nav class="nav nav-pills gap-2 mb-4" aria-label="Block relay pages">
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks' | relativeUrl">Overview</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/blocks/live' | relativeUrl">Live</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/compact-blocks' | relativeUrl">Compact</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fork-races' | relativeUrl">Races</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/stale-tips' | relativeUrl">Orphans</a>
<a class="nav-link" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="'/network/fibre' | relativeUrl">Fast relay</a></nav>
  
  <div *ngIf="loading" role="status" aria-busy="true">Loading…</div>
  <div *ngIf="loadError" class="text-muted" role="status">{{ loadError }}</div>
  <section *ngIf="compactBlocks"><div class="table-responsive" tabindex="0" role="region" aria-label="Compact blocks, scroll sideways"><table class="table table-hover"><thead><tr><th>Height</th><th>Hash</th><th>Version</th><th>Sent / Short IDs</th><th>Missing / Clashes</th><th>Rebuilt</th><th>Checks</th><th>Refetched</th></tr></thead><tbody><tr *ngFor="let cb of compactBlocks"><td>{{ cb.height }}</td><td><a [routerLink]="['/network/blocks' | relativeUrl, cb.block_hash]">{{ cb.block_hash | slice:0:18 }}…</a></td><td>{{ cb.bip152_version }}</td><td>{{ cb.prefilled_tx_count }} / {{ cb.short_id_count }}</td><td>{{ cb.missing_tx_count }} / {{ cb.collision_count }}</td><td>{{ cb.reconstruction_success ? 'Yes' : 'No' }}</td><td>{{ cb.merkle_root_verified ? 'Passed' : 'Not checked' }} / {{ cb.witness_commitment_verified ? 'Passed' : 'Not checked' }}</td><td>{{ cb.full_block_fallback ? 'Yes' : 'No' }}</td></tr></tbody></table></div><p *ngIf="!compactBlocks.length">No compact blocks to show yet.</p></section></div>
  `
})
export class BlockPropagationCompactBlocksComponent implements OnInit, OnDestroy {
  compactBlocks: CompactBlockDetail[] | null = null;
  loading = false;
  loadError: string | null = null;
  readonly verdict = branchVerdict;
  private request?: Subscription;
  constructor(private api: BlockPropagationApiService) {}
  ngOnInit(): void {
    this.request = watchPropagation(this.api.networkChanged$ ?? of(''), () => this.api.getCompactBlocks$(), state => {
      this.compactBlocks = state.value; this.loading = state.loading; this.loadError = state.error;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
