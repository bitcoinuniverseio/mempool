import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, EotsSlashingEvidence } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const SAMPLE_EOTS_PK = '02e4d94d3b64c679b3ee38734fe0d15e9858df34ab941b38f15d2a937964177d61';
const SAMPLE_NONCE_POINT = '028888888888888888888888888888888888888888888888888888888888888888';
const SAMPLE_MSG_A = 'vote_block_alpha_height_858102';
const SAMPLE_MSG_B = 'vote_block_beta_height_858102';
const SAMPLE_SIG_A = '3045022100a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2022001';
const SAMPLE_SIG_B = '3045022100a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2022002';

@Component({
  selector: 'app-staking-evidence',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Staking penalties</h1>
          <span class="badge bg-danger" *ngIf="evidenceList.length > 0">
            {{ evidenceList.length }} records
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Check proof that a provider signed two conflicting votes.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/delegations' | relativeUrl">Delegations</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/finality-providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/parameters' | relativeUrl">Settings</a>
          <a class="nav-link active" [routerLink]="'/protocols/bitcoin-staking/evidence' | relativeUrl">Penalties</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/reconciliation' | relativeUrl">Cross-check</a>
        </nav>
      </header>

      <div *ngIf="error" class="alert alert-warning" role="alert">
        {{ error }}
      </div>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Check a proof <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>
            <p class="small text-muted mb-3">
              Paste two signatures that reuse the same nonce.
            </p>

            <div class="mb-2">
              <label class="form-label small text-muted" for="staking-evidence-public-key">Provider key</label>
              <input type="text" class="form-control font-monospace small" id="staking-evidence-public-key" [(ngModel)]="eotsPk" (ngModelChange)="clearReport()" maxlength="4096" />
            </div>

            <div class="mb-2">
              <label class="form-label small text-muted" for="staking-evidence-nonce">Nonce (R)</label>
              <input type="text" class="form-control font-monospace small" id="staking-evidence-nonce" [(ngModel)]="noncePoint" (ngModelChange)="clearReport()" maxlength="4096" />
            </div>

            <div class="row g-2 mb-2">
              <div class="col-6">
                <label class="form-label small text-muted" for="staking-evidence-message-a">Message A</label>
                <input type="text" class="form-control font-monospace small" id="staking-evidence-message-a" [(ngModel)]="msgA" (ngModelChange)="clearReport()" maxlength="4096" />
              </div>
              <div class="col-6">
                <label class="form-label small text-muted" for="staking-evidence-message-b">Message B</label>
                <input type="text" class="form-control font-monospace small" id="staking-evidence-message-b" [(ngModel)]="msgB" (ngModelChange)="clearReport()" maxlength="4096" />
              </div>
            </div>

            <div class="mb-3">
              <label class="form-label small text-muted" for="staking-evidence-signature-a" i18n>Signature A</label>
              <input type="text" class="form-control font-monospace small mb-1" id="staking-evidence-signature-a" [(ngModel)]="sigA" (ngModelChange)="clearReport()" maxlength="4096" placeholder="Sig A" />
              <label class="form-label small text-muted" for="staking-evidence-signature-b" i18n>Signature B</label>
              <input type="text" class="form-control font-monospace small" id="staking-evidence-signature-b" [(ngModel)]="sigB" (ngModelChange)="clearReport()" maxlength="4096" placeholder="Sig B" />
            </div>

            <div class="d-flex gap-2">
              <button class="btn btn-danger" (click)="verifyEvidence()" [disabled]="verifying">
                <span *ngIf="verifying" class="spinner-border spinner-border-sm me-1"></span>
                Check proof
              </button>
              <button class="btn btn-outline-secondary" (click)="loadSample()">
                Use sample
              </button>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Result <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h2>

            <div *ngIf="!report && !verifying" class="text-center py-5 text-muted">
              Enter two signatures to check.
            </div>

            <div *ngIf="verifying" class="text-center py-5 text-muted">
              <div class="spinner-border text-danger mb-2"></div>
              <div>Checking…</div>
            </div>

            <div *ngIf="report">
              <div class="alert" [ngClass]="'alert-warning'">
                <div class="fw-bold">{{ report.status === 'insufficient_evidence' ? 'Not enough proof' : 'Proof not valid' }}</div>
                <div class="small mt-1">{{ report.reason }}</div>
              </div>

              <div class="p-3 border rounded bg-body mb-3">
                <div class="text-muted small">Status</div>
                <div class="badge" [ngClass]="report.status === 'equivocation_proven' ? 'bg-danger' : 'bg-secondary'">
                  {{ report.status | uppercase }}
                </div>
              </div>

              <div class="p-3 border rounded bg-body mb-3" *ngIf="report.recovered_secret_hash">
                <div class="text-muted small">Recovered key hash</div>
                <div class="font-monospace small text-break mt-1">{{ report.recovered_secret_hash }}</div>
                <div class="small text-muted mt-1">The key itself is not shown.</div>
              </div>

              <div class="alert alert-info py-2 px-3 small m-0">
                This check does not create a penalty.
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
export class StakingEvidenceComponent implements OnInit, OnDestroy {
  evidenceList: EotsSlashingEvidence[] = [];
  error: string | null = null;
  eotsPk = SAMPLE_EOTS_PK;
  noncePoint = SAMPLE_NONCE_POINT;
  msgA = SAMPLE_MSG_A;
  msgB = SAMPLE_MSG_B;
  sigA = SAMPLE_SIG_A;
  sigB = SAMPLE_SIG_B;
  verifying = false;
  report: any = null;
  private sub?: Subscription;
  private verifySub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.clearReport();this.evidenceList=[];this.error=null;},
      () => this.stakingApi.getEvidence$(), data => {this.evidenceList=data;this.cdr.markForCheck();},
      err => {this.error=loadFailureMessage(classifyLoadFailure(err));this.cdr.markForCheck();});
  }
  get isSample(): boolean {
    const t = (v: string) => (v || '').trim();
    const sigs = t(this.sigA) + '|' + t(this.sigB);
    return t(this.eotsPk) === SAMPLE_EOTS_PK && t(this.noncePoint) === SAMPLE_NONCE_POINT
      && t(this.msgA) === SAMPLE_MSG_A && t(this.msgB) === SAMPLE_MSG_B
      && (sigs === '|' || sigs === SAMPLE_SIG_A + '|' + SAMPLE_SIG_B);
  }
  clearReport(): void {this.verifySub?.unsubscribe();this.verifying=false;this.report=null;this.error=null;this.cdr.markForCheck();}

  loadSample(): void {
    this.clearReport();
    this.sigA = '';
    this.sigB = '';
    this.eotsPk = SAMPLE_EOTS_PK;
    this.noncePoint = SAMPLE_NONCE_POINT;
    this.msgA = SAMPLE_MSG_A;
    this.msgB = SAMPLE_MSG_B;
    this.cdr.markForCheck();
  }

  verifyEvidence(): void {
    this.clearReport();
    this.verifying = true;
    this.report = null;

    this.verifySub = this.stakingApi
      .verifyEvidence$({
        eots_pk: this.eotsPk,
        nonce_point: this.noncePoint,
        message_a: this.msgA,
        message_b: this.msgB,
        signature_a: this.sigA,
        signature_b: this.sigB,
      })
      .subscribe({
        next: (res) => {
          if (res?.verified !== false || !['invalid_evidence','insufficient_evidence'].includes(res.status) || typeof res.reason !== 'string') {
            this.error = 'Could not confirm this proof (no supported cryptographic receipt).';
            this.report = null;
          } else {this.report = res;}
          this.verifying = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.verifying = false;
          this.report = null;
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.cdr.markForCheck();
        },
      });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.verifySub?.unsubscribe();
    this.report = null;
  }
}
