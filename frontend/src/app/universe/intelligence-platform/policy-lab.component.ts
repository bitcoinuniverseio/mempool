import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IntelligenceApiService } from './intelligence-api.service';
import { failureText } from '@app/universe/page-state/failure-text';

const SAMPLE_TRANSACTIONS = '020000000101010101010101010101010101010101010101010101010101010101010101010000000000ffffffff012823000000000000015100000000';

@Component({
  selector: 'app-policy-lab',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header">
        <div class="title-row">
          <h1>Will it confirm?</h1>
        </div>
        <p class="subtitle">
          Test transactions against our node's relay rules.
        </p>
      </header>

      <section class="card input-section mb-4">
        <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <h3 class="h5 mb-0">Transactions (hex) <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h3>
          <button class="btn btn-sm btn-outline-secondary" (click)="loadSample()">Try an example</button>
        </div>
        <div class="card-body">
          <textarea
            class="form-control font-monospace"
            rows="5"
            [(ngModel)]="rawTransactionsInput" (ngModelChange)="invalidate()"
            placeholder="One per line"
            aria-label="Raw transactions"
          ></textarea>
          <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3">
            <span class="text-muted small">Sent to our node for checking. Never broadcast.</span>
            <button class="btn btn-primary" [disabled]="loading || !rawTransactionsInput.trim()" (click)="evaluate()">
              {{ loading ? 'Checking…' : 'Check' }}
            </button>
          </div>
        </div>
      </section>

      <!-- Loading State -->
      <div *ngIf="loading" class="card p-4 text-center mb-4" role="status">
        <div class="spinner-border text-primary mx-auto" role="status"></div>
        <p class="mt-2 text-muted mb-0">Loading…</p>
      </div>

      <!-- Initial Empty State -->
      <div *ngIf="!evaluationResult && !loading && !errorMessage" class="card p-4 text-center text-muted mb-4">
        <p class="mb-0">Paste transactions or try an example.</p>
      </div>

      <!-- Error State -->
      <div *ngIf="errorMessage" class="text-muted mb-4" role="status">
        {{ errorMessage }}
      </div>

      <!-- Results Grid -->
      <div *ngIf="evaluationResult && !loading" class="results-grid">
        <!-- Summary Banner -->
        <div class="card mb-4" [ngClass]="evaluationResult.package_report?.overall_allowed === true ? 'border-success' : 'border-warning'">
          <div class="card-body d-flex justify-content-between align-items-center flex-wrap gap-3">
            <div>
              <span class="badge" [ngClass]="evaluationResult.package_report?.overall_allowed === true ? 'badge-success' : 'badge-danger'">
                {{ evaluationResult.package_report?.overall_allowed === true ? 'Accepted' : evaluationResult.package_report?.overall_allowed === false ? 'Rejected' : 'Unknown' }}
              </span>
              <h4 class="mt-2 mb-0">Package {{ evaluationResult.package_report?.package_id }} <span *ngIf="isSample" class="u-sample-badge">Sample data</span></h4>
            </div>
            <div class="metrics-row d-flex flex-wrap gap-4">
              <div>
                <div class="text-muted small">Fee rate</div>
                <div class="h5 mb-0 text-primary">{{ evaluationResult.package_report?.package_feerate_sats_vb == null ? 'Unknown' : (evaluationResult.package_report?.package_feerate_sats_vb | number:'1.0-1') }} sat/vB</div>
              </div>
              <div>
                <div class="text-muted small">Fees</div>
                <div class="h5 mb-0">{{ evaluationResult.package_report?.total_fees_sats === null ? 'Unknown' : (evaluationResult.package_report?.total_fees_sats | number) }} sats</div>
              </div>
              <div>
                <div class="text-muted small">Size</div>
                <div class="h5 mb-0">{{ evaluationResult.package_report?.total_vsize | number }} vB</div>
              </div>
              <div>
                <div class="text-muted small">Members</div>
                <div class="h5 mb-0">{{ evaluationResult.package_report?.members?.length }}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Explanations & Remediation -->
        <div *ngIf="evaluationResult.explanations?.length > 0" class="card mb-4 border-warning">
          <div class="card-header bg-warning-subtle">
            <h4 class="h5 mb-0">Why and how to fix</h4>
          </div>
          <div class="card-body">
            <div *ngFor="let expl of evaluationResult.explanations" class="mb-3 pb-3 border-bottom">
              <div class="d-flex justify-content-between align-items-center">
                <span class="badge badge-outline-warning">{{ expl.reject_code }}</span>
                <span class="text-muted small">Scope: {{ expl.scope }}</span>
              </div>
              <p class="lead mt-2 mb-1">{{ expl.plain_language_reason }}</p>
              <p class="text-muted small mb-3">{{ expl.technical_details }}</p>

              <div *ngIf="expl.remediations?.length > 0" class="remediations-list">
                <h6 class="text-uppercase small text-muted">Options</h6>
                <div *ngFor="let rem of expl.remediations" class="remediation-item p-2 rounded bg-dark-subtle mb-2">
                  <div class="d-flex justify-content-between">
                    <strong>{{ rem.title }}</strong>
                    <span *ngIf="rem.estimated_cost_sats" class="badge badge-secondary">~{{ rem.estimated_cost_sats }} sats</span>
                  </div>
                  <div class="small mt-1">{{ rem.description }}</div>
                  <div class="small text-muted mt-1"><em>Trade-offs: {{ rem.tradeoffs }}</em></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="evaluationResult.forecast as forecast" class="card mb-4">
          <div class="card-header"><h4 class="h5">Queue position</h4></div>
          <div class="card-body">
            <p>{{ forecast.scope }}</p><p *ngIf="forecast.unavailable_reason">{{ forecast.unavailable_reason }}</p>
            <p>Transactions waiting: {{ forecast.observed_transactions ?? 'Unknown' }}. Paying more ahead: {{ forecast.observed_vsize_ahead ?? 'Unknown' }} vB.</p>
            <p>About {{ forecast.queue_capacity_blocks ?? 'Unknown' }} blocks ahead. Not a promise.</p>
          </div>
        </div>
        <p class="small">{{ evaluationResult.package_report?.scope }}</p>
        <!-- Package Members Table -->
        <div class="card mb-4">
          <div class="card-header">
            <h4 class="h5 mb-0">Each transaction</h4>
          </div>
          <div class="table-responsive" tabindex="0">
            <table class="table table-hover mb-0">
              <thead>
                <tr>
                  <th scope="col">Transaction</th>
                  <th scope="col">Status</th>
                  <th scope="col">Size</th>
                  <th scope="col">Fee</th>
                  <th scope="col">Fee rate</th>
                  <th scope="col">Valid</th>
                  <th scope="col">Relay</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let member of evaluationResult.package_report?.members">
                  <td class="font-monospace small">{{ member.txid | slice:0:16 }}...</td>
                  <td>
                    <span class="badge" [ngClass]="member.allowed === true ? 'badge-success' : 'badge-danger'">
                      {{ member.allowed === true ? 'Accepted' : member.allowed === false ? 'Rejected' : 'Unknown' }}
                    </span>
                  </td>
                  <td>{{ member.vsize }} vB</td>
                  <td>{{ member.fee_sats === null ? 'Unknown' : (member.fee_sats | number) }} sats</td>
                  <td>{{ member.effective_feerate == null ? 'Unknown' : (member.effective_feerate | number:'1.0-1') }} sat/vB</td>
                  <td>
                    <span class="badge" [ngClass]="member.consensus_valid === true ? 'badge-success' : 'badge-secondary'">
                      {{ member.consensus_valid === true ? 'Yes' : member.consensus_valid === false ? 'No' : 'Unknown' }}
                    </span>
                  </td>
                  <td>
                    <span class="badge" [ngClass]="member.relay_valid === true ? 'badge-success' : 'badge-secondary'">
                      {{ member.relay_valid === true ? 'Allowed' : member.relay_valid === false ? 'Rejected' : 'Unknown' }}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .intelligence-page {
      padding-top: 2rem;
      padding-bottom: 4rem;
    }
    .page-header {
      margin-bottom: 2rem;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .font-monospace {
      font-family: var(--font-family-monospace, monospace);
    }
    .badge {
      display: inline-block;
      padding: 0.35em 0.65em;
      font-size: 0.75em;
      font-weight: 700;
      line-height: 1;
      text-align: center;
      white-space: nowrap;
      vertical-align: baseline;
      border-radius: 0.25rem;
    }
    .badge-primary { background-color: var(--u-brand); color: var(--u-brand-contrast); }
    .badge-success { background-color: var(--u-state-proven-surface); color: var(--u-state-proven); }
    .badge-warning { background-color: var(--u-state-pending-surface); color: var(--u-state-pending); }
    .badge-danger { background-color: var(--u-state-unavailable-surface); color: var(--u-state-unavailable); }
    .badge-secondary { background-color: var(--u-surface-sunken); color: var(--u-text-secondary); }
    .badge-outline-warning { border: 1px solid var(--u-state-pending); color: var(--u-state-pending); }
    .bg-dark-subtle { background-color: var(--bs-dark-bg-subtle, rgba(255,255,255,0.05)); }
  `],
})
export class PolicyLabComponent implements OnInit, OnDestroy {
  rawTransactionsInput = ''; loading = false; errorMessage: string | null = null; evaluationResult: any = null; nodeProfile: any = null;
  private attempt = 0; private destroyed = false; private request?: Subscription; private profileRequest?: Subscription; private networkRequest?: Subscription;
  constructor(private api: IntelligenceApiService, private cdr: ChangeDetectorRef, private state: StateService) {}
  private get network(): string { return this.state.network || this.state.env?.ROOT_NETWORK || 'mainnet'; }
  ngOnInit(): void {
    this.loadProfile();
    this.networkRequest = this.state.networkChanged$?.subscribe(() => { this.invalidate(); this.nodeProfile = null; this.loadProfile(); });
  }
  private loadProfile(): void {
    this.profileRequest?.unsubscribe(); const network = this.network;
    this.profileRequest = this.api.getNodeProfiles$().subscribe({next: value => { if (!this.destroyed && this.network === network) this.nodeProfile = value?.profiles?.find((profile: any) => profile.network === network) ?? null; this.cdr.markForCheck(); },error:()=>{this.nodeProfile=null;this.cdr.markForCheck();}});
  }
  invalidate(): void { this.attempt++; this.request?.unsubscribe(); this.evaluationResult=null;this.errorMessage=null;this.loading=false;this.cdr.markForCheck(); }
  ngOnDestroy(): void { this.destroyed=true;this.attempt++;this.request?.unsubscribe();this.profileRequest?.unsubscribe();this.networkRequest?.unsubscribe(); }
  get isSample(): boolean { return (this.rawTransactionsInput || '').trim() === SAMPLE_TRANSACTIONS; }
  loadSample(): void { this.invalidate(); this.rawTransactionsInput=SAMPLE_TRANSACTIONS;this.cdr.markForCheck(); }
  async evaluate(): Promise<void> {
    this.invalidate(); const source=this.rawTransactionsInput,network=this.network,attempt=this.attempt;
    const rawTxs=source.split(/[\n,]+/).map(value=>value.trim().toLowerCase()).filter(Boolean);
    if(!rawTxs.length||rawTxs.length>25||rawTxs.some(raw=>raw.length%2!==0||!/^[0-9a-f]+$/.test(raw))||rawTxs.reduce((n,raw)=>n+raw.length,0)>8000000){this.errorMessage='Supply 1 to 25 raw transactions within 4 MB.';return;}
    this.loading=true;this.cdr.markForCheck();
    try {
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rawTxs.join(':')));
      const expected=Array.from(new Uint8Array(digest)).map(byte=>byte.toString(16).padStart(2,'0')).join('');
      if(this.destroyed||attempt!==this.attempt||source!==this.rawTransactionsInput||network!==this.network)return;
      this.request=this.api.evaluatePackage$(rawTxs).subscribe({next:res=>{
        if(this.destroyed||attempt!==this.attempt||source!==this.rawTransactionsInput||network!==this.network)return;
        const report=res?.package_report;
        if(!report||report.input_hash!==expected||report.network!==network||!Array.isArray(report.members)||report.members.length!==rawTxs.length){this.errorMessage='The response does not match. Try again.';this.evaluationResult=null;}
        else this.evaluationResult=res;
        this.loading=false;this.cdr.markForCheck();
      },error:error=>{if(this.destroyed||attempt!==this.attempt)return;this.evaluationResult=null;this.errorMessage=failureText(error,'This is not a valid transaction. Copy it again.');this.loading=false;this.cdr.markForCheck();}});
    } catch { if(attempt===this.attempt){this.loading=false;this.errorMessage='Could not check these transactions.';this.cdr.markForCheck();} }
  }
}
