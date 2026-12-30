import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, distinctUntilChanged, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { sha256 } from '@scure/btc-signer/utils.js';
import { looksLikeSecret } from '../workbench/psbt-inspect';
import { DlcApiService } from './dlc.service';
import { DLC_STYLES, DlcHeadComponent, Payout, payouts } from './dlc-look';

@Component({
  selector: 'app-dlc-inspect',
  standalone: true,
  imports: [CommonModule, FormsModule, DlcHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head heading="Does my contract add up?" i18n-heading="@@mempool.dlc-check.does-my-contract-add-up"></app-dlc-head>
      <section class="panel">
        <div class="field"><label for="dlc-package" i18n="@@mempool.dlc-check.your-contract">Your contract</label><textarea id="dlc-package" class="form-control" rows="6" [(ngModel)]="packageInput" (ngModelChange)="edited()" maxlength="500000" placeholder="Paste the contract file" i18n-placeholder="@@mempool.dlc-check.paste-the-contract-file" autocomplete="off" spellcheck="false" aria-describedby="dlc-sent"></textarea><p id="dlc-sent" class="quiet" i18n="@@mempool.dlc-check.it-is-sent-to-our-server-never-pas">It is sent to our server. Never paste private keys.</p></div>
        <div class="go"><button type="button" class="btn btn-primary" (click)="verifyPackage()" [disabled]="verifying || !packageInput.trim()">{{ verifying ? say.checking : say.check }}</button><button type="button" class="btn btn-outline-primary" (click)="loadSample()" i18n="@@mempool.dlc-check.example">Example</button></div>
        <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
      </section>
      <div aria-live="polite">
        <section *ngIf="report as r" class="panel">
          <span *ngIf="packageInput === sample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
          <h2 [class.bad]="r.valid === false">{{ r.valid === false ? say.theAmountsDoNotAddUp : say.theAmountsAddUp }}</h2>
          <ul *ngIf="r.valid === false" class="problems"><li *ngFor="let e of problems">{{ e }}</li></ul>
          <ng-container *ngIf="r.total_collateral_sats !== null"><p class="big">{{ r.total_collateral_sats | number }} sats</p><p i18n="@@mempool.dlc-check.locked-in-this-contract">locked in this contract</p></ng-container>
          <div *ngIf="rows.length" class="rows"><div class="key"><span><i class="a" aria-hidden="true"></i><ng-container i18n="@@mempool.dlc-check.first-person">First person</ng-container></span><span><i class="b" aria-hidden="true"></i><ng-container i18n="@@mempool.dlc-check.second-person">Second person</ng-container></span></div>
            <ul><li *ngFor="let row of rows.slice(0, shown)"><b>{{ row.name }}</b><span class="bar" aria-hidden="true"><i class="a" [style.flex-grow]="row.share"></i><i class="b" [style.flex-grow]="100 - row.share"></i></span><span class="sums"><span><span class="visually-hidden" i18n="@@mempool.dlc-check.first-person">First person </span>{{ row.first | number }}</span><span><span class="visually-hidden" i18n="@@mempool.dlc-check.second-person">Second person </span>{{ row.second | number }}</span></span></li></ul>
            <button *ngIf="rows.length > shown" type="button" class="btn btn-outline-primary" (click)="shown = shown + 20" i18n="@@mempool.dlc-check.show-more">Show more</button></div>
          <p class="note"><b i18n="@@mempool.dlc-check.this-checks-the-amounts-only">This checks the amounts only.</b><br><ng-container i18n="@@mempool.dlc-check.not-the-signatures-the-judge-or-wh">Not the signatures, the judge or whether the bitcoin is there.</ng-container></p>
        </section>
      </div>
    </div>
  `,
  styles: [DLC_STYLES, `
    .problems { margin: 0; padding-left: 20px; text-align: left; }
    .rows { display: grid; gap: 16px; width: 100%; }
    .rows ul { display: grid; gap: 16px; list-style: none; margin: 0; padding: 0; text-align: left; }
    .rows li { display: grid; gap: 6px; overflow-wrap: anywhere; }
    .key { display: flex; flex-wrap: wrap; gap: 8px 20px; justify-content: center; }
    .key span { align-items: center; display: inline-flex; gap: 8px; }
    .key i { border-radius: 4px; height: 16px; width: 16px; }
    .a { background: var(--u-brand); }
    .b { background: var(--u-text-secondary); }
    .bar { display: flex; gap: 2px; height: 18px; }
    .bar i { border-radius: 4px; flex-basis: 0; }
    .sums { display: flex; justify-content: space-between; }
  `],
})
export class DlcInspectComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    theAmountsDoNotAddUp: $localize`:@@mempool.dlc-check.the-amounts-do-not-add-up:The amounts do not add up`,
    theAmountsAddUp: $localize`:@@mempool.dlc-check.the-amounts-add-up:The amounts add up`,
  };
  rows: Payout[] = [];
  shown = 12;
  readonly sample = JSON.stringify({
    parties: [{collateral_sats: 10000}, {collateral_sats: 10000}],
    cets: [{outcome: $localize`:@@mempool.dlc-check.price-goes-up:Price goes up`, local_payout_sats: 19000, remote_payout_sats: 0, fee_sats: 1000}, {outcome: $localize`:@@mempool.dlc-check.price-goes-down:Price goes down`, local_payout_sats: 0, remote_payout_sats: 19000, fee_sats: 1000}],
    refund: {local_payout_sats: 9500, remote_payout_sats: 9500},
  }, null, 2);
  /** The server's findings in plain words, each once. */
  get problems(): string[] {
    const plain: [RegExp, string][] = [[/exactly two parties/, $localize`:@@mempool.dlc-check.a-contract-needs-two-people:A contract needs two people.`], [/collateral must be|Total collateral/, $localize`:@@mempool.dlc-check.a-locked-amount-is-missing-or-wrong:A locked amount is missing or wrong.`], [/at least one CET/, $localize`:@@mempool.dlc-check.there-is-no-result-that-pays-anyone:There is no result that pays anyone.`],
      [/payouts and fees must/, $localize`:@@mempool.dlc-check.a-payment-or-fee-is-not-a-whole-numb:A payment or fee is not a whole number of sats.`], [/do not conserve/, $localize`:@@mempool.dlc-check.a-result-pays-out-more-or-less-than:A result pays out more or less than was locked.`], [/missing refund/, $localize`:@@mempool.dlc-check.nobody-gets-paid-back-if-the-judge-s:Nobody gets paid back if the judge stays silent.`], [/^Refund/, $localize`:@@mempool.dlc-check.the-money-paid-back-is-wrong:The money paid back is wrong.`]];
    return [...new Set<string>((this.report?.errors ?? []).map((e: string) => plain.find(([find]) => find.test(e))?.[1] ?? e))];
  }
  packageInput = '';
  verifying = false;
  report: any = null;
  error: string | null = null;
  private request?: Subscription;
  private networkSubscription?: Subscription;

  constructor(private dlcApi: DlcApiService, private cdr: ChangeDetectorRef, private network: StateService) {}

  ngOnInit(): void {
    this.networkSubscription = this.network.networkChanged$.pipe(startWith(this.network.network), distinctUntilChanged()).subscribe(() => this.edited());
  }

  edited(): void {
    this.request?.unsubscribe();
    this.request = undefined;
    this.verifying = false;
    this.report = null;
    this.rows = [];
    this.shown = 12;
    this.error = null;
    this.cdr.markForCheck();
  }

  loadSample(): void {
    this.edited();
    this.packageInput = this.sample;
  }

  verifyPackage(): void {
    this.edited();
    let pkg: unknown;
    try {
      if (this.packageInput.length > 500000) {throw new Error($localize`:@@mempool.dlc-check.this-contract-is-too-long:This contract is too long.`);}
      const secret = looksLikeSecret(this.packageInput);
      if (secret) {this.packageInput = '';throw new Error(secret);}
      try { pkg = JSON.parse(this.packageInput); } catch { throw new Error($localize`:@@mempool.dlc-check.this-is-not-a-contract-file-copy-all:This is not a contract file. Copy all of it.`); }
      if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {throw new Error($localize`:@@mempool.dlc-check.this-is-not-a-contract-file-copy-all:This is not a contract file. Copy all of it.`);}
    } catch (error) {
      this.error = error instanceof Error ? error.message : $localize`:@@mempool.dlc-check.this-is-not-a-contract-file-copy-all:This is not a contract file. Copy all of it.`;
      return;
    }
    const digest = Array.from(sha256(new TextEncoder().encode(JSON.stringify(pkg))), b => b.toString(16).padStart(2, '0')).join('');
    const network = this.network.network || 'mainnet';
    this.verifying = true;
    this.request = this.dlcApi.verifyContractPackage$(pkg).subscribe({
      next: report => {
        this.verifying = false;
        const textList = (value: unknown): value is string[] => Array.isArray(value) && value.length <= 10000 && value.every(x => typeof x === 'string');
        if (!report || report.input_sha256 !== digest || report.configured_network !== network ||
          report.cryptographic_verification !== 'not-established' || typeof report.scope !== 'string' ||
          !textList(report.errors) || !textList(report.warnings) ||
          !Number.isSafeInteger(report.cet_count) || report.cet_count < 0 || report.cet_count > 4096 ||
          !(report.total_collateral_sats === null || Number.isSafeInteger(report.total_collateral_sats) && report.total_collateral_sats >= 0 && report.total_collateral_sats <= 2100000000000000) ||
          !(report.valid === null && report.structural_checks_passed === true && report.errors.length === 0 || report.valid === false && report.structural_checks_passed === false && report.errors.length > 0)) {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
        } else {this.report = report;this.rows = payouts(pkg);}
        this.cdr.markForCheck();
      },
      error: error => {
        this.verifying = false;
        this.error = $localize`:@@mempool.common.off:Not available right now.`;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {this.edited();this.networkSubscription?.unsubscribe();}
}
