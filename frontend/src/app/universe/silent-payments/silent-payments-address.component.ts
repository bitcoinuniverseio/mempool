import { Subscription } from 'rxjs';
import { SILENT_PAYMENT_SAMPLE_ADDRESS } from './silent-payments-samples';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { SilentPictureComponent } from './silent-picture.component';
import { SilentPaymentsApiService } from './silent-payments.service';

@Component({
  selector: 'app-silent-payments-address',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, SilentPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl silent">
      <div class="top"><h1 i18n="@@mempool.silent.can-i">Can I pay this address?</h1><a [routerLink]="api.path('/payments/silent')" i18n="@@mempool.silent.about">About silent payments</a></div>

      <form class="card" (ngSubmit)="validate()">
        <label for="addressInput" i18n="@@mempool.silent.address-label">Silent address or payment link</label>
        <textarea id="addressInput" name="rawInput" rows="4" maxlength="4096" spellcheck="false" autocomplete="off" placeholder="sp1..." [ngModel]="rawInput" (ngModelChange)="typed($event)"></textarea>
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.silent.sample">Sample data</span>
        <div class="go">
          <button type="submit" class="btn btn-primary" [disabled]="validating || !rawInput.trim()">{{ validating ? words.busy : words.check }}</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="!rawInput" (click)="loadDemoAddress()" i18n="@@mempool.silent.try">Try an example</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="rawInput" (click)="typed('')" i18n="@@mempool.common.clear">Clear</button>
        </div>
      </form>

      <section class="card" *ngIf="answer as say" role="status">
        <div class="verdict" [class.no]="say.kind === 'bad'">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="say.kind === 'bad' ? 'm8.500 8.500 7 7M15.500 8.500l-7 7' : 'M12 7v6M12 16.500v.500'" /></svg>
          <div><h2>{{ say.title }}</h2><p>{{ say.text }}</p></div>
        </div>
        <div class="go" *ngIf="ordinary"><a class="btn btn-outline-secondary" [routerLink]="api.path('/address/' + ordinary)" i18n="@@mempool.silent.open-address">Open this address</a></div>
        <div class="go" *ngIf="say.kind === 'down'"><button type="button" class="btn btn-outline-secondary" (click)="validate()" i18n="@@mempool.common.retry">Retry</button></div>
      </section>

      <section class="card" *ngIf="result as good" role="status">
        <div class="verdict yes">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg>
          <div><h2 i18n="@@mempool.silent.no-typos">No typos</h2><p>{{ good.network === 'mainnet' ? words.person : words.test }}<ng-container *ngIf="amount" i18n="@@mempool.silent.asks"> Asks for {{ amount }} BTC.</ng-container></p></div>
        </div>
        <app-silent-picture />
        <details><summary i18n="@@mempool.common.details">Details</summary><dl><dt i18n="@@mempool.silent.network">Network</dt><dd>{{ good.network }}</dd><dt i18n="@@mempool.silent.scan-does">Scan key, finds payments</dt><dd>{{ good.scan_pubkey }}</dd><dt i18n="@@mempool.silent.spend-does">Spend key, spends them</dt><dd>{{ good.spend_pubkey }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [`
    .silent { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    .top { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1.5rem; justify-content: space-between; margin-bottom: 1rem; }
    .top a { align-items: center; color: inherit; display: inline-flex; min-height: 44px; text-decoration: underline; }
    h1 { font-weight: 700; margin: 0; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    label { display: block; font-weight: 600; margin: 0 0 4px; }
    textarea { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; padding: 8px 12px; width: 100%; }
    ::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; min-height: 48px; }
    .btn:focus-visible, a:focus-visible, textarea:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { fill: none; flex: none; height: 56px; stroke: var(--u-text-secondary); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 56px; }
    .verdict.yes svg { stroke: var(--u-state-proven); }
    .verdict.no svg { stroke: var(--u-state-unavailable); }
    summary { align-items: center; cursor: pointer; display: inline-flex; margin-top: 0.75rem; min-height: 44px; text-decoration: underline; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 0.5rem; overflow-wrap: anywhere; }
  `],
})
export class SilentPaymentsAddressComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    person: $localize`:@@mempool.silent.person:Make sure it came from the right person.`,
    test: $localize`:@@mempool.silent.test-only:A test address. Test coins only.`,
    busy: $localize`:@@mempool.real.busy:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  private request?: Subscription;
  private networkSub: Subscription;
  ngOnDestroy(): void { this.request?.unsubscribe(); this.networkSub.unsubscribe(); }
  resetResult(): void { this.request?.unsubscribe(); this.result = null; this.answer = null; this.ordinary = ''; this.amount = ''; this.validating = false; }

  rawInput = '';
  validating = false;
  answer: { kind: 'bad' | 'other' | 'down'; title: string; text: string } | null = null;
  ordinary = '';
  amount = '';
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
      this.answer = { kind: 'other', title: $localize`:@@mempool.silent.a-plain:This is an ordinary address`, text: $localize`:@@mempool.silent.a-plain2:It is not a silent one. Everyone can see what it receives.` };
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
        if (err?.status === 400) { this.refuse(text); } else { this.answer = { kind: 'down', title: $localize`:@@mempool.silent.a-down:Could not check it`, text: $localize`:@@mempool.silent.a-down2:Try again before you pay.` }; }
        this.validating = false;
        this.cd.markForCheck();
      },
    });
  }

  private refuse(text: string): void {
    const kind = text.match(/(?:^|[^a-z0-9])(t?sp)1q/i)?.[1].toLowerCase(), test = this.api.network !== 'mainnet';
    this.answer = kind && (kind === 'tsp') !== test
      ? { kind: 'bad', title: $localize`:@@mempool.silent.a-not-here:Do not pay it here`, text: test ? $localize`:@@mempool.silent.a-real:This looks like a real Bitcoin address. You are on a test network.` : $localize`:@@mempool.silent.a-testish:This looks like a test address. Real coins would not arrive.` }
      : { kind: 'bad', title: $localize`:@@mempool.silent.a-dont:Do not pay it`, text: /^bitcoin:/i.test(text) ? $localize`:@@mempool.silent.a-link:This payment link is broken. Ask for a new one.` : kind ? $localize`:@@mempool.silent.a-letter:A letter is wrong or missing. Copy it again.` : $localize`:@@mempool.silent.a-sp1:This is not a silent address. They start with sp1.` };
  }
}
