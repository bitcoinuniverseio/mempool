import {
  Component,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  OnDestroy,
  Inject,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { PAYJOIN_SAMPLE } from './payjoin-sample';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  PayjoinApiService,
  PayjoinProposalAnalysisResult,
} from './payjoin.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payjoin-analyze',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div
          class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2"
        >
          <h1 class="m-0">Check a Payjoin</h1>
          
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Compare your original payment with the receiver's Payjoin proposal.
        </p>

        <!-- Navigation Tabs -->
        <nav
          class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle"
        >
          <a class="nav-link" [routerLink]="'/payments/payjoin' | relativeUrl"
            >Overview</a
          >
          <a
            class="nav-link active"
            [routerLink]="'/payments/payjoin/analyze' | relativeUrl"
            >Check</a
          >
          <a
            class="nav-link"
            [routerLink]="'/payments/payjoin/directory' | relativeUrl"
            >Relays</a
          >
          <a
            class="nav-link"
            [routerLink]="'/payments/payjoin/compatibility' | relativeUrl"
            >Wallets</a
          >
          <a
            class="nav-link"
            [routerLink]="'/payments/payjoin/playground' | relativeUrl"
            >Try it</a
          >
        </nav>
      </header>

      <!-- Proposal Form -->
      <div class="card p-4 mb-4 bg-body-tertiary border">
        <form (ngSubmit)="analyze()" #diffForm="ngForm">
          <div class="row g-3">
            <div class="col-12 col-lg-6">
              <label for="origPsbt" class="form-label small text-muted"
                >Your payment (PSBT)</label
              >
              <textarea
                id="origPsbt"
                class="form-control font-monospace"
                rows="4"
                placeholder="Paste PSBT"
                [(ngModel)]="originalPsbt"
                (ngModelChange)="edited()"
                name="originalPsbt"
                required
              ></textarea>
            </div>
            <div class="col-12 col-lg-6">
              <label for="propPsbt" class="form-label small text-muted"
                >Their proposal (PSBT)</label
              >
              <textarea
                id="propPsbt"
                class="form-control font-monospace"
                rows="4"
                placeholder="Paste PSBT"
                [(ngModel)]="proposalPsbt"
                (ngModelChange)="edited()"
                name="proposalPsbt"
                required
              ></textarea>
            </div>
          </div>
          <label for="payjoin-final-psbt"
            >Signed payment (optional)</label
          ><textarea
            id="payjoin-final-psbt"
            name="finalPsbt"
            class="form-control font-monospace"
            rows="3"
            [(ngModel)]="finalPsbt"
            (ngModelChange)="edited()"
          ></textarea>
          <label for="payjoin-min-feerate">Lowest fee rate (sat/vB)</label
          ><input
            id="payjoin-min-feerate"
            name="minFeerate"
            type="number"
            min="0"
            class="form-control"
            [(ngModel)]="minFeerate"
            (ngModelChange)="edited()"
          />
          <p class="small">
            Checks signatures. Nothing is sent.
          </p>

          <p class="small mt-3">
            Only fill these in if you know them.
          </p>
          <label for="payjoin-payment-index"
            >Payment output number</label
          >
          <input
            id="payjoin-payment-index"
            name="paymentIndex"
            type="number"
            min="0"
            step="1"
            [(ngModel)]="paymentIndex"
            (ngModelChange)="edited()"
            class="form-control"
          />
          <label style="align-items: center; display: flex; gap: 8px; min-height: 44px"
            ><input
              style="height: 24px; width: 24px"
              name="disableSubstitution"
              type="checkbox"
              [(ngModel)]="disableSubstitution"
              (ngModelChange)="edited()"
            />
            Keep payment address and amount fixed</label
          >
          <div class="row mt-2">
            <div class="col-sm-6">
              <label for="payjoin-fee-index"
                >Fee output number</label
              ><input
                id="payjoin-fee-index"
                name="feeIndex"
                type="number"
                min="0"
                step="1"
                [(ngModel)]="feeIndex"
                (ngModelChange)="edited()"
                class="form-control"
              />
            </div>
            <div class="col-sm-6">
              <label for="payjoin-fee-limit"
                >Max extra fee (sats)</label
              ><input
                id="payjoin-fee-limit"
                name="feeLimit"
                type="number"
                min="0"
                step="1"
                [(ngModel)]="feeLimit"
                (ngModelChange)="edited()"
                class="form-control"
              />
            </div>
          </div>
          <div
            class="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-4"
          >
            <button
              type="button"
              class="btn btn-outline-secondary"
              (click)="loadDemoPsbts()"
            >
              Load sample
            </button>
            <button
              type="submit"
              class="btn btn-primary px-4"
              [disabled]="analyzing || !originalPsbt || !proposalPsbt"
            >
              <span
                *ngIf="analyzing"
                class="spinner-border spinner-border-sm me-1"
                role="status"
              ></span>
              {{
                analyzing
                  ? 'Loading…'
                  : 'Compare'
              }}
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
        <div
          class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-2"
        >
          <h2 class="h5 m-0" [class.text-danger]="result.is_valid === false">
            {{
              result.is_valid === true
                ? 'Signed transaction checks out'
                : result.is_valid === false
                  ? 'Proposal failed checks'
                  : 'Proposal looks fine, not signed yet'
            }}
            <span *ngIf="isSample" class="u-sample-badge">Sample data</span>
          </h2>
        </div>
        <p>
          Signatures:
          {{
            result.signatures_verified === true
              ? 'Verified'
              : result.signatures_verified === false
                ? 'Invalid'
                : 'Not checked'
          }}. Coins on chain:
          {{
            result.chain_verified === true
              ? 'Found'
              : result.chain_verified === false
                ? 'Not found'
                : 'Not checked'
          }}.
        </p>
        <p *ngIf="result.final_signatures_verified !== undefined">
          Final signatures:
          {{ result.final_signatures_verified ? 'Verified' : 'Not verified' }}.
          Network would accept:
          {{
            result.node_policy_accepted
              ? 'Yes'
              : 'No'
          }}. Size {{ result.final_vsize }} vB, fee rate
          {{ result.final_feerate_sats_vb | number: '1.0-3' }} sat/vB.
        </p>

        <div class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Inputs added</div>
              <div class="h4 my-1 text-primary">
                +{{ result.inputs_added_by_receiver }} UTXO
              </div>
              <div class="small text-muted">By the receiver</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Receiver added</div>
              <div class="h4 my-1 text-success">
                {{
                  result.receiver_contributed_sats !== null
                    ? (result.receiver_contributed_sats | number) + ' sats'
                    : 'Unknown'
                }}
              </div>
              <div class="small text-muted">Coins from the receiver</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Fee change</div>
              <div class="h4 my-1 text-warning">
                {{
                  result.fee_delta_sats !== null
                    ? (result.fee_delta_sats >= 0 ? '+' : '') +
                      result.fee_delta_sats +
                      ' sats'
                    : 'Unknown'
                }}
              </div>
              <div class="small text-muted">
                Compared to your original
              </div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-md-3">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Final fee rate</div>
              <div class="h4 my-1 text-info">
                {{
                  result.final_feerate_sats_vb != null
                    ? (result.final_feerate_sats_vb | number: '1.0-3') + ' sat/vB'
                    : 'unknown'
                }}
              </div>
              <div class="small text-muted">
              </div>
            </div>
          </div>
        </div>

        <!-- Broken Heuristics List -->
        <h3 class="h6 mb-2">Privacy gains</h3>
        <ul class="list-group mb-3">
          <li
            *ngFor="let h of result.heuristics_broken"
            class="list-group-item bg-transparent d-flex align-items-center gap-2"
          >
            <span class="text-success">&check;</span>
            <span class="fw-semibold">{{ h }}</span>
          </li>
        </ul>

        <!-- Validation Notes -->
        <h3 class="h6 mb-2">Details</h3>
        <ul class="list-group list-group-flush">
          <li
            *ngFor="let msg of result.validation_messages"
            class="list-group-item bg-transparent text-muted small px-0"
          >
            &bull; {{ msg }}
          </li>
        </ul>
      </div>
    </div>
  `,
  styles: [
    `
      .nav-link {
        color: inherit;
        padding: 0.4rem 0.8rem;
        border-radius: 0.375rem;
      }
      .nav-link.active {
        background-color: var(--bs-primary, #f7931a);
        color: #fff;
      }
    `,
  ],
})
export class PayjoinAnalyzeComponent implements OnDestroy {
  originalPsbt = '';
  proposalPsbt = '';
  paymentIndex: number | null = null;
  disableSubstitution = true;
  feeIndex: number | null = null;
  feeLimit: number | null = null;
  finalPsbt = '';
  minFeerate: number | null = null;
  analyzing = false;
  errorMessage: string | null = null;
  result: PayjoinProposalAnalysisResult | null = null;
  private pending?: Subscription;
  private generation = 0;
  private networkSubscription: Subscription;

  edited(): void {
    this.generation++;
    this.pending?.unsubscribe();
    this.pending = undefined;
    this.result = null;
    this.errorMessage = null;
    this.analyzing = false;
  }
  ngOnDestroy(): void {
    this.edited();
    this.networkSubscription.unsubscribe();
  }

  constructor(
    @Inject(PayjoinApiService) private api: PayjoinApiService,
    @Inject(ChangeDetectorRef) private cd: ChangeDetectorRef,
    @Inject(StateService) state: StateService
  ) {
    this.networkSubscription = state.networkChanged$.subscribe(() => {
      this.edited();
      this.cd.markForCheck();
    });
  }

  get isSample(): boolean {
    return (this.originalPsbt || '').trim() === PAYJOIN_SAMPLE.original_psbt
      && (this.proposalPsbt || '').trim() === PAYJOIN_SAMPLE.proposal_psbt
      && !(this.finalPsbt || '').trim();
  }

  loadDemoPsbts(): void {
    this.originalPsbt = PAYJOIN_SAMPLE.original_psbt;
    this.proposalPsbt = PAYJOIN_SAMPLE.proposal_psbt;
    this.paymentIndex = 0;
    this.disableSubstitution = true;
    this.feeIndex = null;
    this.feeLimit = null;
    this.finalPsbt = '';
    this.minFeerate = null;
    this.analyze();
  }

  analyze(): void {
    this.edited();
    if (!this.originalPsbt || !this.proposalPsbt) return;
    const generation = this.generation;
    this.analyzing = true;
    this.errorMessage = null;
    this.result = null;

    const policy = {
      ...(this.paymentIndex !== null
        ? {
            payment_output_index: this.paymentIndex,
            disable_output_substitution: this.disableSubstitution,
          }
        : {}),
      ...(this.feeIndex !== null
        ? { additional_fee_output_index: this.feeIndex }
        : {}),
      ...(this.feeLimit !== null
        ? { max_additional_fee_contribution: this.feeLimit }
        : {}),
      ...(this.finalPsbt.trim()
        ? { final_signed_psbt: this.finalPsbt.trim() }
        : {}),
      ...(this.minFeerate !== null ? { min_feerate: this.minFeerate } : {}),
    };
    this.pending = this.api
      .analyzeProposal$(
        this.originalPsbt.trim(),
        this.proposalPsbt.trim(),
        policy
      )
      .subscribe({
        next: (res) => {
          if (generation !== this.generation) return;
          this.result = res;
          this.analyzing = false;
          this.cd.markForCheck();
        },
        error: (err) => {
          if (generation !== this.generation) return;
          this.errorMessage =
            'Could not check these PSBTs.';
          this.analyzing = false;
          this.cd.markForCheck();
        },
      });
  }
}
