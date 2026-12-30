import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { MultipartyApiService, Musig2VerificationResult } from './multiparty.service';
import { SHARED_WALLET_STYLES, SharedWalletHeadComponent } from './shared-wallet-look';

/** A complete signing from the official BIP327 test cases. */
const SAMPLE = {
  keys: [
    '03935f972da013f80ae011890fa89b67a27b7be6ccb24d3274d18b2d4067f261a9',
    '02d2dc6f5df7c56acf38c7fa0ae7a759ae30e19b37359dfde015872324c7ef6e05',
  ].join('\n'),
  message: '599c67ea410d005b9da90817cf03ed3b1c868e4da4edf00a5880b0082c237869',
  nonces: [
    '036e5ee6e28824029fea3e8a9ddd2c8483f5af98f7177c3af3cb6f47caf8d94ae902dba67e4a1f3680826172da15afb1a8ca85c7c5cc88900905c8dc8c328511b53e',
    '03e4f798da48a76eec1c9cc5ab7a880ffba201a5f064e627ec9cb0031d1d58fc5103e06180315c5a522b7ec7c08b69dcd721c313c940819296d0a7ab8e8795ac1f00',
  ].join('\n'),
  partials: [
    'b15d2cd3c3d22b04dae438ce653f6b4ecf042f42cfded7c41b64aaf9b4af53fb',
    '6193d6ac61b354e9105bbdc8937a3454a6d705b6d57322a5a472a02ce99fcb64',
  ].join('\n'),
  final: '041da22223ce65c92c9a0d6c2cac828aaf1eee56304fec371ddf91ebb2b9ef0912f1038025857fedeb3ff696f8b99fa4bb2c5812f6095a2e0004ec99ce18de1e',
};

