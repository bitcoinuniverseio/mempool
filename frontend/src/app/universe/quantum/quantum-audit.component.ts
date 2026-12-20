import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { Subscription } from 'rxjs';
import { publicIdentifier, publicOutpoint, validExposure, validPlan } from './quantum-validation';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { QuantumApiService, QuantumPubkeyExposure } from './quantum.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-quantum-audit',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Check an address</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Check an address for quantum risk. Never enter private keys.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/intelligence/quantum' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/pqsb' | relativeUrl">Quantum-safe</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/exposure' | relativeUrl">Scripts</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/history' | relativeUrl">Timeline</a>
          <a class="nav-link active" [routerLink]="'/intelligence/quantum/audit' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/migration' | relativeUrl">Plan</a>
        </nav>
      </header>

      <!-- Input Form -->
      <div class="card p-4 mb-4 bg-body-tertiary border">
        <h2 class="h5 mb-3">Address or coin</h2>
        <form (ngSubmit)="audit()" #auditForm="ngForm">
          <div class="mb-3">
            <label for="identifierInput" class="form-label small text-muted">
              Address or coin (transaction ID:output)
            </label>
            <input
              id="identifierInput"
              type="text"
              class="form-control font-monospace"
              placeholder="e.g. bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0"
              [(ngModel)]="identifier"
              (ngModelChange)="clear()"
              name="identifier"
              required
              [disabled]="auditing"
            />
          </div>

          <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
            <button
              type="button"
              class="btn btn-outline-secondary"
              (click)="loadDemoIdentifier()"
            >
              Try an example
            </button>
            <button
              type="submit"
              class="btn btn-primary px-4"
              [disabled]="auditing || !identifier"
            >
              <span *ngIf="auditing" class="spinner-border spinner-border-sm me-1" role="status"></span>
              {{ auditing ? 'Checking…' : 'Check' }}
            </button>
          </div>
        </form>
      </div>

      <!-- Error State -->
      <div *ngIf="errorMessage" class="text-muted mb-4" role="alert">
        {{ errorMessage }}
      </div>

      <!-- Result Card -->
      <div *ngIf="result" class="card p-4 bg-body-tertiary border">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-2">
          <h2 class="h5 m-0" [ngClass]="result.is_exposed ? 'text-danger' : 'text-success'">
            {{ result.is_exposed ? 'Public key visible' : 'Public key hidden' }}
          </h2>
          <span class="badge bg-secondary">{{ result.script_type | uppercase }}</span>
        </div>

        <div class="row g-3 mb-3">
          <div class="col-12 col-md-6">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Risk</div>
              <div class="h5 my-1" [ngClass]="result.is_exposed ? 'text-danger' : 'text-success'">
                {{ result.exposure_reason | uppercase }}
              </div>
              <div class="small text-muted" *ngIf="result.is_exposed">
                The public key is on-chain. A strong quantum computer could find the private key.
              </div>
              <div class="small text-muted" *ngIf="!result.is_exposed">
                The public key is hidden for now. This is not a guarantee.
              </div>
            </div>
          </div>

          <div class="col-12 col-md-6">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Coin</div>
              <code class="small text-break fw-bold">{{ result.outpoint }}</code>
              <div class="small text-muted mt-2">
                Value: {{ (result.amount_sats / 100000000).toFixed(4) }} BTC ({{ result.amount_sats | number }} sats)
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="result.is_exposed" class="d-flex justify-content-end">
          <a [routerLink]="'/intelligence/quantum/migration' | relativeUrl" class="btn btn-warning text-dark">
            Make plan &rarr;
          </a>
        </div>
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
export class QuantumAuditComponent implements OnDestroy {
  private request?: Subscription;
  private networkSubscription?: Subscription;
  identifier = '';
  auditing = false;
  errorMessage: string | null = null;
  result: QuantumPubkeyExposure | null = null;

  constructor(
    private api: QuantumApiService,
    private cd: ChangeDetectorRef
  ) {
    this.networkSubscription = this.api.networkChanged$?.subscribe(() => { this.clear(); this.cd.markForCheck(); });
  }

  clear(): void {
    this.request?.unsubscribe();
    this.auditing = false;
    this.result = null;
    this.errorMessage = null;
  }

  ngOnDestroy(): void { this.networkSubscription?.unsubscribe(); this.clear(); }

  loadDemoIdentifier(): void {
    this.clear();
    this.identifier = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
  }

  audit(): void {
    this.clear();
    const input = this.identifier.trim();
    if (!publicIdentifier(input, this.api.network)) { this.errorMessage = 'Enter a valid address or coin. Nothing was sent.'; return; }
    this.auditing = true;
    this.request = this.api.auditIdentifier$(input).subscribe({
      next: res => {
        if (validExposure(res, input)) this.result = res;
        else this.errorMessage = 'Not available right now.';
        this.auditing = false;
        this.cd.markForCheck();
      },
      error: err => {
        this.errorMessage = loadFailureMessage(classifyLoadFailure(err));
        this.auditing = false;
        this.cd.markForCheck();
      },
    });
  }
}
