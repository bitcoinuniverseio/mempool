import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-multiparty-policies',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Wallet policies</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Help hardware wallets show and confirm complex spending rules.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/tools/multiparty' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/musig2' | relativeUrl">MuSig2</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/bsms' | relativeUrl">Setup</a>
          <a class="nav-link active" [routerLink]="'/tools/multiparty/policies' | relativeUrl">Policies</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/labels' | relativeUrl">Labels</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/compatibility' | relativeUrl">Devices</a>
        </nav>
      </header>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">How it is built</h2>
            <p class="small text-muted mb-3">
              Splits a wallet into a short template and keys for small screens.
            </p>

            <div class="p-3 border rounded bg-body font-monospace small mb-3">
              <div class="text-muted mb-1">// Policy Template:</div>
              wsh(thresh(2,pk(@0/**),pk(@1/**),older(12960)))
            </div>

            <div class="p-3 border rounded bg-body font-monospace small mb-3">
              <div class="text-muted mb-1">// Keys Vector:</div>
              [0]: [73c5da0a/48'/0'/0'/2']xpub6E...<br>
              [1]: [f54c9d21/48'/0'/0'/2']xpub6F...
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Register on a device</h2>
            <div class="alert alert-info py-2 px-3 small mb-3">
              Registering stops change from being sent elsewhere.
            </div>
            <ul class="list-group list-group-flush small text-muted">
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; You confirm the wallet once on the device.
              </li>
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; When signing, the device knows the wallet is already registered.
              </li>
              <li class="list-group-item bg-transparent px-0 py-2">
                &bull; Supported natively by Ledger Bitcoin App v2.1+, BitBox02 v9.15+, and Coldcard Edge.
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
export class MultipartyPoliciesComponent {}
