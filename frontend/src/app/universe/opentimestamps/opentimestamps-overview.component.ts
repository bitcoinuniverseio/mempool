import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { OpenTimestampsApiService, TimestampsOverview } from './opentimestamps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * The timestamps overview. Every figure is this deployment's own record: the
 * digests stamped here, how many of them a calendar has anchored in Bitcoin,
 * and which allowlisted calendars answered when last asked.
 */
@Component({
  selector: 'app-opentimestamps-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl py-4">
      <div class="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-3 pb-2 border-bottom">
        <div>
          <h1 class="h2 mb-1">OpenTimestamps</h1>
          <p class="text-muted mb-0">Prove a file existed at a point in time.</p>
        </div>
        <div class="d-flex gap-2">
          <a [routerLink]="'/tools/timestamp/stamp' | relativeUrl" class="btn btn-primary btn-sm">Stamp a file</a>
          <a [routerLink]="'/tools/timestamp/verify' | relativeUrl" class="btn btn-outline-primary btn-sm">Check a proof</a>
        </div>
      </div>

      <nav class="nav nav-tabs mb-4" aria-label="Timestamp pages">
        <a class="nav-link active" [routerLink]="'/tools/timestamp' | relativeUrl" aria-current="page">Overview</a>
        <a class="nav-link" [routerLink]="'/tools/timestamp/stamp' | relativeUrl">Stamp</a>
        <a class="nav-link" [routerLink]="'/tools/timestamp/verify' | relativeUrl">Check</a>
        <a class="nav-link" [routerLink]="'/intelligence/timestamps/calendars' | relativeUrl">Calendars</a>
        <a class="nav-link" [routerLink]="'/intelligence/timestamps/batches' | relativeUrl">Anchors</a>
      </nav>

      <p class="text-muted" role="alert" *ngIf="loadError">{{ loadError }}</p>
      <p class="text-muted" *ngIf="loading" role="status">Loading…</p>

      <ng-container *ngIf="overview">
        <p class="text-muted small" role="note" *ngIf="overview.storage === 'memory'">Records here are lost on restart.</p>
        <p class="text-muted small" role="status" *ngIf="!overview.calendars_configured">Stamping is not available right now. Checking still works.</p>

        <div class="row g-3 mb-4">
          <div class="col-6 col-md-3">
            <div class="card p-3 h-100">
              <div class="text-muted small">Stamped</div>
              <div class="display-6 fw-bold my-1">{{ overview.total_proofs_tracked | number }}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="card p-3 h-100">
              <div class="text-muted small">Confirmed</div>
              <div class="display-6 fw-bold my-1">{{ overview.bitcoin_confirmed_proofs === null ? 'Unknown' : (overview.bitcoin_confirmed_proofs | number) }}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="card p-3 h-100">
              <div class="text-muted small">Waiting</div>
              <div class="display-6 fw-bold my-1">{{ overview.pending_calendar_attestations | number }}</div>
            </div>
          </div>
          <div class="col-6 col-md-3">
            <div class="card p-3 h-100">
              <div class="text-muted small">Latest block</div>
              <div class="display-6 fw-bold my-1">{{ overview.latest_anchored_block_height ?? 'None yet' }}</div>
              <div class="small text-muted">{{ overview.active_calendar_servers }} calendar{{ overview.active_calendar_servers === 1 ? '' : 's' }} online</div>
            </div>
          </div>
        </div>

        <div class="card mb-4">
          <div class="card-header d-flex justify-content-between align-items-center">
            <h2 class="h5 mb-0">Recent anchors</h2>
            <a [routerLink]="'/intelligence/timestamps/batches' | relativeUrl" class="small">All anchors</a>
          </div>
          <p class="text-muted p-3 mb-0" *ngIf="!overview.recent_anchors?.length">No anchors yet.</p>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Recent anchors, scroll horizontally" i18n-aria-label *ngIf="overview.recent_anchors?.length">
            <table class="table table-hover mb-0">
              <thead>
                <tr>
                  <th>Calendar</th>
                  <th>Block</th>
                  <th>Proofs</th>
                  <th>Merkle root</th>
                  <th>Anchored</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let anchor of overview.recent_anchors">
                  <td>{{ anchor.calendar_id }}</td>
                  <td class="fw-bold">{{ anchor.block_height }}</td>
                  <td>{{ anchor.leaf_count | number }}</td>
                  <td class="font-monospace text-muted" [title]="anchor.merkle_root">{{ anchor.merkle_root | slice:0:16 }}&hellip;</td>
                  <td class="small">{{ anchor.anchored_at | date:'short' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .metric-proven { color: var(--u-state-proven); }
  `],
})
export class OpenTimestampsOverviewComponent implements OnInit, OnDestroy {
  private subscription?: Subscription;
  public ngOnDestroy(): void { this.subscription?.unsubscribe(); }
  public overview: TimestampsOverview | null = null;
  public loadError: string | null = null;
  public loading = true;

  constructor(private api: OpenTimestampsApiService) {}

  public ngOnInit(): void {
    this.subscription = this.api.watch(() => this.api.getOverview$()).subscribe(state => {
      this.loading = state.loading;
      this.loadError = state.error ? loadFailureMessage(classifyLoadFailure(state.error)) : null;
      this.overview = state.value;

    });
  }
}
