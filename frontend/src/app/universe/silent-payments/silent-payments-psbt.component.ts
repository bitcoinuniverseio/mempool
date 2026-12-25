import { Subscription } from 'rxjs';
import { SILENT_PAYMENT_SAMPLE_PSBT } from './silent-payments-samples';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SilentPaymentsApiService } from './silent-payments.service';

@Component({
  selector: 'app-silent-payments-psbt',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Silent payment PSBT</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Check Silent Payment fields in an unsigned transaction.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="api.path('/payments/silent')">Overview</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/scan')">Scan</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/address')">Check</a>
          <a class="nav-link active" [routerLink]="api.path('/payments/silent/psbt')">PSBT</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/coverage')">Coverage</a>
        </nav>
      </header>

      <!-- PSBT Input Form -->
      <div class="card p-4 mb-4 bg-body-tertiary border">
        <form (ngSubmit)="inspect()" #psbtForm="ngForm">
          <div class="mb-3">
            <label for="psbtInput" class="form-label small text-muted">PSBT</label>
            <textarea
              id="psbtInput"
              class="form-control font-monospace"
              rows="4"
              placeholder="Paste PSBT (starts with cHNidP8)"
              [(ngModel)]="rawPsbt" (ngModelChange)="resetResult()" maxlength="1398104"
              name="rawPsbt"
              required
            ></textarea>
          </div>

          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <button
              type="button"
              class="btn btn-outline-secondary"
              (click)="loadDemoPsbt()"
            >
              Try an example
            </button>
            <button
              type="submit"
              class="btn btn-primary px-4"
              [disabled]="inspecting || !rawPsbt"
            >
              Check
            </button>
          </div>
        </form>
      </div>

      <!-- Error State -->
      <div *ngIf="errorMessage" class="alert alert-danger mb-4" role="alert">
        {{ errorMessage }}
      </div>

      <!-- Results -->
      <div *ngIf="result" class="card p-4 bg-body-tertiary border">
        <span *ngIf="isSample" class="u-sample-badge">Sample data</span>
        <h2 class="h5 mb-3">Result</h2><p class="small text-muted">Fields only. Signatures are not checked.</p>
        <div class="row g-3">
          <div class="col-12 col-md-6">
            <div class="p-3 border rounded bg-body">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="fw-semibold">Sending fields</span>
                <span class="badge" [ngClass]="result.bip375_present ? 'bg-success' : 'bg-secondary'">
                  {{ result.bip375_present ? 'Found' : 'Not found' }}
                </span>
              </div>
              <div class="small text-muted">
                Recipient keys and proofs for sending.
              </div>
            </div>
          </div>

          <div class="col-12 col-md-6">
            <div class="p-3 border rounded bg-body">
              <div class="d-flex justify-content-between align-items-center mb-1">
                <span class="fw-semibold">Spending fields</span>
                <span class="badge" [ngClass]="result.bip376_present ? 'bg-success' : 'bg-secondary'">
                  {{ result.bip376_present ? 'Found' : 'Not found' }}
                </span>
              </div>
              <div class="small text-muted">
                Data a signer needs to spend.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .btn-outline-secondary { color: var(--u-text-muted); border-color: var(--u-text-muted); }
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
      background-color: var(--u-brand, #c40059);
      color: var(--u-brand-contrast, #fff);
    }
    :host .badge.bg-primary {
      background-color: var(--u-brand, #c40059) !important;
      color: var(--u-brand-contrast, #fff) !important;
    }
    :host .badge.bg-secondary {
      background-color: var(--u-state-neutral-surface, #edeaf1) !important;
      color: var(--u-state-neutral, #5e5769) !important;
    }
    :host .badge.bg-success {
      background-color: var(--u-state-proven-surface, #e2f4e9) !important;
      color: var(--u-state-proven, #0f6b3a) !important;
    }
  `],
})
export class SilentPaymentsPsbtComponent implements OnDestroy {
  private request?: Subscription;
  private networkSub: Subscription;
  ngOnDestroy(): void { this.request?.unsubscribe(); this.networkSub.unsubscribe(); }
  resetResult(): void { this.request?.unsubscribe(); this.result = null; this.errorMessage = null; this.inspecting = false; }

  rawPsbt = '';
  inspecting = false;
  errorMessage: string | null = null;
  result: { valid: boolean; bip375_present: boolean; bip376_present: boolean } | null = null;

  constructor(
    public api: SilentPaymentsApiService,
    private cd: ChangeDetectorRef
  ) { this.networkSub = this.api.networkChanges$.subscribe(() => { this.resetResult(); this.cd.markForCheck(); }); }

  get isSample(): boolean { return (this.rawPsbt || '').trim() === SILENT_PAYMENT_SAMPLE_PSBT; }

  loadDemoPsbt(): void {
    this.rawPsbt = SILENT_PAYMENT_SAMPLE_PSBT;
    this.inspect();
  }

  inspect(): void {
    if (!this.rawPsbt) return;
    this.inspecting = true;
    this.errorMessage = null;
    this.result = null;

    this.request?.unsubscribe();
    this.request = this.api.validatePsbt$(this.rawPsbt.trim()).subscribe({
      next: res => {
        if (res.valid) {
          this.result = res;
        } else {
          this.errorMessage = 'Not a valid PSBT.';
        }
        this.inspecting = false;
        this.cd.markForCheck();
      },
      error: err => {
        // The server refuses a damaged PSBT with 400. That is an answer, not an outage.
        this.errorMessage = err?.status === 400 ? 'Not a valid PSBT.' : 'Not available right now.';
        this.inspecting = false;
        this.cd.markForCheck();
      },
    });
  }
}