@Component({
  selector: 'app-multiparty-musig2',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedWalletHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-shared-wallet-head heading="Check a shared signature" i18n-heading="@@mempool.ms-sign.check-a-shared-signature"></app-shared-wallet-head>
      <section class="panel" aria-live="polite">
        <svg class="picture" viewBox="0 0 340 150" role="img" [attr.aria-label]="oneSignature(signers)">
          <g *ngFor="let y of heights; let i = index" [class.ok]="report?.partial_signature_validity?.[i] === true"><path class="wire" [attr.d]="'M76 ' + y + 'C150 ' + y + ' 150 75 206 75'" /><circle cx="40" [attr.cy]="y" r="13" /><path [attr.d]="'M53 ' + y + 'h23m-8 0v8'" /></g>
          <g [class.ok]="report?.verified"><circle class="seal" cx="250" cy="75" r="42" /><path [attr.d]="report?.verified ? 'M230 76l14 14 27-30' : 'M228 86q10-34 16-10t10 0 6 2 12-2'" /></g>
        </svg>
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.swap.sample">Sample data</span>
        <h2 *ngIf="verifying" i18n="@@mempool.common.checking">Checking…</h2>
        <div *ngIf="failure" role="alert"><h2 class="bad">{{ failure }}</h2></div>
        <ng-container *ngIf="report">
          <div role="status"><h2 [class.good]="report.verified">{{ report.verified ? say.theSignatureIsGood : say.keysMatchSignaturesStillMissing }}</h2></div>
          <details class="found"><summary i18n="@@mempool.common.details">Details</summary><dl>
            <dt i18n="@@mempool.ms-sign.shared-key">Shared key</dt><dd>{{ report.aggregate_public_key }}</dd>
            <dt i18n="@@mempool.ms-sign.signers">Signers</dt><dd>{{ report.participant_count }}</dd>
            <ng-container *ngIf="report.verified && report.final_signature"><dt i18n="@@mempool.ms-sign.signature">Signature</dt><dd>{{ report.final_signature }}</dd></ng-container>
          </dl></details>
        </ng-container>

        <form (ngSubmit)="verifySession()">
          <button *ngIf="!cosignersText.trim()" class="btn btn-primary" type="button" (click)="loadSample(); verifySession()" i18n="@@mempool.swap.example">Try an example</button>
          <label for="musig2-keys" i18n="@@mempool.ms-sign.signer-keys">Signer keys</label>
          <textarea id="musig2-keys" name="keys" class="form-control" rows="3" spellcheck="false" autocomplete="off" placeholder="One per line" i18n-placeholder="@@mempool.ms-sign.one-per-line" [(ngModel)]="cosignersText" (ngModelChange)="clearVerification()"></textarea>
          <label for="musig2-message" i18n="@@mempool.ms-sign.what-they-sign">What they sign</label>
          <input id="musig2-message" name="message" class="form-control" spellcheck="false" autocomplete="off" placeholder="Message hash" i18n-placeholder="@@mempool.ms-sign.message-hash" [(ngModel)]="messageDigest" (ngModelChange)="clearVerification()">
          <details><summary i18n="@@mempool.ms-sign.add-the-signatures">Add the signatures</summary><div class="more">
            <label for="musig2-nonces" i18n="@@mempool.ms-sign.public-nonces">Public nonces</label>
            <textarea id="musig2-nonces" name="nonces" class="form-control" rows="3" spellcheck="false" placeholder="One per line, same order" i18n-placeholder="@@mempool.ms-sign.one-per-line-same-order" [(ngModel)]="publicNoncesText" (ngModelChange)="clearVerification()"></textarea>
            <label for="musig2-partials" i18n="@@mempool.ms-sign.each-signer-s-part">Each signer's part</label>
            <textarea id="musig2-partials" name="partials" class="form-control" rows="3" spellcheck="false" placeholder="One per line, same order" i18n-placeholder="@@mempool.ms-sign.one-per-line-same-order" [(ngModel)]="partialSignaturesText" (ngModelChange)="clearVerification()"></textarea>
            <label for="musig2-final" i18n="@@mempool.ms-sign.final-signature">Final signature</label>
            <textarea id="musig2-final" name="final" class="form-control" rows="2" spellcheck="false" placeholder="If you have it" i18n-placeholder="@@mempool.ms-sign.if-you-have-it" [(ngModel)]="finalSignature" (ngModelChange)="clearVerification()"></textarea>
          </div></details>
          <button class="btn" [ngClass]="cosignersText.trim() ? 'btn-primary' : 'btn-outline-secondary'" type="submit" [disabled]="verifying || !cosignersText.trim() || !messageDigest.trim()" i18n="@@mempool.common.check">Check</button>
        </form>
      </section>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    app-shared-wallet-head { display: block; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); }
    .panel { margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); }
    .picture { color: var(--u-text-muted); fill: none; margin: 0 auto; max-width: clamp(400px, 38.0952vw, 560px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .wire { opacity: .5; }
    .seal { fill: var(--u-surface-inset); }
    .ok { color: var(--u-state-proven); }
    .u-sample-badge { align-self: center; }
    form, .more { display: grid; gap: 12px; text-align: left; }
    form { border-top: 1px solid var(--u-border); padding-top: 20px; }
    label { font-weight: 700; margin: 4px 0 -6px; }
    .form-control { font-family: monospace; min-height: 48px; }
    dl { margin: 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { overflow-wrap: anywhere; }
  `],
})
export class MultipartyMusig2Component implements OnDestroy {
  oneSignature(count: number): string { return $localize`:@@mempool.musig.one:${count}:n: signers make one signature`; }
  /** Words the page switches between. */
  readonly say = {
    theSignatureIsGood: $localize`:@@mempool.ms-sign.the-signature-is-good:The signature is good`,
    keysMatchSignaturesStillMissing: $localize`:@@mempool.ms-sign.keys-match-signatures-still-missing:Keys match. Signatures still missing.`,
  };
  cosignersText = '';
  messageDigest = '';
  publicNoncesText = '';
  partialSignaturesText = '';
  finalSignature = '';
  verifying = false;
  report: Musig2VerificationResult | null = null;
  failure: string | null = null;
  private verificationSubscription?: Subscription;

  constructor(
    private multipartyApi: MultipartyApiService,
    private cdr: ChangeDetectorRef
  ) {}

  get isSample(): boolean {
    const t = (v: string) => (v || '').trim();
    return t(this.cosignersText) === SAMPLE.keys && t(this.messageDigest) === SAMPLE.message;
  }
  /** Signers to draw: two until keys are typed, five at most. */
  get signers(): number { return this.cosignersText.split('\n').filter(line => line.trim()).length || 2; }
  get heights(): number[] {
    const drawn = Math.min(this.signers, 5);
    return Array.from({ length: drawn }, (_, i) => drawn === 1 ? 75 : Math.round(18 + i * 114 / (drawn - 1)));
  }

  loadSample(): void {
    this.clearVerification();
    this.cosignersText = SAMPLE.keys;
    this.messageDigest = SAMPLE.message;
    this.publicNoncesText = SAMPLE.nonces;
    this.partialSignaturesText = SAMPLE.partials;
    this.finalSignature = SAMPLE.final;
    this.report = null;
    this.failure = null;
    this.cdr.markForCheck();
  }

  verifySession(): void {
    this.clearVerification();
    this.verifying = true;
    this.report = null;
    this.failure = null;

    const cosigners = this.cosignersText
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    const lines = (value: string) => value.split('\n').map(line => line.trim()).filter(Boolean);

    this.verificationSubscription = this.multipartyApi
      .verifyMusig2Session$({
        participant_public_keys: cosigners,
        message_hash: this.messageDigest.trim(),
        ...(this.publicNoncesText.trim() ? { public_nonces: lines(this.publicNoncesText) } : {}),
        ...(this.partialSignaturesText.trim() ? { partial_signatures: lines(this.partialSignaturesText) } : {}),
        ...(this.finalSignature.trim() ? { final_signature: this.finalSignature.trim() } : {}),
      })
      .subscribe({
        next: (res) => {
          const complete = res?.verified === true && res.stage === 'verified-session'
            && res.nonce_aggregation_verified === true && res.final_bip340_valid === true
            && res.participant_count === cosigners.length
            && Array.isArray(res.partial_signature_validity) && res.partial_signature_validity.length === cosigners.length
            && res.partial_signature_validity.every(value => value === true)
            && /^[0-9a-f]{128}$/i.test(res.final_signature || '');
          const partial = res?.verified === false && res.stage === 'partial-session';
          if ((complete || partial) && res.scope === 'bip327-untweaked-public-transcript'
            && res.key_aggregation_verified === true && /^[0-9a-f]{64}$/i.test(res.aggregate_public_key || '')
            && res.participant_count === cosigners.length
            && Array.isArray(res.errors) && res.errors.length === 0
            && Array.isArray(res.warnings) && res.warnings.every(value => typeof value === 'string')) {
            this.report = res;
          } else {
            this.failure = $localize`:@@mempool.ms-sign.could-not-verify-this-session:Could not verify this session.`;
          }
          this.verifying = false;
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.verifying = false;
          this.report = null;
          const errors = err?.status === 400 && Array.isArray(err?.error?.errors)
            ? err.error.errors.filter((value: unknown) => typeof value === 'string').slice(0, 8) : [];
          this.failure = errors.length ? $localize`:@@mempool.ms-sign.could-not-verify-check-your-inputs:Could not verify. Check your inputs.` : loadFailureMessage(classifyLoadFailure(err));
          this.cdr.markForCheck();
        },
      });
  }

  clearVerification(): void {
    this.verificationSubscription?.unsubscribe();
    this.verifying = false;
    this.report = null;
    this.failure = null;
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.verificationSubscription?.unsubscribe();
  }
}
