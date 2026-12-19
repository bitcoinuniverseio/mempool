import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payment-lightning-address',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Lightning Address</h1>
          
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Email-style addresses that receive Lightning payments.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/payments' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/payments/nwc' | relativeUrl">Wallets</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/inspect' | relativeUrl">Check link</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/compatibility' | relativeUrl">Standards</a>
          <a class="nav-link" [routerLink]="'/payments/lnurl' | relativeUrl">LNURL</a>
          <a class="nav-link active" [routerLink]="'/payments/lightning-address' | relativeUrl">Address</a>
          <a class="nav-link" [routerLink]="'/payments/zaps' | relativeUrl">Zaps</a>
        </nav>
      </header>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">How it works</h2>
            <div class="d-flex flex-column gap-3">
              <div class="p-3 border rounded bg-body">
                <div class="fw-bold">1. Read the address</div>
                <p class="small text-muted mb-0 mt-1 font-monospace">alice@stacker.news &rarr; name: alice, domain: stacker.news</p>
              </div>

              <div class="p-3 border rounded bg-body">
                <div class="fw-bold">2. Ask the server</div>
                <p class="small text-muted mb-0 mt-1 font-monospace">GET https://stacker.news/.well-known/lnurlp/alice</p>
              </div>

              <div class="p-3 border rounded bg-body">
                <div class="fw-bold">3. Get an invoice</div>
                <p class="small text-muted mb-0 mt-1">Your wallet asks for an invoice for the amount.</p>
              </div>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Safety</h2>
            <ul class="list-group list-group-flush small text-muted">
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; Only secure (HTTPS) addresses are used.
              </li>
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; Private and local network addresses are blocked.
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
export class PaymentLightningAddressComponent {}
