import { Component, Input, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { OFFCHAIN_STYLES, OffchainHeadComponent, OffchainPictureComponent } from './offchain-look';
import { StateService } from '@app/services/state.service';
import { OffchainApiService } from './offchain.service';
import { OFFCHAIN_SIGNED_SAMPLE } from './offchain-signed-sample';
import { failureText } from '@app/universe/page-state/failure-text';

export function publicOffchainPackage(text: string, kind: 'statechain' | 'coinswap') {
  if (text.length > 1000000) throw Error('This file is too big.');
  const data = JSON.parse(text), field = kind === 'statechain' ? 'backup_transactions' : 'contracts';
  const profile = kind === 'statechain' ? 'bitcoin-backup-sequence-v1' : 'teleport-p2wsh-contracts-v1';
  if (!data || Array.isArray(data) || data.verification_profile !== profile || !['mainnet','testnet','testnet4','signet','regtest'].includes(data.network) || Object.keys(data).some(key => !['verification_profile','network',field].includes(key))) throw Error('This is the wrong kind of file, or it holds something extra. Compare it with the example.');
  if (!Array.isArray(data[field]) || !data[field].length || data[field].length > 32) throw Error('Use 1 to 32 transactions.');
  const allowed = kind === 'statechain' ? ['transaction_hex','locktime'] : ['role','transaction_hex','refund_transaction_hex','redeem_script_hex'];
  for (const entry of data[field]) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).some(key => !allowed.includes(key))) throw Error('Something here does not belong, and it may be secret. It was not sent.');
    for (const field of allowed.filter(key => key.endsWith('_hex'))) if (typeof entry[field] !== 'string' || !/^(?:[0-9a-f]{2}){1,100000}$/i.test(entry[field])) throw Error('A transaction is damaged. Copy it again.');
    if (kind === 'statechain' && entry.locktime !== undefined && (!Number.isInteger(entry.locktime) || entry.locktime <= 0)) throw Error('A lock time is wrong.');
    if (kind === 'coinswap' && !['forward_contract','backward_contract'].includes(entry.role)) throw Error('A contract is marked with the wrong side.');
  }
  return data;
}

