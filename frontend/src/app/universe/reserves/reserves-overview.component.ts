import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ReservesApiService, ReservesOverview } from './reserves.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-reserves-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Proof of reserves</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.overall_solvency_percentage == null ? 'Not established' : overview.overall_solvency_percentage + '%' }} covered
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Check proofs that a provider holds the bitcoin it claims.
        </p>
        <p class="text-muted small mb-3" *ngIf="overview?.attestation_source_status === 'unconfigured'">No proofs published yet.</p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/intelligence/reserves' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/intelligence/reserves/providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/intelligence/reserves/verify' | relativeUrl">Check</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        {{ error }}
      </div>

      <div *ngIf="!loading && overview" class="content-body">
        <!-- Metric Cards -->
        <section class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Reserves</div>
              <div class="h4 my-1 text-primary">{{ overview.total_tracked_reserve_sats == null ? 'Unknown' : (overview.total_tracked_reserve_sats / 100000000).toFixed(2) + ' BTC' }}</div>
              <div class="small text-muted">Held on-chain</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Owed to customers</div>
              <div class="h4 my-1 text-secondary">{{ overview.total_tracked_liability_sats == null ? 'Unknown' : (overview.total_tracked_liability_sats / 100000000).toFixed(2) + ' BTC' }}</div>
              <div class="small text-muted">Customer balances</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Coverage</div>
              <div class="h4 my-1 text-success">{{ overview.overall_solvency_percentage == null ? 'Not established' : overview.overall_solvency_percentage + '%' }}</div>
              <div class="small text-muted">Reserves vs. owed</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Providers</div>
              <div class="h4 my-1 text-info">{{ overview.active_providers_count }}</div>
              <div class="small text-muted">Tracked providers</div>
            </div>
          </div>
        </section>

        <!-- Providers List -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h2 class="h5 m-0">Providers</h2>
            <a class="btn btn-sm btn-outline-primary" [routerLink]="'/intelligence/reserves/providers' | relativeUrl">See all</a>
          </div>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Providers, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Proof</th>
                  <th class="text-end">Reserves</th>
                  <th class="text-end">Owed</th>
                  <th class="text-end">Coverage</th>
                  <th class="text-end"><span class="visually-hidden">Action</span></th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let p of overview.providers">
                  <td>
                    <div class="fw-bold">{{ p.name }}</div>
                    <div class="small text-muted">Block {{ p.last_attestation_height ?? 'Unknown' }}</div>
                  </td>
                  <td>
                    <span class="badge bg-secondary text-capitalize">{{ p.category.replace('_', ' ') }}</span>
                  </td>
                  <td>
                    <span class="badge bg-info text-uppercase">{{ p.proof_standard }}</span>
                  </td>
                  <td class="text-end fw-semibold">{{ p.total_reserve_sats == null ? 'Unknown' : (p.total_reserve_sats / 100000000).toFixed(2) + ' BTC' }}</td>
                  <td class="text-end text-muted">{{ p.total_liability_sats == null ? 'Unknown' : (p.total_liability_sats / 100000000).toFixed(2) + ' BTC' }}</td>
                  <td class="text-end">
                    <span class="badge" [ngClass]="p.solvency_ratio_percentage == null ? 'bg-secondary' : p.solvency_ratio_percentage >= 100 ? 'bg-success' : 'bg-danger'">
                      {{ p.solvency_ratio_percentage == null ? 'Not established' : p.solvency_ratio_percentage + '%' }}
                    </span>
                  </td>
                  <td class="text-end">
                    <a class="btn btn-sm btn-primary" [routerLink]="['/intelligence/reserves/provider' | relativeUrl, p.provider_id]">
                      View
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Recent Snapshots -->
        <section class="card p-4 bg-body-tertiary border">
          <h2 class="h5 mb-3">Recent proofs</h2>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Recent proofs, scroll horizontally" i18n-aria-label>
            <table class="table table-sm table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Proof</th>
                  <th>Block</th>
                  <th>Coins</th>
                  <th>Signatures</th>
                  <th class="text-end">Reserves</th>
                  <th class="text-end"><span class="visually-hidden">Action</span></th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let s of overview.recent_snapshots">
                  <td class="fw-bold font-monospace">{{ s.snapshot_id }}</td>
                  <td>{{ s.block_height ?? 'Unknown' }}</td>
                  <td>{{ s.utxo_count ?? 'Unknown' }}</td>
                  <td>{{ s.signature_count | number }}</td>
                  <td class="text-end fw-semibold">{{ s.total_reserve_sats == null ? 'Unknown' : (s.total_reserve_sats / 100000000).toFixed(2) + ' BTC' }}</td>
                  <td class="text-end">
                    <a class="btn btn-sm btn-outline-secondary" [routerLink]="['/intelligence/reserves/snapshot' | relativeUrl, s.snapshot_id]">
                      Details
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .intelligence-page {
      padding: 1.5rem 1rem 3rem;
    }
  `]
})
export class ReservesOverviewComponent implements OnInit, OnDestroy {
  public overview: ReservesOverview | null = null;
  public loading = true;
  public error = '';

  private sub?: Subscription;

  constructor(
    private reservesApi: ReservesApiService,
    private cd: ChangeDetectorRef,
  ) {}

  public ngOnInit(): void {
    this.sub = this.reservesApi.getOverview().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cd.markForCheck();
      },
      error: (err) => {
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cd.markForCheck();
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
