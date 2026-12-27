import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { IntelligenceApiService } from './intelligence-api.service';
import { failureText } from '@app/universe/page-state/failure-text';

const SAMPLE_TRANSACTIONS = '020000000101010101010101010101010101010101010101010101010101010101010101010000000000ffffffff012823000000000000015100000000';

@Component({
  selector: 'app-policy-lab',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe, PageStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl will">
      <h1 i18n="@@mempool.will-it.title">Will it confirm?</h1>
      <p class="lead" i18n="@@mempool.will-it.lead">Test a payment before you send it.</p>

      <section class="box">
        <label for="will-raw" i18n="@@mempool.will-it.signed">Signed transaction</label>
        <textarea id="will-raw" class="form-control" rows="4" spellcheck="false" autocomplete="off" [(ngModel)]="rawTransactionsInput" (ngModelChange)="invalidate()" placeholder="02000000…"></textarea>
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.will-it.sample">Sample data</span>
        <div class="go">
          <button type="button" class="btn btn-primary" [disabled]="loading || !rawTransactionsInput.trim()" (click)="evaluate()" i18n="@@mempool.common.check">Check</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="!rawTransactionsInput" (click)="loadSample()" i18n="@@mempool.will-it.try">Try an example</button>
        </div>
        <p class="quiet" i18n="@@mempool.will-it.only-test">Our node only tests it. Nothing is sent.</p>
      </section>

      <app-page-state [loading]="loading" [error]="null"></app-page-state>

      <section *ngIf="off" class="box middle" role="status">
        <h2 i18n="@@mempool.will-it.off-title">We cannot test payments yet</h2>
        <p i18n="@@mempool.will-it.off-sent">Already sent it? See where it is.</p>
        <a class="btn btn-primary" [routerLink]="'/mempool/submission' | relativeUrl" i18n="@@mempool.will-it.stuck">Is my payment stuck?</a>
      </section>
      <p *ngIf="errorMessage && !off" class="box middle" role="alert">{{ errorMessage }}</p>

      <ng-container *ngIf="evaluationResult && !loading">
        <section class="box middle verdict" role="status" [class.yes]="allowed === true" [class.no]="allowed === false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="allowed === true ? 'm7.500 12.500 3 3 6-7' : allowed === false ? 'm8.500 8.500 7 7M15.500 8.500l-7 7' : 'M12 7v6M12 16.500v.500'" /></svg>
          <h2>{{ allowed === true ? say.yes : allowed === false ? say.no : say.unsure }}</h2>
          <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.will-it.sample">Sample data</span>
          <ul class="facts">
            <li><b>{{ report.package_feerate_sats_vb == null ? say.unknown : (report.package_feerate_sats_vb | number:'1.0-2') + ' sat/vB' }}</b><span i18n="@@mempool.will-it.rate">Fee rate</span></li>
            <li><b>{{ report.total_fees_sats == null ? say.unknown : (report.total_fees_sats | number) + ' sats' }}</b><span i18n="@@mempool.will-it.fee">Fee</span></li>
          </ul>
          <ng-container *ngIf="blocksAhead !== null">
            <div class="queue" aria-hidden="true"><i *ngFor="let block of ahead"></i><b></b></div>
            <p i18n="@@mempool.will-it.ahead">About {{ blocksAhead | number:'1.0-1' }} blocks ahead of it. Not a promise.</p>
          </ng-container>
        </section>

        <section class="box" *ngFor="let reason of evaluationResult.explanations">
          <h2>{{ reason.plain_language_reason }}</h2>
          <ul class="fixes" *ngIf="reason.remediations?.length"><li *ngFor="let fix of reason.remediations"><b>{{ fix.title }}</b><span>{{ fix.description }}</span><span class="quiet">{{ fix.tradeoffs }}</span></li></ul>
          <details><summary i18n="@@mempool.common.details">Details</summary><p>{{ reason.reject_code }}, {{ reason.scope }}. {{ reason.technical_details }}</p></details>
        </section>

        <details class="box more">
          <summary i18n="@@mempool.will-it.all">All results</summary>
          <dl *ngFor="let member of report.members" class="each">
            <dt i18n="@@mempool.will-it.id">Payment ID</dt><dd>{{ member.txid }}</dd>
            <dt i18n="@@mempool.will-it.accepted">Accepted</dt><dd>{{ yes(member.allowed) }}</dd>
            <dt i18n="@@mempool.will-it.rules">Follows the rules</dt><dd>{{ yes(member.consensus_valid) }}</dd>
            <dt i18n="@@mempool.will-it.relay">Passed on by nodes</dt><dd>{{ yes(member.relay_valid) }}</dd>
            <dt i18n="@@mempool.will-it.size">Size</dt><dd>{{ member.vsize == null ? say.unknown : (member.vsize | number) + ' vB' }}</dd>
            <dt i18n="@@mempool.will-it.fee">Fee</dt><dd>{{ member.fee_sats == null ? say.unknown : (member.fee_sats | number) + ' sats' }}</dd>
            <dt i18n="@@mempool.will-it.rate">Fee rate</dt><dd>{{ member.effective_feerate == null ? say.unknown : (member.effective_feerate | number:'1.0-2') + ' sat/vB' }}</dd>
          </dl>
          <dl *ngIf="evaluationResult.forecast as forecast">
            <dt i18n="@@mempool.will-it.waiting">Payments waiting</dt><dd>{{ forecast.observed_transactions == null ? say.unknown : (forecast.observed_transactions | number) }}</dd>
            <dt i18n="@@mempool.will-it.more">Paying more</dt><dd>{{ forecast.observed_vsize_ahead == null ? say.unknown : (forecast.observed_vsize_ahead | number) + ' vB' }}</dd>
          </dl>
          <p class="quiet" *ngIf="evaluationResult.forecast?.scope">{{ evaluationResult.forecast.scope }} {{ evaluationResult.forecast.unavailable_reason }}</p>
          <p class="quiet">{{ report.scope }} {{ report.package_id }}</p>
        </details>
      </ng-container>
    </div>
  `,
  styles: [`
    .will { color: var(--u-text-primary); display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 48px; padding-top: 24px; }
    h1, .lead { margin: 0; text-align: center; }
    .lead { color: var(--u-text-secondary); font-size: 1.1rem; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; overflow-wrap: anywhere; }
    .box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; gap: 14px; grid-template-columns: minmax(0, 1fr); padding: 20px 16px; }
    .middle { justify-items: center; text-align: center; }
    label { font-weight: 600; margin: 0; }
    textarea { font-family: var(--font-family-monospace, monospace); }
    .u-sample-badge { justify-self: start; }
    .middle .u-sample-badge { justify-self: center; }
    .go { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; }
    .quiet { color: var(--u-text-secondary); }
    .verdict > svg { color: var(--u-text-secondary); fill: none; height: 72px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 72px; }
    .verdict.yes > svg { color: var(--u-state-proven); }
    .verdict.no > svg { color: var(--u-state-unavailable); }
    .facts { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; list-style: none; margin: 0; padding: 0; width: 100%; }
    .facts li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: grid; padding: 12px 8px; }
    .facts span { color: var(--u-text-secondary); }
    .queue { display: flex; gap: 8px; justify-content: center; }
    .queue i, .queue b { border: 2px solid var(--u-border-strong); border-radius: 9px; height: 40px; width: 40px; }
    .queue b { background: var(--u-brand); border-color: var(--u-brand); }
    .fixes { display: grid; gap: 12px; list-style: none; margin: 0; padding: 0; }
    .fixes li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: grid; gap: 4px; padding: 14px; }
    summary { cursor: pointer; font-weight: 600; min-height: 44px; padding: 10px 0; }
    .more { display: block; padding: 6px 16px; }
    dl { display: grid; gap: 4px 16px; grid-template-columns: auto minmax(0, 1fr); margin: 8px 0 16px; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0; overflow-wrap: anywhere; text-align: right; }
    .each { border-bottom: 1px solid var(--u-border); padding-bottom: 12px; }
  `],
})
export class PolicyLabComponent implements OnInit, OnDestroy {
  rawTransactionsInput = ''; loading = false; errorMessage: string | null = null; evaluationResult: any = null; nodeProfile: any = null;
  /** Our node may not run this test at all. Another try would not change that. */
  off = false;
  readonly say = { yes: $localize`:@@mempool.will-it.yes:Our node would take it`, no: $localize`:@@mempool.will-it.no:Our node would refuse it`, unsure: $localize`:@@mempool.will-it.unsure:We could not tell`, unknown: $localize`:@@mempool.common.unknown:Unknown`, y: $localize`:@@mempool.will-it.y:Yes`, n: $localize`:@@mempool.will-it.n:No` };
  get report(): any { return this.evaluationResult?.package_report ?? {}; }
  get allowed(): boolean | null { return typeof this.report.overall_allowed === 'boolean' ? this.report.overall_allowed : null; }
  get blocksAhead(): number | null { const n = this.evaluationResult?.forecast?.queue_capacity_blocks; return this.allowed !== false && typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null; }
  /** One square for each block in front, at most five. */
  get ahead(): number[] { return Array.from({ length: Math.min(5, Math.ceil(this.blocksAhead ?? 0)) }, (_, i) => i); }
  yes(value: unknown): string { return value === true ? this.say.y : value === false ? this.say.n : this.say.unknown; }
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
  invalidate(): void { this.attempt++; this.request?.unsubscribe(); this.evaluationResult=null;this.errorMessage=null;this.off=false;this.loading=false;this.cdr.markForCheck(); }
  ngOnDestroy(): void { this.destroyed=true;this.attempt++;this.request?.unsubscribe();this.profileRequest?.unsubscribe();this.networkRequest?.unsubscribe(); }
  get isSample(): boolean { return (this.rawTransactionsInput || '').trim() === SAMPLE_TRANSACTIONS; }
  loadSample(): void { this.invalidate(); this.rawTransactionsInput=SAMPLE_TRANSACTIONS;this.cdr.markForCheck(); }
  async evaluate(): Promise<void> {
    this.invalidate(); const source=this.rawTransactionsInput,network=this.network,attempt=this.attempt;
    const rawTxs=source.split(/[\n,]+/).map(value=>value.trim().toLowerCase()).filter(Boolean);
    if(!rawTxs.length||rawTxs.length>25||rawTxs.some(raw=>raw.length%2!==0||!/^[0-9a-f]+$/.test(raw))||rawTxs.reduce((n,raw)=>n+raw.length,0)>8000000){this.errorMessage=$localize`:@@mempool.will-it.count:Paste 1 to 25 transactions in hex.`;return;}
    this.loading=true;this.cdr.markForCheck();
    try {
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rawTxs.join(':')));
      const expected=Array.from(new Uint8Array(digest)).map(byte=>byte.toString(16).padStart(2,'0')).join('');
      if(this.destroyed||attempt!==this.attempt||source!==this.rawTransactionsInput||network!==this.network)return;
      this.request=this.api.evaluatePackage$(rawTxs).subscribe({next:res=>{
        if(this.destroyed||attempt!==this.attempt||source!==this.rawTransactionsInput||network!==this.network)return;
        const report=res?.package_report;
        if(!report||report.input_hash!==expected||report.network!==network||!Array.isArray(report.members)||report.members.length!==rawTxs.length){this.errorMessage=$localize`:@@mempool.will-it.mismatch:The response does not match. Try again.`;this.evaluationResult=null;}
        else this.evaluationResult=res;
        this.loading=false;this.cdr.markForCheck();
      },error:error=>{if(this.destroyed||attempt!==this.attempt)return;this.evaluationResult=null;this.off=sourceOff(error);this.errorMessage=failureText(error,$localize`:@@mempool.will-it.bad:This is not a valid transaction. Copy it again.`);this.loading=false;this.cdr.markForCheck();}});
    } catch { if(attempt===this.attempt){this.loading=false;this.errorMessage=$localize`:@@mempool.will-it.failed:Could not check these transactions.`;this.cdr.markForCheck();} }
  }
}
