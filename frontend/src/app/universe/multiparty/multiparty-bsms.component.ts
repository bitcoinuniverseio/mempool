import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-multiparty-bsms',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Multisig setup</h1>
          <span class="badge bg-primary">Hardware Coordinator</span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Set up a multisig wallet safely across hardware devices.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/tools/multiparty' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/musig2' | relativeUrl">MuSig2 Coordinator</a>
          <a class="nav-link active" [routerLink]="'/tools/multiparty/bsms' | relativeUrl">BSMS Setup (BIP129)</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/policies' | relativeUrl">Wallet Policies (BIP388)</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/labels' | relativeUrl">Labels (BIP329)</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/compatibility' | relativeUrl">Hardware Matrix</a>
        </nav>
      </header>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">BSMS Workflow Rounds</h2>
            <div class="d-flex flex-column gap-3">
              <div class="p-3 border rounded bg-body">
                <div class="fw-bold">Round 1: Key Record Exchange</div>
                <p class="small text-muted mb-0 mt-1">
                  Each device shares its signed public key.
                </p>
              </div>

              <div class="p-3 border rounded bg-body">
                <div class="fw-bold">Round 2: Descriptor Verification & Signature</div>
                <p class="small text-muted mb-0 mt-1">
                  The coordinator combines keys and each device confirms the result.
                </p>
              </div>

              <div class="p-3 border rounded bg-body">
                <div class="fw-bold">Round 3: Verified Registration</div>
                <p class="small text-muted mb-0 mt-1">
                  Each device saves the wallet, so future addresses are checked.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Sample BSMS Descriptor Template</h2>
            <pre class="p-3 bg-body border rounded font-monospace small text-break mb-3" tabindex="0" role="region" aria-label="Sample BSMS Descriptor Template, scroll horizontally" i18n-aria-label>
wsh(sortedmulti(2,
  [73c5da0a/48'/0'/0'/2']xpub6E.../0/*,
  [f54c9d21/48'/0'/0'/2']xpub6F.../0/*
))#a89c7d8e
            </pre>

            <div class="alert alert-info py-2 px-3 small m-0">
              Coordinators implementing BIP129 eliminate the vulnerability where a compromised software wallet tricks a signer into generating addresses for a foreign key.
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
export class MultipartyBsmsComponent {}
