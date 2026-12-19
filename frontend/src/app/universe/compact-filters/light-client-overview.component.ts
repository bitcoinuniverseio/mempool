import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CompactFiltersApiService, CompactFilterOverview } from './compact-filters.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-light-client-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Light wallets</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            Block #{{ overview.chain_filter_tip_height }}
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          How light wallets find their payments privately.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle" aria-label="Light wallet pages">
          <a class="nav-link active" [routerLink]="'/network/light-client' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/network/light-client/providers' | relativeUrl">Servers</a>
          <a class="nav-link" [routerLink]="'/network/light-client/filters' | relativeUrl">Filters</a>
          <a class="nav-link" [routerLink]="'/network/light-client/verify' | relativeUrl">Headers</a>
          <a class="nav-link" [routerLink]="'/network/light-client/scan' | relativeUrl">Scan</a>
          <a class="nav-link" [routerLink]="'/network/light-client/privacy' | relativeUrl">Privacy</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        {{ error }}
      </div>

      <div *ngIf="!loading && overview" class="row g-4">
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Servers</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_providers }}</div>
            <div class="small text-muted mt-1">Offering filters</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Checked</div>
            <div class="fs-4 fw-bold text-success mt-1">{{ overview.verified_serving_providers }}</div>
            <div class="small text-muted mt-1">Answered correctly</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Filter type</div>
            <div class="fs-4 fw-bold mt-1 font-monospace">{{ overview.basic_filter_type }}</div>
            <div class="small text-muted mt-1">Basic</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Checkpoints</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_checkpoints }}</div>
            <div class="small text-muted mt-1">Every 1,000 blocks</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 m-0">Servers</h2>
              <a [routerLink]="'/network/light-client/providers' | relativeUrl" class="small text-decoration-none view-all">View all &rarr;</a>
            </div>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Servers, scroll sideways" i18n-aria-label>
              <table class="table table-sm table-hover align-middle">
                <thead>
                  <tr>
                    <th>Address</th>
                    <th>Software</th>
                    <th>Latest block</th>
                    <th>Latency</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let p of overview.recent_providers">
                    <td>
                      <a [routerLink]="['/network/light-client/provider' | relativeUrl, p.provider_id]" class="font-monospace small text-decoration-none">
                        {{ p.address }}:{{ p.port }}
                      </a>
                    </td>
                    <td class="font-monospace small">{{ p.subversion }}</td>
                    <td class="font-monospace small">#{{ p.filter_tip_height }}</td>
                    <td class="small">{{ p.latency_ms }} ms</td>
                    <td>
                      <span class="badge" [ngClass]="p.actual_filter_serving_verified ? 'bg-success' : 'bg-warning text-dark'">
                        {{ p.actual_filter_serving_verified ? 'Checked' : 'Not checked' }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Checkpoints</h2>
            <div *ngFor="let cp of overview.checkpoints_sample" class="p-2 border rounded bg-body mb-2">
              <div class="d-flex justify-content-between">
                <span class="fw-bold small">Height #{{ cp.height }}</span>
              </div>
              <div class="text-muted font-monospace small text-truncate mt-1">
                Header: {{ cp.filter_header }}
              </div>
            </div>
            
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: var(--u-brand-contrast); }
    /* Section links sit beside other controls; keep a full touch target. */
    .view-all { align-items: center; display: inline-flex; min-height: var(--u-touch-target); }
  `],
})
export class LightClientOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: CompactFilterOverview | null = null;
  private sub?: Subscription;

  constructor(
    private cfApi: CompactFiltersApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.cfApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
