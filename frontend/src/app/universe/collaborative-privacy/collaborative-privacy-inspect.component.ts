import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { formatSats } from '@app/universe/workbench/psbt-summary';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { CoinjoinLook, lookForCoinjoin, readTxid } from './coinjoin-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** A real five person mix in block 574682. */
export const EXAMPLE = '323df21f0b0756f98336437aa3d2fb87e02b59f1946b714a7b09df04d429dec2';

@Component({
  selector: 'app-collaborative-privacy-inspect',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  template: `
    <div class="container-xl mixed">
      <h1 i18n="@@mempool.mix-check.was-this-payment-mixed">Was this payment mixed?</h1>

      <form (ngSubmit)="inspect()">
        <label for="cj-txid" i18n="@@mempool.mix-check.payment-id-or-link">Payment ID or link</label>
        <input id="cj-txid" name="txid" autocomplete="off" spellcheck="false" [(ngModel)]="txid" (ngModelChange)="clear()" />
        <button type="submit" class="main" [disabled]="looking || !txid.trim()">{{ looking ? say.checking : say.check }}</button>
        <button type="button" *ngIf="!txid" (click)="example()" i18n="@@mempool.mix-check.try-a-real-one">Try a real one</button>
      </form>
      <p class="problem" role="alert" *ngIf="lookError">{{ lookError }}</p>

      <section *ngIf="look as seen" aria-live="polite">
        <div class="verdict" [class.yes]="seen.mixed === 'likely'">
          <svg viewBox="0 0 48 48" aria-hidden="true"><g *ngIf="seen.mixed !== 'no'"><circle cx="17" cy="18" r="10" /><circle cx="31" cy="18" r="10" /><circle cx="24" cy="30" r="10" /></g><g *ngIf="seen.mixed === 'no'"><circle cx="14" cy="24" r="10" /><path d="M27 24h15M36 18l6 6-6 6" /></g></svg>
          <div>
            <h2>{{ seen.mixed === 'likely' ? say.itLooksMixed : seen.mixed === 'maybe' ? say.itMayBeMixed : say.itDoesNotLookMixed }}</h2>
            <p>{{ seen.mixed === 'no' ? say.itsCoinsAreEasierToFollow : say.coinsOfTheSameSizeHideEachOth }}</p>
          </div>
        </div>
        <ul class="groups" *ngIf="seen.mixed !== 'no'">
          <li *ngFor="let group of seen.groups.slice(0, 5)">
            <span class="coins" aria-hidden="true"><img *ngFor="let coin of dots(group.count)" src="/resources/universe/chains/bitcoin.svg" alt="" width="28" height="28" /></span>
            <strong>{{ group.count }} × {{ btc(group.value) }} BTC</strong>
          </li>
          <li *ngIf="seen.groups.length > 5" i18n="@@mempool.mix-check.and-n-more-sizes">And {{ seen.groups.length - 5 }} more sizes</li>
          <li *ngIf="seen.alone" class="alone">{{ standsOut(seen.alone) }}</li>
        </ul>
        <p class="soft" i18n="@@mempool.mix-check.a-guess-from-the-sizes-not-proof">A guess from the sizes, not proof.</p>
        <a [routerLink]="['/tx' | relativeUrl, seenTxid]" i18n="@@mempool.written.open-the-payment">Open the payment</a>
      </section>

      <details>
        <summary i18n="@@mempool.mix-check.check-a-proof-file">Check a proof file</summary>
        <label for="cj-package" i18n="@@mempool.mix-check.public-data-only-never-paste-keys">Public data only. Never paste keys.</label>
        <textarea id="cj-package" name="package" spellcheck="false" [(ngModel)]="packageText" (ngModelChange)="clear()" rows="5"></textarea>
        <button type="button" (click)="verifyPackage()" [disabled]="inspecting || !packageText.trim()">{{ inspecting ? say.checking : say.checkFile }}</button>
        <p class="problem" role="alert" *ngIf="loadError">{{ loadError }}</p>
      </details>
      <p class="back"><a [routerLink]="'/privacy/collaborative' | relativeUrl" i18n="@@mempool.mix-check.how-mixing-works">How mixing works</a></p>
    </div>
  `,
  styles: [`
    .mixed { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0 0 1.5rem; text-align: center; }
    form, section, details { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); padding: 1.25rem; }
    form { display: grid; gap: .75rem; }
    label { font-size: 1.125rem; font-weight: 600; margin: 0; }
    input, textarea { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font-family: monospace; min-height: 52px; min-width: 0; padding: .5rem .75rem; width: 100%; }
    button { background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); font-weight: 600; min-height: 52px; padding: .5rem 1.25rem; }
    .main { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
    button:disabled { background: var(--u-surface-inset); border-color: var(--u-border-strong); color: var(--u-text-secondary); }
    .problem { font-size: 1.125rem; font-weight: 600; margin: 1rem 0 0; text-align: center; }
    section { margin-top: 1.5rem; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { flex: none; height: 72px; width: 72px; }
    circle { fill: var(--u-brand-subtle); fill-opacity: .7; stroke: var(--u-brand); stroke-width: 2; }
    path { fill: none; stroke: var(--u-text-secondary); stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    h2 { font-size: 1.5rem; font-weight: 700; margin: 0; }
    .verdict p { font-size: 1.125rem; margin: .25rem 0 0; }
    ul { list-style: none; margin: 1.25rem 0 0; padding: 0; }
    .groups li { border-top: 1px solid var(--u-border-strong); padding: .75rem 0; }
    .coins { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: .375rem; }
    .groups strong { font-size: 1.25rem; }
    .alone, .soft { color: var(--u-text-secondary); }
    .soft { margin: .75rem 0 0; }
    a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
    details { margin-top: 1.5rem; padding: .25rem 1.25rem; }
    details[open] { padding-bottom: 1.25rem; }
    summary { cursor: pointer; font-weight: 600; min-height: 44px; padding: .625rem 0; }
    textarea { display: block; margin: .5rem 0 .75rem; }
    .back { margin: 1rem 0 0; text-align: center; }
    :is(a, button, input, textarea, summary):focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  `],
})
export class CollaborativePrivacyInspectComponent implements OnInit, OnDestroy {
  standsOut(count: number): string { return count === 1 ? $localize`:@@mempool.mix-check.alone-one:1 coin stands out by size` : $localize`:@@mempool.mix-check.alone:${count}:n: coins stand out by size`; }
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    itLooksMixed: $localize`:@@mempool.mix-check.it-looks-mixed:It looks mixed`,
    itMayBeMixed: $localize`:@@mempool.mix-check.it-may-be-mixed:It may be mixed`,
    itDoesNotLookMixed: $localize`:@@mempool.mix-check.it-does-not-look-mixed:It does not look mixed`,
    itsCoinsAreEasierToFollow: $localize`:@@mempool.mix-check.its-coins-are-easier-to-follow:Its coins are easier to follow.`,
    coinsOfTheSameSizeHideEachOth: $localize`:@@mempool.mix-check.coins-of-the-same-size-hide-each-oth:Coins of the same size hide each other.`,
    checkFile: $localize`:@@mempool.mix-check.check-file:Check file`,
  };
  txid = '';
  packageText = '';
  inspecting = false;
  looking = false;
  look: CoinjoinLook | null = null;
  seenTxid = '';
  lookError: string | null = null;
  /** The file check has no positive answer yet, so nothing is ever shown as verified. */
  readonly analysisResult = null;
  loadError: string | null = null;
  private request?: Subscription;
  private networkSub?: Subscription;

  constructor(private api: CollaborativePrivacyApiService, private electrs: ElectrsApiService, private cd: ChangeDetectorRef) {}

  ngOnInit(): void { this.networkSub = this.api.networkChanged$.subscribe(() => this.clear()); }
  ngOnDestroy(): void { this.networkSub?.unsubscribe(); this.clear(); this.packageText = ''; }

  clear(): void {
    this.request?.unsubscribe();
    this.inspecting = this.looking = false;
    this.look = this.loadError = this.lookError = null;
  }

  example(): void { this.txid = EXAMPLE; this.inspect(); }
  dots(count: number): number[] { return Array.from({ length: Math.min(count, 20) }, (_, i) => i); }
  btc(sats: number): string { return formatSats(BigInt(sats)).replace(/\.?0+$/, ''); }

  inspect(): void {
    this.clear();
    const txid = readTxid(this.txid);
    if (!txid) { this.lookError = $localize`:@@mempool.mix-check.that-is-not-a-payment-id:That is not a payment ID.`; return; }
    this.looking = true;
    this.request = this.electrs.getTransaction$(txid).subscribe({
      next: payment => { this.looking = false; this.seenTxid = txid; this.look = lookForCoinjoin(payment); this.cd.markForCheck(); },
      error: err => {
        this.looking = false;
        this.lookError = err?.status === 404 ? $localize`:@@mempool.mix-check.we-cannot-find-this-payment:We cannot find this payment.` : $localize`:@@mempool.mix-check.not-available-right-now-try-again:Not available right now. Try again.`;
        this.cd.markForCheck();
      },
    });
  }

  verifyPackage(): void {
    this.clear();
    let payload: any;
    try {
      if (this.packageText.length > 262144) { throw new Error(); }
      payload = JSON.parse(this.packageText);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload) || typeof payload.protocol !== 'string' || !payload.protocol.trim() || payload.protocol.length > 128) { throw new Error(); }
    } catch { this.loadError = $localize`:@@mempool.mix-check.this-is-not-a-proof-file:This is not a proof file.`; return; }
    this.inspecting = true;
    this.request = this.api.verifyPublicPackage$(payload).subscribe({
      next: () => { this.inspecting = false; this.loadError = $localize`:@@mempool.mix-check.this-file-could-not-be-verified:This file could not be verified.`; },
      error: err => {
        this.inspecting = false;
        this.loadError = err?.status === 503 ? $localize`:@@mempool.mix-check.file-checks-are-unavailable-right-no:File checks are unavailable right now.` : err?.status === 400 ? $localize`:@@mempool.mix-check.this-file-could-not-be-read:This file could not be read.` : $localize`:@@mempool.common.off:Not available right now.`;
      },
    });
  }
}
