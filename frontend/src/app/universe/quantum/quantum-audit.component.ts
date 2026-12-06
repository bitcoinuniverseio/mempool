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
          <h1 class="m-0">Public-Data Quantum Audit</h1>
          <span class="badge bg-success">Noncustodial Public Key Audit</span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Assess vulnerability to Shor's algorithm for public addresses and outpoints. The public identifier is sent to the configured server. Never input private keys or recovery phrases.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/intelligence/quantum' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/pqsb' | relativeUrl">PQSB-SegWit</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/exposure' | relativeUrl">Script Cohorts</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/history' | relativeUrl">Reveal Timeline</a>
          <a class="nav-link active" [routerLink]="'/intelligence/quantum/audit' | relativeUrl">Public Audit</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/migration' | relativeUrl">Migration Planner</a>
        </nav>
      </header>

      <!-- Input Form -->
      <div class="card p-4 mb-4 bg-body-tertiary border">
        <h2 class="h5 mb-3">Audit Public Identifier</h2>
        <form (ngSubmit)="audit()" #auditForm="ngForm">
          <div class="mb-3">
            <label for="identifierInput" class="form-label small text-muted">
              Bitcoin Address (e.g. 1..., bc1q..., bc1p...) or Outpoint (txid:vout)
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
              Load Sample Address
            </button>
            <button
              type="submit"
              class="btn btn-primary px-4"
              [disabled]="auditing || !identifier"
            >
              <span *ngIf="auditing" class="spinner-border spinner-border-sm me-1" role="status"></span>
              {{ auditing ? 'Auditing...' : 'Run Quantum Audit' }}
            </button>
          </div>
        </form>
      </div>

      <!-- Error State -->
      <div *ngIf="errorMessage" class="alert alert-danger mb-4" role="alert">
        {{ errorMessage }}
      </div>

      <!-- Result Card -->
      <div *ngIf="result" class="card p-4 bg-body-tertiary border">
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-2">
          <h2 class="h5 m-0" [ngClass]="result.is_exposed ? 'text-danger' : 'text-success'">
            {{ result.is_exposed ? 'Source Reports Public Key Exposure' : 'Source Reports No Public Key Exposure' }}
          </h2>
          <span class="badge bg-secondary">{{ result.script_type | uppercase }}</span>
        </div>

        <div class="row g-3 mb-3">
          <div class="col-12 col-md-6">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Vulnerability Classification</div>
              <div class="h5 my-1" [ngClass]="result.is_exposed ? 'text-danger' : 'text-success'">
                {{ result.exposure_reason | uppercase }}
              </div>
              <div class="small text-muted" *ngIf="result.is_exposed">
                The source reports a public key revealed on-chain. An adversary with a cryptographically relevant quantum computer could compute the private key.
              </div>
              <div class="small text-muted" *ngIf="!result.is_exposed">
                The source reports hash protection for this output. This does not establish future quantum safety or complete address history.
              </div>
            </div>
          </div>

          <div class="col-12 col-md-6">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Associated Outpoint</div>
              <code class="small text-break fw-bold">{{ result.outpoint }}</code>
              <div class="small text-muted mt-2">
                Value: {{ (result.amount_sats / 100000000).toFixed(4) }} BTC ({{ result.amount_sats | number }} sats)
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="result.is_exposed" class="d-flex justify-content-end">
          <a [routerLink]="'/intelligence/quantum/migration' | relativeUrl" class="btn btn-warning text-dark">
            Generate Migration Plan &rarr;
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
    if (!publicIdentifier(input, this.api.network)) { this.errorMessage = 'Enter a valid public Bitcoin address or txid:vout. Nothing was sent.'; return; }
    this.auditing = true;
    this.request = this.api.auditIdentifier$(input).subscribe({
      next: res => {
        if (validExposure(res, input)) this.result = res;
        else this.errorMessage = 'The source returned malformed or inconsistent evidence.';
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
