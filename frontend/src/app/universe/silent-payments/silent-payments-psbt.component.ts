import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { looksLikePsbt } from '@app/universe/payjoin/psbt-text';
import { failureText } from '@app/universe/page-state/failure-text';
import { SILENT_PAYMENT_SAMPLE_PSBT } from './silent-payments-samples';
import { SilentPaymentPsbtResult, SilentPaymentsApiService } from './silent-payments.service';

const BAD = $localize`:@@mempool.silent.p-bad:This is not a valid PSBT.`;

@Component({
  selector: 'app-silent-payments-psbt',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl silent">
      <div class="top"><h1 i18n="@@mempool.silent.before-sign">Check before you sign</h1><a [routerLink]="api.path('/payments/silent')" i18n="@@mempool.silent.about">About silent payments</a></div>

      <form class="card" (ngSubmit)="inspect()">
        <div class="head"><label for="psbtInput" i18n="@@mempool.silent.p-label">PSBT from your wallet</label>
          <label class="pick"><span i18n="@@mempool.ark.pick">Choose file</span><input class="visually-hidden" type="file" accept=".psbt,.txt" (change)="take($event)"></label></div>
        <textarea id="psbtInput" name="rawPsbt" rows="4" maxlength="2796300" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="cHNidP..." aria-describedby="psbt-note" [(ngModel)]="rawPsbt" (ngModelChange)="resetResult()"></textarea>
        <p id="psbt-note" class="note" i18n="@@mempool.silent.p-note">Our server reads it. Use one you have not signed yet.</p>
        <div class="go">
          <button type="submit" class="btn btn-primary" [disabled]="inspecting || !rawPsbt.trim()">{{ inspecting ? words.busy : words.check }}</button>
          <button type="button" class="btn btn-outline-secondary" (click)="loadDemoPsbt()" i18n="@@mempool.silent.try">Try an example</button>
        </div>
      </form>

      <p *ngIf="errorMessage" class="card problem" role="alert">{{ errorMessage }}</p>

      <section *ngIf="result" class="card" aria-live="polite">
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.silent.sample">Sample data</span>
        <h2>{{ headline }}</h2>
        <svg *ngIf="result.bip375_present || result.bip376_present" class="flow" viewBox="0 0 320 96" aria-hidden="true">
          <path class="way" d="M88 40h48M184 40h48" />
          <g [class.on]="result.bip376_present"><rect x="16" y="8" width="72" height="64" rx="10" /><path *ngIf="result.bip376_present" d="M43 38v-6a9 9 0 0 1 18 0v6M39 38h26v18H39z" /></g>
          <image href="/resources/universe/chains/bitcoin.svg" x="140" y="20" width="40" height="40" />
          <g [class.on]="result.bip375_present"><rect x="232" y="8" width="72" height="64" rx="10" /><path *ngIf="result.bip375_present" d="M259 38v-6a9 9 0 0 1 18 0v6M255 38h26v18h-26z" /></g>
          <text x="52" y="91" i18n="@@mempool.silent.from">From</text><text x="268" y="91" i18n="@@mempool.silent.to">To</text>
        </svg>
        <p i18n="@@mempool.silent.p-not-checked">Amounts and signatures are not checked here.</p>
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
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; min-height: 48px; }
    .problem { border: 2px solid var(--u-state-unavailable); font-weight: 600; }
    .head { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1rem; justify-content: space-between; }
    label { font-size: 1rem; font-weight: 600; margin: 0; }
    .pick { align-items: center; cursor: pointer; display: inline-flex; min-height: 44px; position: relative; text-decoration: underline; }
    textarea { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; padding: 8px 12px; width: 100%; }
    ::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .note { color: var(--u-text-secondary); margin-top: .5rem; }
    .flow { display: block; margin: 1rem auto; max-width: 420px; width: 100%; }
    .flow rect { fill: var(--u-surface-inset); stroke: var(--u-border-strong); stroke-width: 2; }
    .flow path { fill: none; stroke: var(--u-brand); stroke-linejoin: round; stroke-width: 2.5; }
    .flow .way { stroke: var(--u-text-secondary); stroke-dasharray: 3 5; stroke-width: 2; }
    .flow .on rect { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    .flow text { fill: var(--u-text-primary); font-size: 15px; font-weight: 600; text-anchor: middle; }
    .btn:focus-visible, a:focus-visible, textarea:focus-visible, .pick:focus-within { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  `],
})
export class SilentPaymentsPsbtComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    busy: $localize`:@@mempool.real.busy:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  rawPsbt = '';
  inspecting = false;
  errorMessage: string | null = null;
  result: SilentPaymentPsbtResult | null = null;
  private request?: Subscription;
  private networkSub: Subscription;

  constructor(public api: SilentPaymentsApiService, private cd: ChangeDetectorRef) {
    this.networkSub = this.api.networkChanges$.subscribe(() => { this.resetResult(); this.cd.markForCheck(); });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.networkSub.unsubscribe(); }

  get isSample(): boolean { return this.rawPsbt.trim() === SILENT_PAYMENT_SAMPLE_PSBT; }
  get headline(): string {
    const pays = this.result?.bip375_present, spends = this.result?.bip376_present;
    if (pays && spends) { return $localize`:@@mempool.silent.p-both:Spends a silent payment and pays a silent address`; }
    return pays ? $localize`:@@mempool.silent.p-pays:Pays a silent address` : spends ? $localize`:@@mempool.silent.p-spends:Spends a silent payment` : $localize`:@@mempool.silent.p-none:No silent payment in here`;
  }

  resetResult(): void { this.request?.unsubscribe(); this.result = null; this.errorMessage = null; this.inspecting = false; }
  loadDemoPsbt(): void { this.rawPsbt = SILENT_PAYMENT_SAMPLE_PSBT; this.inspect(); }

  async take(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file) { return; }
    this.resetResult();
    if (file.size > 2_800_000) { this.errorMessage = $localize`:@@mempool.silent.p-big:This file is too big.`; this.cd.markForCheck(); return; }
    let text = '';
    for (const byte of new Uint8Array(await file.arrayBuffer())) { text += String.fromCharCode(byte); }
    this.rawPsbt = text.startsWith('psbt\xff') ? btoa(text) : text.trim();
    this.inspect(); this.cd.markForCheck();
  }

  inspect(): void {
    this.resetResult();
    const text = this.rawPsbt.trim();
    if (!text) { return; }
    // A seed or key pasted by mistake never leaves the page.
    if (!looksLikePsbt(text)) { this.errorMessage = BAD; return; }
    const psbt = /^(?:[0-9a-f]{2})+$/i.test(text) ? btoa(text.match(/../g).map(byte => String.fromCharCode(parseInt(byte, 16))).join('')) : text;
    this.inspecting = true;
    this.request = this.api.validatePsbt$(psbt).subscribe({
      next: result => { if (result.valid) { this.result = result; } else { this.errorMessage = BAD; } this.inspecting = false; this.cd.markForCheck(); },
      error: error => { this.errorMessage = failureText(error, BAD); this.inspecting = false; this.cd.markForCheck(); },
    });
  }
}
