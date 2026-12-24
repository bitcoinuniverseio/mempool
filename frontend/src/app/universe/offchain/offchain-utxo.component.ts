import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OffchainApiService, OffchainOverview } from './offchain.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-offchain-utxo',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Off-chain recovery</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.total_operators }} operators
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Check backups and recovery for statechains and CoinSwaps.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/offchain/utxo' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/offchain/statechains/operators' | relativeUrl">Statechains</a>
          <a class="nav-link" [routerLink]="'/offchain/statechains/verify' | relativeUrl">Check transfer</a>
          <a class="nav-link" [routerLink]="'/offchain/coinswap' | relativeUrl">CoinSwap</a>
          <a class="nav-link" [routerLink]="'/offchain/coinswap/inspect' | relativeUrl">Check swap</a>
          <a class="nav-link" [routerLink]="'/offchain/recovery' | relativeUrl">Recover</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        Not available right now.
      </div>

      <p *ngIf="overview">{{ overview.registry?.scope }} Source identifier: {{ overview.registry?.source }}. Configured CoinSwap makers: {{ overview.configured_coinswap_makers ?? 'Unknown' }}. Active makers: Unknown.</p>
      <div *ngIf="!loading && overview" class="row g-4">
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Operators</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_operators }}</div>
            <div class="small text-success mt-1">Operational status unknown</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Offers</div>
            <div class="fs-4 fw-bold mt-1">Unknown</div>
            <div class="small text-muted mt-1">Statechain and CoinSwap</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Recovery paths</div>
            <div class="fs-4 fw-bold mt-1">Unknown</div>
            <div class="small text-muted mt-1">Ways to exit on your own</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 m-0">Operators</h2>
              <a [routerLink]="'/offchain/statechains/operators' | relativeUrl" class="small text-decoration-none">View All &rarr;</a>
            </div>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Operators, scroll horizontally" i18n-aria-label>
              <table class="table table-sm table-hover align-middle">
                <thead>
                  <tr>
                    <th>Operator</th>
                    <th>Protocol</th>
                    <th>Endpoint</th>
                    <th>Fee</th>
                    <th>Health</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let op of overview.featured_operators">
                    <td>
                      <a [routerLink]="['/offchain/statechains/operator' | relativeUrl, op.operator_id]" class="fw-bold text-decoration-none">
                        {{ op.display_name }}
                      </a>
                    </td>
                    <td>
                      <span class="badge bg-secondary">{{ op.protocol }}</span>
                    </td>
                    <td class="font-monospace small text-truncate" style="max-width: 180px;">
                      {{ op.endpoint }}
                    </td>
                    <td class="small">{{ op.published_terms.fee_rate_basis_points ?? 'Unknown' }}</td>
                    <td>
                      <span class="badge" [ngClass]="op.health === 'healthy' ? 'bg-success' : 'bg-warning text-dark'">
                        {{ op.health | uppercase }}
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
            <h2 class="h5 mb-3">Stay safe</h2>
            <div class="alert alert-info py-2 px-3 small mb-3">
              Always check transfers yourself.
            </div>
            <ul class="list-group list-group-flush small text-muted">
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; We never ask for keys or seed phrases.
              </li>
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; Check the time locks on every transfer.
              </li>
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; An onion address alone does not keep you private.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: #fff; }
  `],
})
export class OffchainUtxoComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: OffchainOverview | null = null;
  private sub?: Subscription;

  constructor(
    private offchainApi: OffchainApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.offchainApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = 'Not available right now.';
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
