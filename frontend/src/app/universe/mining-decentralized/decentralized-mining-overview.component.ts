import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DecentralizedMiningApiService, DecentralizedMiningOverview } from './decentralized-mining.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-decentralized-mining-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Decentralised mining</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.total_miners_active }} miners
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Pools where miners pick their own transactions.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle" aria-label="Mining pages">
          <a class="nav-link active" [routerLink]="'/mining/decentralized' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/datum' | relativeUrl">DATUM</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/p2pool' | relativeUrl">P2Pool</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/braidpool' | relativeUrl">Braidpool</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/compare' | relativeUrl">Compare</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        Not available right now.
      </div>

      <div *ngIf="!loading && overview" class="row g-4">
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Shares</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_shares_observed | number }}</div>
            <div class="small text-muted mt-1">Across 3 pools</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Miners</div>
            <div class="fs-4 fw-bold mt-1 text-success">{{ overview.total_miners_active }}</div>
            <div class="small text-muted mt-1">Active now</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Hashrate</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.estimated_hashrate_ph }} PH/s</div>
            <div class="small text-muted mt-1">Estimated total</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Own blocks</div>
            <div class="fs-4 fw-bold text-primary mt-1">{{ overview.template_autonomy_percent }}%</div>
            <div class="small text-muted mt-1">Miners who pick their own transactions</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Recent shares</h2>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Recent shares, scroll sideways" i18n-aria-label>
              <table class="table table-sm table-hover align-middle">
                <thead>
                  <tr>
                    <th>Share</th>
                    <th>Pool</th>
                    <th>Height</th>
                    <th>Miner</th>
                    <th>Seen</th>
                    <th><span class="visually-hidden">Details</span></th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let s of overview.recent_shares">
                    <td class="font-monospace small text-truncate" style="max-width: 140px;">{{ s.share_id }}</td>
                    <td>
                      <span class="badge" [ngClass]="s.protocol === 'datum' ? 'bg-primary' : s.protocol === 'p2pool' ? 'bg-success' : 'bg-info text-dark'">
                        {{ s.protocol | uppercase }}
                      </span>
                    </td>
                    <td class="font-monospace">#{{ s.share_height }}</td>
                    <td class="font-monospace small text-truncate" style="max-width: 140px;">{{ s.miner_identity }}</td>
                    <td class="small">{{ s.observed_at }}</td>
                    <td>
                      <a [routerLink]="['/mining/decentralized/share' | relativeUrl, s.share_id]" class="btn btn-sm btn-outline-primary">
                        View
                      </a>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">How they work</h2>
            <div class="p-3 border rounded bg-body mb-2">
              <div class="fw-bold">DATUM</div>
              <p class="small text-muted mb-0">Miners build blocks; the pool only pays out.</p>
            </div>
            <div class="p-3 border rounded bg-body mb-2">
              <div class="fw-bold">P2Pool v2</div>
              <p class="small text-muted mb-0">Miners share work with each other and are paid directly.</p>
            </div>
            <div class="p-3 border rounded bg-body">
              <div class="fw-bold">Braidpool</div>
              <p class="small text-muted mb-0">Like P2Pool, but no miner's work is wasted.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: var(--u-brand-contrast); }
  `],
})
export class DecentralizedMiningOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: DecentralizedMiningOverview | null = null;
  private sub?: Subscription;

  constructor(
    private miningApi: DecentralizedMiningApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.miningApi.getOverview$().subscribe({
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
