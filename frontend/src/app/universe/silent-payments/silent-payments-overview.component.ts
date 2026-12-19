import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { EMPTY, Subscription } from 'rxjs';
import { catchError, distinctUntilChanged, startWith, switchMap } from 'rxjs/operators';
import { SilentPaymentsApiService, SilentPaymentCoverageOverview } from './silent-payments.service';

@Component({
  selector: 'app-silent-payments-overview',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Silent payments</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          One public address, a fresh one for every payment.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="api.path('/payments/silent')">Overview</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/scan')">Scan</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/address')">Check</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/psbt')">PSBT</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/coverage')">Coverage</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        {{ error }}
      </div>

      <div *ngIf="!loading && overview" class="content-body">
        <!-- Top Metrics Cards -->
        <section class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Latest block</div>
              <div class="h4 my-1 text-primary">{{ overview.latest_indexed_height | number }}</div>
              <div class="small text-muted">{{ overview.status === 'current' ? 'Up to date' : 'Catching up.' }}</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Blocks scanned</div>
              <div class="h4 my-1 text-success">{{ overview.total_indexed_blocks | number }}</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Possible payments</div>
              <div class="h4 my-1 text-info">{{ overview.total_candidate_outputs | number }}</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Wallets</div>
              <div class="h4 my-1 text-warning">Unknown</div>
              <div class="small text-muted">No data yet</div>
            </div>
          </div>
        </section>

        <!-- Ecosystem Support Registry -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <h2 class="h5 mb-3">Wallet support</h2>
          <p *ngIf="!overview.support_claims.length">No wallet data yet.</p><div class="table-responsive" tabindex="0" role="region" aria-label="Wallet support, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Wallet</th>
                  <th>Send</th>
                  <th>Receive</th>
                  <th>Send PSBT</th>
                  <th>Spend PSBT</th>
                  <th class="text-end">Version</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let claim of overview.support_claims">
                  <td class="fw-bold">{{ claim.name }}</td>
                  <td>
                    <span class="badge" [ngClass]="claim.send_supported ? 'bg-success' : 'bg-secondary'">
                      {{ claim.send_supported ? 'Supported' : 'No' }}
                    </span>
                  </td>
                  <td>
                    <span class="badge" [ngClass]="claim.receive_supported ? 'bg-success' : 'bg-secondary'">
                      {{ claim.receive_supported ? 'Supported' : 'No' }}
                    </span>
                  </td>
                  <td>
                    <span class="badge" [ngClass]="claim.bip375_send_psbt ? 'bg-primary' : 'bg-secondary'">
                      {{ claim.bip375_send_psbt ? 'Supported' : 'No' }}
                    </span>
                  </td>
                  <td>
                    <span class="badge" [ngClass]="claim.bip376_spend_psbt ? 'bg-primary' : 'bg-secondary'">
                      {{ claim.bip376_spend_psbt ? 'Supported' : 'No' }}
                    </span>
                  </td>
                  <td class="text-end text-muted small"><code>{{ claim.verified_version }}</code><br><a [href]="claim.evidence_url" target="_blank" rel="noopener noreferrer">{{ claim.status }}</a><br>{{ claim.updated_at | date }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    :host .text-muted, :host .form-control::placeholder {
      color: var(--u-text-muted, #a99cb5) !important;
      opacity: 1;
    }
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
export class SilentPaymentsOverviewComponent implements OnInit, OnDestroy {
  overview: SilentPaymentCoverageOverview | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    public api: SilentPaymentsApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.networkChanges$.pipe(startWith(this.api.network), distinctUntilChanged(), switchMap(() => {
        this.loading = true; this.overview = null; this.error = null;
        return this.api.getCoverage$().pipe(catchError(err => {
          this.error = 'Not available right now.';
          this.loading = false; this.cd.markForCheck(); return EMPTY;
        }));
      })).subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = 'Not available right now.';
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
