import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService, PaymentConnectivityOverview } from './payment-connectivity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payment-connectivity-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Payments</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.total_products }} Compatible Apps
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Ways to pay and get paid with Bitcoin.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/payments' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/payments/nwc' | relativeUrl">Wallets</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/inspect' | relativeUrl">Check link</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/compatibility' | relativeUrl">Standards</a>
          <a class="nav-link" [routerLink]="'/payments/lnurl' | relativeUrl">LNURL</a>
          <a class="nav-link" [routerLink]="'/payments/lightning-address' | relativeUrl">Address</a>
          <a class="nav-link" [routerLink]="'/payments/zaps' | relativeUrl">Zaps</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        {{ error }}
      </div>

      <div *ngIf="!loading && overview" class="row g-4">
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Apps</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_products }}</div>
            <div class="small text-muted mt-1">Wallets and apps</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">NWC relays online</div>
            <div class="fs-4 fw-bold text-success mt-1">{{ overview.active_relays }}</div>
            <div class="small text-muted mt-1">Checked directly</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Zaps checked</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.verified_zaps_count | number }}</div>
            <div class="small text-muted mt-1">Matched to invoices</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Apps</h2>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Verified Client &amp; Wallet Applications, scroll horizontally" i18n-aria-label>
              <table class="table table-sm table-hover align-middle">
                <thead>
                  <tr>
                    <th>App</th>
                    <th>Maker</th>
                    <th>Uses NWC</th>
                    <th>Offers NWC</th>
                    <th>LNURL</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let p of overview.featured_products">
                    <td class="fw-bold">{{ p.name }}</td>
                    <td class="text-muted small">{{ p.vendor }}</td>
                    <td>
                      <span class="badge" [ngClass]="p.nwc_client ? 'bg-success' : 'bg-secondary'">
                        {{ p.nwc_client ? 'Yes' : 'No' }}
                      </span>
                    </td>
                    <td>
                      <span class="badge" [ngClass]="p.nwc_wallet_service ? 'bg-success' : 'bg-secondary'">
                        {{ p.nwc_wallet_service ? 'Yes' : 'No' }}
                      </span>
                    </td>
                    <td>
                      <span class="badge" [ngClass]="p.lnurl_pay ? 'bg-success' : 'bg-secondary'">
                        {{ p.lnurl_pay ? 'Yes' : 'No' }}
                      </span>
                    </td>
                    <td class="font-monospace fw-bold text-success">{{ p.compliance_score }}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Keep secrets safe</h2>
            <p class="small text-muted mb-0">
              Wallet Connect links contain a secret. Our checker hides it.
            </p>
            <div class="mt-3">
              <a [routerLink]="'/payments/nwc/inspect' | relativeUrl" class="btn btn-outline-primary btn-sm w-100">
                Check a link &rarr;
              </a>
            </div>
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
export class PaymentConnectivityOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: PaymentConnectivityOverview | null = null;
  private sub?: Subscription;

  constructor(
    private paymentApi: PaymentConnectivityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.paymentApi.getOverview$().subscribe({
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
