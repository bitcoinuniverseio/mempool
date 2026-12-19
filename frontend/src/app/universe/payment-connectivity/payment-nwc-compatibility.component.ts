import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payment-nwc-compatibility',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Wallet Connect standards</h1>
          
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          What each message type does.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/payments' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/payments/nwc' | relativeUrl">Wallets</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/inspect' | relativeUrl">Check link</a>
          <a class="nav-link active" [routerLink]="'/payments/nwc/compatibility' | relativeUrl">Standards</a>
          <a class="nav-link" [routerLink]="'/payments/lnurl' | relativeUrl">LNURL</a>
          <a class="nav-link" [routerLink]="'/payments/lightning-address' | relativeUrl">Address</a>
          <a class="nav-link" [routerLink]="'/payments/zaps' | relativeUrl">Zaps</a>
        </nav>
      </header>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Message types</h2>
            <div class="table-responsive" tabindex="0">
              <table class="table table-sm table-bordered mb-0">
                <thead class="table-light">
                  <tr>
                    <th>Kind</th>
                    <th>Name</th>
                    <th>Goes</th>
                  </tr>
                </thead>
                <tbody class="small font-monospace">
                  <tr>
                    <td>13194</td>
                    <td>Info</td>
                    <td>Wallet &rarr; app (what it can do)</td>
                  </tr>
                  <tr>
                    <td>23194</td>
                    <td>Request</td>
                    <td>App &rarr; wallet (command)</td>
                  </tr>
                  <tr>
                    <td>23195</td>
                    <td>Response</td>
                    <td>Wallet &rarr; app (result)</td>
                  </tr>
                  <tr>
                    <td>23196</td>
                    <td>Notification</td>
                    <td>Wallet &rarr; app (payment received)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Encryption</h2>
            <p class="small text-muted mb-3">
              The old encryption is weak. Wallets should move to the newer one.
            </p>
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Commands</div>
              <div class="d-flex flex-wrap gap-1 mt-1">
                <span class="badge bg-secondary font-monospace">pay_invoice</span>
                <span class="badge bg-secondary font-monospace">make_invoice</span>
                <span class="badge bg-secondary font-monospace">lookup_invoice</span>
                <span class="badge bg-secondary font-monospace">get_balance</span>
                <span class="badge bg-secondary font-monospace">get_budget</span>
                <span class="badge bg-secondary font-monospace">list_transactions</span>
              </div>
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
export class PaymentNwcCompatibilityComponent {}
