import { Subscription } from 'rxjs';
import { SILENT_PAYMENT_SAMPLE_ADDRESS } from './silent-payments-samples';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SilentPaymentsApiService } from './silent-payments.service';

@Component({
  selector: 'app-silent-payments-address',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl silent">
      <div class="top"><h1>Can I pay this address?</h1><a [routerLink]="api.path('/payments/silent')">About silent payments</a></div>

      <form class="card" (ngSubmit)="validate()">
        <label for="addressInput">Silent address or payment link</label>
        <textarea id="addressInput" name="rawInput" rows="4" maxlength="4096" spellcheck="false" autocomplete="off" placeholder="sp1..." [ngModel]="rawInput" (ngModelChange)="typed($event)"></textarea>
        <span *ngIf="isSample" class="u-sample-badge">Sample data</span>
        <div class="go">
          <button type="submit" class="btn btn-primary" [disabled]="validating || !rawInput.trim()">{{ validating ? 'Checking…' : 'Check' }}</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="!rawInput" (click)="loadDemoAddress()">Try an example</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="rawInput" (click)="typed('')">Clear</button>
        </div>
      </form>

      <section class="card" *ngIf="answer as say" role="status">
        <div class="verdict" [class.no]="say.kind === 'bad'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="say.kind === 'bad' ? 'm8.500 8.500 7 7M15.500 8.500l-7 7' : 'M12 7v6M12 16.500v.500'" /></svg>
          <div><h2>{{ say.title }}</h2><p>{{ say.text }}</p></div>
        </div>
        <div class="go" *ngIf="ordinary"><a class="btn btn-outline-secondary" [routerLink]="api.path('/address/' + ordinary)">Open this address</a></div>
        <div class="go" *ngIf="say.kind === 'down'"><button type="button" class="btn btn-outline-secondary" (click)="validate()">Retry</button></div>
      </section>

      <section class="card" *ngIf="result as good" role="status">
        <div class="verdict yes">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg>
          <div><h2>No typos</h2><p>{{ good.network === 'mainnet' ? 'Make sure it came from the right person.' : 'A test address. Test coins only.' }}<ng-container *ngIf="amount"> Asks for {{ amount }} BTC.</ng-container></p></div>
        </div>
        <figure>
          <svg viewBox="0 0 312 130" role="img" aria-label="One address turns into a new one for each payment">
            <path class="way" d="M78 65C130 65 130 23 176 23M78 65h98M78 65c52 0 52 42 98 42" />
            <rect class="tag" x="6" y="43" width="72" height="44" rx="10" /><path class="lock" d="M34 63v-5a8 8 0 0 1 16 0v5M31 63h22v14H31z" />
            <image *ngFor="let y of [7, 49, 91]" href="/resources/universe/chains/bitcoin.svg" x="180" [attr.y]="y" width="32" height="32" />
            <text *ngFor="let row of rows" x="220" [attr.y]="row.y">{{ row.text }}</text>
          </svg>
          <figcaption>Each payment gets its own new address. Only the owner can link them.</figcaption>
        </figure>
        <details><summary>Details</summary><dl><dt>Network</dt><dd>{{ good.network }}</dd><dt>Scan key, finds payments</dt><dd>{{ good.scan_pubkey }}</dd><dt>Spend key, spends them</dt><dd>{{ good.spend_pubkey }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [`
    .silent { max-width: 760px; padding-bottom: 4rem; padding-top: 2rem; }
    .top { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1.5rem; justify-content: space-between; margin-bottom: 1rem; }
    .top a { align-items: center; color: inherit; display: inline-flex; min-height: 44px; text-decoration: underline; }
    h1 { font-weight: 700; margin: 0; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    label { display: block; font-weight: 600; margin: 0 0 4px; }
    textarea { background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; padding: 8px 12px; width: 100%; }
    ::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; min-height: 48px; }
    .btn:focus-visible, a:focus-visible, textarea:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { fill: none; flex: none; height: 56px; stroke: var(--u-text-secondary); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 56px; }
    .verdict.yes svg { stroke: var(--u-state-proven); }
    .verdict.no svg { stroke: var(--u-state-unavailable); }
    figure { margin: 1.25rem 0 0; }
    figure svg { display: block; margin: 0 auto; max-width: 460px; width: 100%; }
    .way { fill: none; stroke: var(--u-text-secondary); stroke-dasharray: 3 5; stroke-width: 2; }
    .tag { fill: var(--u-brand-subtle); stroke: var(--u-brand); stroke-width: 2; }
    .lock { fill: none; stroke: var(--u-brand); stroke-linejoin: round; stroke-width: 2.5; }
    text { fill: var(--u-text-primary); font-size: 13px; font-weight: 600; }
    figcaption { margin-top: 0.75rem; text-align: center; }
    summary { align-items: center; cursor: pointer; display: inline-flex; margin-top: 0.75rem; min-height: 44px; text-decoration: underline; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 0.5rem; overflow-wrap: anywhere; }
  `],
})
export class SilentPaymentsAddressComponent implements OnDestroy {
  private request?: Subscription;
  private networkSub: Subscription;
  ngOnDestroy(): void { this.request?.unsubscribe(); this.networkSub.unsubscribe(); }
  resetResult(): void { this.request?.unsubscribe(); this.result = null; this.answer = null; this.ordinary = ''; this.amount = ''; this.validating = false; }

  rawInput = '';
  validating = false;
  answer: { kind: 'bad' | 'other' | 'down'; title: string; text: string } | null = null;
  ordinary = '';
  amount = '';
  readonly rows = [{ y: 28, text: 'Payment 1' }, { y: 70, text: 'Payment 2' }, { y: 112, text: 'Payment 3' }];
  result: { valid: boolean; network?: string; scan_pubkey?: string; spend_pubkey?: string } | null = null;

  constructor(
    public api: SilentPaymentsApiService,
    private cd: ChangeDetectorRef
  ) { this.networkSub = this.api.networkChanges$.subscribe(() => { this.resetResult(); this.cd.markForCheck(); }); }

  get isSample(): boolean { return (this.rawInput || '').trim() === SILENT_PAYMENT_SAMPLE_ADDRESS; }

  loadDemoAddress(): void {
    this.rawInput = SILENT_PAYMENT_SAMPLE_ADDRESS;
    this.validate();
  }

  /** A whole address or link needs no button press. */
  typed(text: string): void {
    if (text === this.rawInput) { return; }
    this.resetResult();
    this.rawInput = text;
    if (/(?:^|[^a-z0-9])t?sp1q[a-z0-9]{112}(?![a-z0-9])/i.test(text.trim())) { this.validate(); }
  }

  validate(): void {
    const text = this.rawInput.trim();
    this.resetResult();
    if (!text) { return; }
    const plain = text.replace(/^bitcoin:/i, '').split('?')[0];
    if (!/[?&]t?sp=/i.test(text) && /^(?:(?:bc1|tb1|bcrt1)[a-z0-9]{20,}|[123mn][1-9A-HJ-NP-Za-km-z]{25,34})$/i.test(plain)) {
      this.ordinary = plain;
      this.answer = { kind: 'other', title: 'This is an ordinary address', text: 'It is not a silent one. Everyone can see what it receives.' };
      return;
    }
    const amount = text.match(/[?&]amount=(\d{1,8}(?:\.\d{1,8})?)(?:&|$)/i)?.[1] ?? '';
    this.validating = true;
    this.request = this.api.validateAddress$(text).subscribe({
      next: res => {
        if (res.valid) { this.result = res; this.amount = Number(amount) > 0 ? amount : ''; } else { this.refuse(text); }
        this.validating = false;
        this.cd.markForCheck();
      },
      error: err => {
        // The server refuses a wrong address with 400. That is an answer, not an outage.
        if (err?.status === 400) { this.refuse(text); } else { this.answer = { kind: 'down', title: 'Could not check it', text: 'Try again before you pay.' }; }
        this.validating = false;
        this.cd.markForCheck();
      },
    });
  }

  private refuse(text: string): void {
    const kind = text.match(/(?:^|[^a-z0-9])(t?sp)1q/i)?.[1].toLowerCase(), test = this.api.network !== 'mainnet';
    this.answer = kind && (kind === 'tsp') !== test
      ? { kind: 'bad', title: 'Do not pay it here', text: test ? 'This looks like a real Bitcoin address. You are on a test network.' : 'This looks like a test address. Real coins would not arrive.' }
      : { kind: 'bad', title: 'Do not pay it', text: /^bitcoin:/i.test(text) ? 'This payment link is broken. Ask for a new one.' : kind ? 'A letter is wrong or missing. Copy it again.' : 'This is not a silent address. They start with sp1.' };
  }
}
