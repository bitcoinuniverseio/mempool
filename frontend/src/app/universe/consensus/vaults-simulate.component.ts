import {
  Component,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  OnDestroy,
  Inject, Optional,
} from '@angular/core';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import {
  ConsensusApiService,
  CovenantSimulationResult,
} from './consensus.service';
import { EXAMPLE_HASH, EXAMPLE_PAYMENT } from './vault-example';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-vaults-simulate',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div
          class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2"
        >
          <h1 class="m-0" i18n="@@mempool.vault-test.vault-check">Vault check</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3" i18n="@@mempool.vault-test.is-this-payment-the-one-the-vault">
          Is this payment the one the vault planned?
        </p>

        <!-- Navigation Tabs -->
        <nav
          class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle"
        >
          <a class="nav-link" [routerLink]="'/labs/consensus' | relativeUrl"
             i18n="@@mempool.vaults.proposals">Proposals</a
          >
          <a
            class="nav-link"
            [routerLink]="'/labs/consensus/compare' | relativeUrl"
             i18n="@@mempool.vaults.compare">Compare</a
          >
          <a class="nav-link" [routerLink]="'/labs/vaults' | relativeUrl"
             i18n="@@mempool.vaults.vaults">Vaults</a
          >
          <a
            class="nav-link"
            [routerLink]="'/labs/vaults/designer' | relativeUrl"
             i18n="@@mempool.vaults.designer">Designer</a
          >
          <a
            class="nav-link active"
            [routerLink]="'/labs/vaults/simulate' | relativeUrl"
             i18n="@@mempool.common.check">Check</a
          >
        </nav>
      </header>

      <p *ngIf="proposalId !== 'bip-119'" class="other">
        <ng-container i18n="@@mempool.vault-test.this-tool-checks-bip-119-vaults">This tool checks BIP 119 vaults.</ng-container>
        <a [routerLink]="'/labs/vaults/simulate' | relativeUrl" i18n="@@mempool.vault-plan.start-one">Start one</a>
      </p>

      <form *ngIf="proposalId === 'bip-119'" (ngSubmit)="runSimulation()" class="check">
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
        <div>
          <label for="ctv-script" i18n="@@mempool.vault-test.planned-hash">Planned hash</label>
          <input id="ctv-script" name="covenantScript" class="form-control font-monospace" placeholder="64 characters" i18n-placeholder="@@mempool.vault-plan.64-characters" autocomplete="off" spellcheck="false" [(ngModel)]="plannedHash" (ngModelChange)="edited()" />
        </div>
        <div>
          <label for="ctv-transaction" i18n="@@mempool.watch.kind-payment">Payment</label>
          <textarea id="ctv-transaction" name="transactionHex" class="form-control font-monospace" placeholder="Raw transaction (hex)" i18n-placeholder="@@mempool.vault-test.raw-transaction-hex" autocomplete="off" spellcheck="false" [(ngModel)]="transactionHex" (ngModelChange)="edited()" rows="4"></textarea>
        </div>
        <details>
          <summary i18n="@@mempool.vault-test.more">More</summary>
          <label for="ctv-index" i18n="@@mempool.vault-test.input-counted-from-0">Input, counted from 0</label>
          <input id="ctv-index" name="inputIndex" type="number" inputmode="numeric" min="0" step="1" class="form-control" [(ngModel)]="inputIndex" (ngModelChange)="edited()" />
        </details>
        <div class="actions">
          <button type="submit" class="btn btn-primary" [disabled]="simulating || !transactionHex || !covenantScript">{{ simulating ? 'Checking…' : 'Check payment' }}</button>
          <button type="button" class="btn btn-outline-secondary" [disabled]="simulating" (click)="example()" i18n="@@mempool.swap.example">Try an example</button>
        </div>
        <p *ngIf="errorMessage" class="text-danger m-0" role="alert">{{ errorMessage }}</p>
      </form>
      <p *ngIf="errorMessage && proposalId !== 'bip-119'" class="text-danger" role="alert">{{ errorMessage }}</p>

      <section *ngIf="result" class="check" aria-live="polite">
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
        <div class="pair" [class.match]="result.template_matches">
          <div><b i18n="@@mempool.snap-say.t-plan">Plan</b><code>{{ short(result.committed_template_hash) }}</code></div>
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="20" />
            <path *ngIf="result.template_matches" d="M15 24l6 7l12 -14" />
            <path *ngIf="!result.template_matches" d="M17 17l14 14M31 17l-14 14" />
          </svg>
          <div><b i18n="@@mempool.watch.kind-payment">Payment</b><code>{{ short(result.calculated_template_hash) }}</code></div>
        </div>
        <h2>{{ result.template_matches ? 'Same payment as planned' : 'Not the planned payment' }}</h2>
        <p *ngIf="result.template_matches" i18n="@@mempool.vault-test.this-does-not-prove-the-vault-is-s">This does not prove the vault is safe.</p>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <p class="font-monospace text-break">{{ result.calculated_template_hash }}</p>
          <p>{{ result.scope }}</p>
          <p *ngFor="let r of result.covenant_restrictions_summary">{{ r }}</p>
        </details>
      </section>
    </div>
  `,
  styles: [
    `
      .check { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 16px; display: grid; gap: 16px; margin: 0 0 16px; max-width: 720px; padding: 16px; }
      .check .u-sample-badge { justify-self: start; margin: 0; }
      .check h2 { font-size: 20px; font-weight: 700; margin: 0; text-align: center; }
      .check h2 + p { margin: 0; text-align: center; }
      label { color: var(--u-text-secondary); display: block; margin: 0 0 4px; }
      .form-control { min-height: 48px; }
      .actions { display: flex; flex-wrap: wrap; gap: 12px; }
      .actions .btn { min-height: 48px; }
      summary { cursor: pointer; font-weight: 600; min-height: 44px; padding-top: 10px; }
      .other a { align-items: center; display: inline-flex; min-height: 44px; text-decoration: underline; }
      .pair { align-items: center; background: var(--u-surface-sunken); border-radius: 12px; display: grid; gap: 8px; grid-template-columns: 1fr auto 1fr; padding: 16px 8px; text-align: center; }
      .pair > div { display: grid; gap: 4px; min-width: 0; }
      .pair code { background: none; color: var(--u-text-secondary); font-size: 14px; }
      .pair svg { height: 56px; width: 56px; }
      .pair circle { fill: var(--u-state-unavailable); }
      .pair.match circle { fill: var(--u-state-proven); }
      .pair path { fill: none; stroke: var(--u-surface-raised); stroke-linecap: round; stroke-linejoin: round; stroke-width: 4; }
      .nav-link {
        color: inherit;
        padding: 0.4rem 0.8rem;
        border-radius: 0.375rem;
      }
      .nav-link.active {
        background-color: var(--u-brand);
        color: var(--u-brand-contrast);
      }
    `,
  ],
})
export class VaultsSimulateComponent implements OnDestroy {
  proposalId = 'bip-119';
  simulating = false;
  errorMessage: string | null = null;
  result: CovenantSimulationResult | null = null;
  transactionHex = '';
  covenantScript = '';
  inputIndex = 0;
  private request?: Subscription;
  private network: Subscription;
  private revision = 0;
  private context?:Subscription;
  /** People paste the hash; the check wants the small script around it. A pasted script works too. */
  get plannedHash(): string {
    return /^20([0-9a-f]{64})b3$/i.exec(this.covenantScript)?.[1] ?? this.covenantScript;
  }
  set plannedHash(value: string) {
    const text = value.trim();
    this.covenantScript = /^[0-9a-f]{64}$/i.test(text) ? '20' + text.toLowerCase() + 'b3' : text;
  }
  get isSample(): boolean {
    return this.transactionHex === EXAMPLE_PAYMENT || this.plannedHash === EXAMPLE_HASH;
  }
  short(hash: string): string {
    return hash.slice(0, 6) + '…' + hash.slice(-6);
  }
  example(): void {
    this.edited();
    this.plannedHash = EXAMPLE_HASH;
    this.transactionHex = EXAMPLE_PAYMENT;
    this.inputIndex = 0;
  }
  edited(): void {
    this.revision++;
    this.request?.unsubscribe();
    this.result = null;
    this.errorMessage = null;
    this.simulating = false;
  }
  ngOnDestroy(): void {
    this.edited();
    this.network.unsubscribe();this.context?.unsubscribe();
  }

  constructor(
    @Inject(ConsensusApiService) private api: ConsensusApiService,
    @Inject(ChangeDetectorRef) private cd: ChangeDetectorRef,
    @Inject(StateService) state: StateService,
    @Optional() @Inject(ActivatedRoute) route?:ActivatedRoute
  ) {
    this.context=route?.queryParamMap.subscribe(params=>{this.edited();this.proposalId='bip-119';this.covenantScript='';this.transactionHex='';const proposal=params.get('proposal'),ctv=params.get('ctv');if(proposal){if(!['bip-119','bip-347','bip-443'].includes(proposal)){this.errorMessage='Unsupported proposal context.';return;}this.proposalId=proposal;}if(ctv!==null){if(!/^[0-9a-fA-F]{64}$/.test(ctv)){this.errorMessage='Invalid CTV commitment context.';return;}this.covenantScript='20'+ctv.toLowerCase()+'b3';}this.cd.markForCheck();});
    this.network = state.networkChanged$.subscribe(() => {
      this.edited();
      this.cd.markForCheck();
    });
  }

  runSimulation(): void {
    this.edited();
    const revision = this.revision;
    this.simulating = true;
    this.errorMessage = null;
    this.result = null;

    this.request = this.api
      .simulateCovenant$({
        proposal_id: this.proposalId,
        covenant_script: this.covenantScript,
        transaction_hex: this.transactionHex,
        input_index: this.inputIndex,
      })
      .subscribe({
        next: (res) => {
          if (revision !== this.revision) return;
          this.result = res;
          this.simulating = false;
          this.cd.markForCheck();
        },
        error: (err) => {
          if (revision !== this.revision) return;
          this.errorMessage = err?.status === 400
            ? 'We could not read this. Check the hash and the payment.'
            : 'Could not check right now. Please try again.';
          this.simulating = false;
          this.cd.markForCheck();
        },
      });
  }
}
