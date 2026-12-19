import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { QuantumApiService, QuantumOverview } from './quantum.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-quantum-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Quantum readiness</h1>
          <span class="badge bg-warning text-dark" *ngIf="overview">
            {{ overview.exposed_supply_percentage }}% at risk
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Which coins a future quantum computer could put at risk.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/intelligence/quantum' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/pqsb' | relativeUrl">Quantum-safe</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/exposure' | relativeUrl">Scripts</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/history' | relativeUrl">Timeline</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/audit' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/migration' | relativeUrl">Plan</a>
        </nav>
      </header>

      <section class="card p-3 mb-4 bg-body-tertiary border d-flex flex-md-row align-items-md-center justify-content-between gap-3" aria-label="Quantum-safe spends">
        <div>
          <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
            <h2 class="h6 m-0">Quantum-safe spends</h2>
          </div>
          <p class="small text-muted mb-0">
            Quantum-safe test spends seen on Bitcoin mainnet.
          </p>
        </div>
        <a class="btn btn-sm btn-primary text-nowrap" [routerLink]="'/intelligence/quantum/pqsb' | relativeUrl">View spends</a>
      </section>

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
              <div class="text-muted small">All coins</div>
              <div class="h4 my-1 text-primary">{{ overview.total_utxo_count | number }}</div>
              <div class="small text-muted">Whole chain</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Coins at risk</div>
              <div class="h4 my-1 text-danger">{{ overview.exposed_utxo_count | number }}</div>
              <div class="small text-muted">Public key is visible</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Bitcoin at risk</div>
              <div class="h4 my-1 text-warning">{{ (overview.exposed_sats / 100000000).toFixed(2) | number }} BTC</div>
              <div class="small text-muted">{{ overview.exposed_supply_percentage }}% of all bitcoin</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Safer bitcoin</div>
              <div class="h4 my-1 text-success">{{ (100 - overview.exposed_supply_percentage).toFixed(2) }}%</div>
              <div class="small text-muted">Public key is hidden</div>
            </div>
          </div>
        </section>

        <!-- Cohorts Breakdown Table -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <h2 class="h5 mb-3">Risk by script</h2>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Risk by script, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Script</th>
                  <th class="text-end">Coins</th>
                  <th class="text-end">At risk</th>
                  <th class="text-end">BTC at risk</th>
                  <th class="text-end">Share</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of overview.cohorts">
                  <td class="fw-bold">{{ c.script_type }}</td>
                  <td class="text-end">{{ c.total_utxos | number }}</td>
                  <td class="text-end">{{ c.exposed_utxos | number }}</td>
                  <td class="text-end fw-semibold">{{ (c.exposed_sats / 100000000).toFixed(2) | number }} BTC</td>
                  <td class="text-end">
                    <span class="badge" [ngClass]="c.exposed_percentage > 50 ? 'bg-danger' : c.exposed_percentage > 0 ? 'bg-warning text-dark' : 'bg-success'">
                      {{ c.exposed_percentage.toFixed(1) }}%
                    </span>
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
    .nav-link {
      color: inherit;
      padding: 0.4rem 0.8rem;
      border-radius: 0.375rem;
    }
    .nav-link.active {
      background-color: var(--bs-primary, #f7931a);
      color: #fff;
    }
  `],
})
export class QuantumOverviewComponent implements OnInit, OnDestroy {
  overview: QuantumOverview | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: QuantumApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getOverview$().subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
