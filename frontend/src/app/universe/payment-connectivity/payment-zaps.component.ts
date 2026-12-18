import { Component, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService } from './payment-connectivity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payment-zaps',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">NIP-57 Lightning Zap Verifier</h1>
          <span class="badge bg-success">Cryptographic Linkage</span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Verifies that a Lightning invoice description hash commits directly to a Nostr zap request event, proving authentic receipt creation.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/payments' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/payments/nwc' | relativeUrl">NWC Directory</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/inspect' | relativeUrl">NWC URI Inspector</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/compatibility' | relativeUrl">NWC Standards</a>
          <a class="nav-link" [routerLink]="'/payments/lnurl' | relativeUrl">LNURL Specifications</a>
          <a class="nav-link" [routerLink]="'/payments/lightning-address' | relativeUrl">Lightning Address</a>
          <a class="nav-link active" [routerLink]="'/payments/zaps' | relativeUrl">NIP-57 Zaps</a>
        </nav>
      </header>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Zap Receipt Verification</h2>

            <div class="mb-3">
              <label class="form-label small text-muted" for="payment-zaps-request">Zap Request JSON (kind 9734)</label>
              <textarea
                id="payment-zaps-request"
                class="form-control font-monospace small"
                rows="6"
                [(ngModel)]="zapRequestJson" (ngModelChange)="sampleLoaded = false"
              ></textarea>
            </div>

            <div class="mb-3">
              <label class="form-label small text-muted" for="payment-zaps-description-hash">Lightning Invoice Description SHA-256 Hash</label>
              <input type="text" class="form-control font-monospace small" id="payment-zaps-description-hash" [(ngModel)]="descriptionHash" (ngModelChange)="sampleLoaded = false" />
            </div>

            <div class="d-flex gap-2">
              <button class="btn btn-primary" (click)="verifyZap()" [disabled]="verifying">
                <span *ngIf="verifying" class="spinner-border spinner-border-sm me-1"></span>
                Verify Zap Linkage
              </button>
              <button class="btn btn-outline-secondary" (click)="loadSample()">
                Load Sample
              </button>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Verification Findings</h2>

            <div *ngIf="error" class="alert alert-warning" role="alert">
              {{ error }}
            </div>

            <div *ngIf="!report && !verifying && !error" class="text-center py-5 text-muted">
              Submit a zap request and invoice description hash to verify cryptographic proof.
            </div>

            <div *ngIf="verifying" class="text-center py-5 text-muted">
              <div class="spinner-border text-primary mb-2"></div>
              <div>Computing SHA-256 of serialized zap request and comparing hash...</div>
            </div>

            <div *ngIf="report">
              <span *ngIf="sampleLoaded" class="u-sample-badge">Sample data</span>
              <div class="alert" [ngClass]="report.is_valid_zap ? 'alert-success' : 'alert-danger'">
                <div class="fw-bold">{{ report.is_valid_zap ? 'Authentic Zap Receipt Confirmed' : 'Verification Failed' }}</div>
                <div class="small mt-1" *ngIf="report.is_valid_zap">
                  Invoice description SHA-256 matches serialized zap request JSON.
                </div>
                <div class="small mt-1" *ngIf="!report.is_valid_zap">
                  Invoice description hash does not match zap request.
                </div>
              </div>

              <div class="p-3 border rounded bg-body mb-3">
                <div class="text-muted small">Computed Digest</div>
                <div class="font-monospace small text-break mt-1">{{ report.computed_hash }}</div>
              </div>

              <div class="p-3 border rounded bg-body mb-3">
                <div class="text-muted small">Provided Invoice Hash</div>
                <div class="font-monospace small text-break mt-1">{{ descriptionHash }}</div>
              </div>

              <div class="alert alert-info py-2 px-3 small m-0">
                A valid zap receipt (kind 9735) must be published by the lightning node key declared in the LNURL metadata.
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
export class PaymentZapsComponent {
  zapRequestJson = JSON.stringify(
    {
      pubkey: '3bf0c63fcb93463407af97b5e097194fd1871b737112046479fe523e42b0f0c7',
      created_at: 1788500000,
      kind: 9734,
      tags: [['amount', '1000']],
    },
    null,
    2
  );
  descriptionHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  verifying = false;
  report: any = null;
  error: string | null = null;

  constructor(
    private paymentApi: PaymentConnectivityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  /** The form starts filled with a sample request, so results are labelled until the reader edits it. */
  sampleLoaded = true;

  loadSample(): void {
    const zap = JSON.stringify({
      pubkey: '3bf0c63fcb93463407af97b5e097194fd1871b737112046479fe523e42b0f0c7',
      created_at: 1788500000,
      kind: 9734,
      tags: [['amount', '1000']],
    });
    this.zapRequestJson = zap;
    this.descriptionHash = 'sample_hash_will_be_recalculated';
    this.sampleLoaded = true;
    this.cdr.markForCheck();
  }

  verifyZap(): void {
    this.verifying = true;
    this.report = null;
    this.error = null;

    this.paymentApi
      .verifyZap$({
        zap_request_json: this.zapRequestJson,
        invoice_description_hash: this.descriptionHash,
        zap_receipt_signature: 'sig_valid',
      })
      .subscribe({
        next: (res) => {
          this.report = res;
          this.verifying = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.verifying = false;
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.cdr.markForCheck();
        },
      });
  }
}
