import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, distinctUntilChanged, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { DlcApiService } from './dlc.service';
import { rawTransactionId } from '../private-submission/submission-validation';
import { DLC_STYLES, DlcHeadComponent, DlcTryComponent } from './dlc-look';
import { sourceOff } from '@app/universe/page-state/source-off';

@Component({
  selector: 'app-dlc-simulate',
  standalone: true,
  imports: [CommonModule, FormsModule, DlcHeadComponent, DlcTryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head heading="Try every ending" i18n-heading="@@mempool.dlc-try.try-every-ending"></app-dlc-head>
      <section class="panel"><app-dlc-try></app-dlc-try></section>
      <details class="lab"><summary i18n="@@mempool.dlc-try.run-a-real-test">Run a real test</summary>
        <section class="panel">
          <div class="field"><label for="dlc-simulate-scenario" i18n="@@mempool.dlc-try.what-happens">What happens</label><select id="dlc-simulate-scenario" class="form-select" [(ngModel)]="scenarioType" (ngModelChange)="edited()"><option value="settlement" i18n="@@mempool.dlc-try.the-judge-answers">The judge answers</option><option value="oracle_outage" i18n="@@mempool.dlc-try.the-judge-is-gone">The judge is gone</option><option value="conflicting_attestations" i18n="@@mempool.dlc-try.the-judge-gives-two-answers">The judge gives two answers</option><option value="refund_timeout" i18n="@@mempool.dlc-try.time-runs-out">Time runs out</option><option value="reorg" i18n="@@mempool.dlc-try.bitcoin-replaces-a-block">Bitcoin replaces a block</option></select></div>
          <div class="field"><label for="dlc-simulate-contract" i18n="@@mempool.dlc-try.contract-id">Contract ID</label><input id="dlc-simulate-contract" class="form-control" [(ngModel)]="contractId" (ngModelChange)="edited()" maxlength="128" autocomplete="off" spellcheck="false"></div>
          <div class="field"><label for="dlc-simulate-oracle" i18n="@@mempool.dlc-try.judge-ids-with-commas">Judge IDs, with commas</label><input id="dlc-simulate-oracle" class="form-control" [(ngModel)]="selectedOracle" (ngModelChange)="edited()" maxlength="2048" autocomplete="off" spellcheck="false"></div>
          <div class="field"><label for="dlc-simulate-outcome" i18n="@@mempool.dlc-try.answer-optional">Answer (optional)</label><input id="dlc-simulate-outcome" class="form-control" [(ngModel)]="outcome" (ngModelChange)="edited()" maxlength="128" autocomplete="off" spellcheck="false"></div>
          <button type="button" class="btn btn-primary wide" (click)="runSimulation()" [disabled]="simulating || !contractId.trim() || !selectedOracle.trim()">{{ simulating ? say.running : say.runTheTest }}</button>
          <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
          <div *ngIf="result" class="field" aria-live="polite"><h2>{{ endings[result.status] }}</h2><p>{{ result.message }}</p><p class="note" i18n="@@mempool.dlc-try.test-coins-only-we-did-not-check-t">Test coins only. We did not check the signatures.</p><dl class="more"><dt i18n="@@mempool.dlc-try.payment-that-locks">Payment that locks</dt><dd>{{ fundingTxid }}</dd><dt i18n="@@mempool.dlc-try.payment-that-ends-it">Payment that ends it</dt><dd>{{ closingTxid }}</dd></dl></div>
        </section>
      </details>
    </div>
  `,
  styles: [DLC_STYLES, `
    .lab { display: block; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); }
  `],
})
export class DlcSimulateComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    running: $localize`:@@mempool.dlc-try.running:Running…`,
    runTheTest: $localize`:@@mempool.dlc-try.run-the-test:Run the test`,
  };
  readonly endings: Record<string, string> = { simulated_success: $localize`:@@mempool.dlc-try.the-winner-was-paid:The winner was paid`, simulated_refund: $localize`:@@mempool.dlc-try.both-got-their-money-back:Both got their money back`, simulated_conflict: $localize`:@@mempool.dlc-try.the-judge-gave-two-answers:The judge gave two answers` };
  scenarioType = 'settlement';
  selectedOracle = '';
  contractId = '';
  outcome = '';
  simulating = false;
  result: any = null;
  error: string | null = null;
  fundingTxid: string | null = null;
  closingTxid: string | null = null;
  private request?: Subscription;
  private networkSubscription?: Subscription;

  constructor(private dlcApi: DlcApiService, private cdr: ChangeDetectorRef, private network: StateService) {}
  ngOnInit(): void {
    this.networkSubscription = this.network.networkChanged$.pipe(startWith(this.network.network), distinctUntilChanged()).subscribe(() => this.edited());
  }
  edited(): void {
    this.request?.unsubscribe();this.request = undefined;this.simulating = false;
    this.result = null;this.error = null;this.fundingTxid = null;this.closingTxid = null;this.cdr.markForCheck();
  }
  runSimulation(): void {
    this.edited();
    const oracles = this.selectedOracle.split(',').map(id => id.trim()).filter(Boolean);
    const id = /^[A-Za-z0-9._:-]{1,128}$/;
    if (!['settlement','oracle_outage','conflicting_attestations','refund_timeout','reorg'].includes(this.scenarioType) ||
      !id.test(this.contractId) || !oracles.length || oracles.length > 16 || new Set(oracles).size !== oracles.length ||
      oracles.some(value => !id.test(value)) || this.outcome.length > 128) {
      this.error = $localize`:@@mempool.dlc-try.check-the-ids-use-letters-numbers-do:Check the IDs. Use letters, numbers, dots and dashes, and name each judge once.`;return;
    }
    const params = {scenario: this.scenarioType, contract_id: this.contractId, oracle_ids: oracles, ...(this.outcome ? {outcome: this.outcome} : {})};
    this.simulating = true;
    this.request = this.dlcApi.runSimulation$(params).subscribe({
      next: result => {
        this.simulating = false;
        try {
          if (!result || result.contract_id !== params.contract_id || result.scenario !== params.scenario ||
            !Array.isArray(result.oracle_ids) || JSON.stringify(result.oracle_ids) !== JSON.stringify(params.oracle_ids) ||
            !['simulated_success','simulated_refund','simulated_conflict'].includes(result.status) || typeof result.message !== 'string' ||
            typeof result.funding_tx_hex !== 'string' || typeof result.closing_tx_hex !== 'string' ||
            result.funding_tx_hex.length > 800000 || result.closing_tx_hex.length > 800000) {throw new Error('Unbound simulation response');}
          this.fundingTxid = rawTransactionId(result.funding_tx_hex);
          this.closingTxid = rawTransactionId(result.closing_tx_hex);
          this.result = result;
        } catch {
          this.fundingTxid = null;this.closingTxid = null;this.error = $localize`:@@mempool.common.off:Not available right now.`;
        }
        this.cdr.markForCheck();
      },
      error: error => {
        this.simulating = false;
        this.error = sourceOff(error) ? $localize`:@@mempool.dlc-try.we-cannot-run-this-test-yet:We cannot run this test yet.` : $localize`:@@mempool.common.off:Not available right now.`;
        this.cdr.markForCheck();
      },
    });
  }
  ngOnDestroy(): void {this.edited();this.networkSubscription?.unsubscribe();}
}