@Component({
  selector: 'app-offchain-package-workspace', standalone: true,
  imports: [CommonModule, FormsModule, OffchainHeadComponent, OffchainPictureComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-offchain-head [heading]="kind === 'statechain' ? txts.checkAStatechainTransfer : txts.checkACoinswap"></app-offchain-head>
      <section class="panel">
        <div class="answer" aria-live="polite">
          <app-offchain-picture *ngIf="!report && !error && !verifying" [kind]="kind"></app-offchain-picture>
          <h2 *ngIf="verifying" i18n="@@mempool.common.checking">Checking…</h2>
          <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
          <div *ngIf="error" role="alert"><h2>{{ error }}</h2></div>
          <ng-container *ngIf="report">
            <svg class="picture" viewBox="0 0 48 48" aria-hidden="true" [class.good]="report.is_valid" [class.bad]="!report.is_valid"><circle cx="24" cy="24" r="20" /><path [attr.d]="report.is_valid ? 'M15 25l6 6 12-14' : 'M17 17l14 14M31 17 17 31'" /></svg>
            <h2>{{ report.is_valid ? txts.theSignaturesAreRight : txts.somethingIsWrongHere }}</h2>
            <p *ngIf="report.is_valid">{{ kind === 'statechain' ? txts.weCannotSeeWhetherAnEarlierOwn : txts.eachRefundClockStartsWhenItsOw }}</p>
            <p *ngIf="report.is_valid && report.earliest_unilateral_exit_height > 0"><ng-container i18n="@@mempool.off-check.you-can-take-the-coin-out-from-blo">You can take the coin out from block</ng-container>&ngsp;<b>{{ report.earliest_unilateral_exit_height | number }}</b>.</p>
            <details><summary i18n="@@mempool.common.details">Details</summary><p *ngIf="report.checkpoint" i18n="@@mempool.off-check.checked-at-block-n">Checked at block {{ report.checkpoint.block_height | number }}</p><pre>{{ report.transactions | json }}</pre></details>
          </ng-container>
        </div>
        <form (ngSubmit)="verifyPackage()">
          <label [for]="kind + '-verify-package'">{{ kind === 'statechain' ? txts.backupFile : txts.swapFile }}</label>
          <textarea class="form-control" rows="6" name="package" [id]="kind + '-verify-package'" placeholder="Paste it here" i18n-placeholder="@@mempool.off-check.paste-it-here" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="packageInput" (ngModelChange)="clear()"></textarea>
          <input #file type="file" accept=".json,.txt,application/json,text/plain" hidden (change)="open(file)">
          <button class="btn btn-primary" type="submit" [disabled]="verifying || !packageInput.trim()" i18n="@@mempool.common.check">Check</button>
          <button class="btn btn-outline-secondary" type="button" (click)="file.click()" i18n="@@mempool.off-check.open-a-file">Open a file</button>
          <button class="btn btn-outline-secondary" type="button" *ngIf="!packageInput" (click)="loadSample()" i18n="@@mempool.off-check.see-an-example">See an example</button>
        </form>
        <p class="lock"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" /></svg><ng-container i18n="@@mempool.off-check.never-paste-keys-or-secret-words">Never paste keys or secret words</ng-container></p>
      </section>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    .answer { align-items: center; display: flex; flex-direction: column; gap: 12px; width: 100%; }
    textarea, pre { font-family: monospace; }
    pre { background: var(--u-surface-inset); border-radius: var(--u-radius-md); margin: 8px 0 0; overflow-wrap: anywhere; padding: 12px; text-align: left; white-space: pre-wrap; }
  `],
})
export class OffchainPackageWorkspaceComponent implements OnDestroy {
  /** Words the page switches between. */
  readonly txts = {
    theSignaturesAreRight: $localize`:@@mempool.off-check.the-signatures-are-right:The signatures are right`,
    somethingIsWrongHere: $localize`:@@mempool.off-check.something-is-wrong-here:Something is wrong here`,
    weCannotSeeWhetherAnEarlierOwn: $localize`:@@mempool.off-check.we-cannot-see-whether-an-earlier-own:We cannot see whether an earlier owner still has a key.`,
    eachRefundClockStartsWhenItsOw: $localize`:@@mempool.off-check.each-refund-clock-starts-when-its-ow:Each refund clock starts when its own payment confirms.`,
    backupFile: $localize`:@@mempool.off-check.backup-file:Backup file`,
    swapFile: $localize`:@@mempool.off-check.swap-file:Swap file`,
    checkAStatechainTransfer: $localize`:@@mempool.off-check.check-a-statechain-transfer:Check a statechain transfer`,
    checkACoinswap: $localize`:@@mempool.off-check.check-a-coinswap:Check a CoinSwap`,
  };
  @Input() kind: 'statechain' | 'coinswap' = 'statechain';
  packageInput = ''; verifying = false; report: any = null; error: string | null = null;
  private request?: Subscription; private network: Subscription; private generation = 0;
  constructor(private api: OffchainApiService, private cdr: ChangeDetectorRef, state: StateService) {
    this.network = state.networkChanged$.subscribe(() => this.clear());
  }
  clear() { this.generation++; this.request?.unsubscribe(); this.verifying = false; this.report = null; this.error = null; this.cdr.markForCheck(); }
  /** Reads a chosen file on this device. Nothing is sent until Check. */
  open(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.clear();
    if (file.size > 1000000) { this.error = 'This file is too big.'; return; }
    const generation = this.generation;
    file.text().then(text => { if (generation !== this.generation) return; this.packageInput = text; this.cdr.markForCheck(); }, () => { this.error = 'Could not read this file.'; this.cdr.markForCheck(); });
  }
  get isSample(): boolean { return (this.packageInput || '').trim() === JSON.stringify(OFFCHAIN_SIGNED_SAMPLE[this.kind], null, 2); }
  loadSample() { this.clear(); this.packageInput = JSON.stringify(OFFCHAIN_SIGNED_SAMPLE[this.kind], null, 2); }
  verifyPackage() {
    this.clear();
    let data: any;
    try { data = publicOffchainPackage(this.packageInput, this.kind); }
    catch (error) { this.error = error instanceof SyntaxError ? 'This is not a valid file. Copy it again.' : (error as Error).message; return; }
    this.verifying = true; const generation = this.generation;
    const operation = this.kind === 'statechain' ? this.api.verifyStatechainTransfer$(data) : this.api.verifyCoinswapPackage$(data);
    this.request = operation.subscribe({ next: result => { if(generation !== this.generation) return; this.report = result; this.verifying = false; this.cdr.markForCheck(); }, error: error => { if(generation !== this.generation) return; this.error = this.isSample && error?.status === 400 ? 'Examples are from a practice network, so they cannot be checked here.' : failureText(error, 'This file was refused. Check it is the right kind.'); this.verifying = false; this.cdr.markForCheck(); } });
  }
  ngOnDestroy() { this.clear(); this.network.unsubscribe(); }
}
