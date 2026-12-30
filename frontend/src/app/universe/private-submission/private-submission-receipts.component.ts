import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  classifyLoadFailure,
  loadFailureMessage,
} from '@app/shared/load-state';
import {
  PrivateSubmissionApiService,
  RECEIPT_VERIFICATION_STAGES,
  ReceiptVerificationResult,
  ReceiptVerificationStage,
} from './private-submission.service';
import { SUBMISSION_STYLES, SubmissionHeadComponent } from './submission-look';

/**
 * What the verifier answered: one of its typed stages with the result body,
 * whether it came as a 200 (verified), 409 (duplicate), 503
 * (unavailable-trust) or 400 (every other stage).
 */
export interface ReceiptVerdict {
  stage: ReceiptVerificationStage;
  httpStatus: number | null;
  result: ReceiptVerificationResult;
}

@Component({
  selector: 'app-private-submission-receipts',
  standalone: true,
  imports: [SubmissionHeadComponent, CommonModule, FormsModule],
  template: `
    <div class="container-xl py-4">
      <app-submission-head heading="Check a speed-up receipt" i18n-heading="@@mempool.receipt.check-a-speed-up-receipt"></app-submission-head>
      <section class="panel">
        <div class="say" aria-live="polite">
          <svg class="picture stamp" viewBox="0 0 48 48" aria-hidden="true" [class.good]="verdict?.stage === 'verified'" [class.bad]="wrong"><path d="M12 5h24v38l-6-4-6 4-6-4-6 4z" /><path *ngIf="!verdict" d="M18 15h12M18 22h12M18 29h7" /><path *ngIf="verdict?.stage === 'verified'" d="m17 23 5 5 9-10" /><path *ngIf="unsure" d="M24 14v11M24 31v.500" /><path *ngIf="wrong" d="m18 17 12 12M30 17 18 29" /></svg>
          <h2 *ngIf="verifying" i18n="@@mempool.common.checking">Checking…</h2>
          <div *ngIf="loadError" role="alert"><h2>{{ loadError }}</h2></div>
          <ng-container *ngIf="verdict as v">
            <h2 [class.good]="v.stage === 'verified'">{{ stageTitle(v.stage) }}</h2>
            <p>{{ stageExplanation(v) }}</p>
            <details><summary i18n="@@mempool.common.details">Details</summary><dl>
              <dt i18n="@@mempool.receipt.receipt">Receipt</dt><dd>{{ v.result.receipt_id ?? requested?.receipt_id ?? txt.notKnown }}</dd>
              <dt i18n="@@mempool.receipt.provider">Provider</dt><dd>{{ v.result.provider_id ?? requested?.provider_id ?? txt.notKnown }}</dd>
              <dt i18n="@@mempool.watch.kind-payment">Payment</dt><dd>{{ requested?.txid ?? txt.notKnown }}</dd>
              <ng-container *ngIf="v.stage === 'verified'"><dt i18n="@@mempool.receipt.fee-it-states">Fee it states</dt><dd>{{ requested?.provider_fee_sats ?? txt.notKnown }} sats</dd><dt i18n="@@mempool.watch.key">Key</dt><dd>{{ v.result.key_id }}</dd><dt i18n="@@mempool.receipt.checked">Checked</dt><dd>{{ v.result.verified_at_utc | date: 'medium' }}</dd></ng-container>
              <ng-container *ngIf="v.stage === 'duplicate' && v.result.replay"><dt i18n="@@mempool.receipt.first-checked">First checked</dt><dd>{{ v.result.replay.first_verified_at_utc | date: 'medium' }}</dd><dt i18n="@@mempool.receipt.times-seen">Times seen</dt><dd>{{ v.result.replay.seen_count }}</dd></ng-container>
            </dl></details>
          </ng-container>
        </div>
        <form (ngSubmit)="verifyReceipt()">
          <label for="receipt-json" i18n="@@mempool.receipt.receipt">Receipt</label>
          <textarea id="receipt-json" name="receipt" class="form-control" rows="6" placeholder="Paste it here" i18n-placeholder="@@mempool.off-check.paste-it-here" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="receiptJson" (ngModelChange)="reset()" maxlength="16384"></textarea>
          <button class="btn btn-primary" type="submit" [disabled]="verifying || !receiptJson.trim()" i18n="@@mempool.common.check">Check</button>
        </form>
        <p i18n="@@mempool.receipt.you-get-one-from-a-paid-speed-up-s">You get one from a paid speed-up service.</p>
      </section>
    </div>
  `,
  styles: [SUBMISSION_STYLES, `textarea { font-family: monospace; }`],
})
export class PrivateSubmissionReceiptsComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    notKnown: $localize`:@@mempool.stuck.not-known:Not known`,
  };
  private request?: Subscription;
  private networkSub?: Subscription;
  ngOnInit(): void {
    this.networkSub = this.api.network$.subscribe(() => this.reset());
  }
  reset(): void {
    this.request?.unsubscribe();
    this.verdict = null;
    this.requested = null;
    this.loadError = null;
    this.verifying = false;
  }
  ngOnDestroy(): void {
    this.reset();
    this.networkSub?.unsubscribe();
  }
  public receiptJson = '';
  public verifying = false;
  /** The verifier's typed answer, whichever HTTP status carried it. */
  public verdict: ReceiptVerdict | null = null;
  /** The receipt as pasted; shown as the caller's input, never as the verdict. */
  public requested: Record<string, unknown> | null = null;
  public loadError: string | null = null;

  /** Kept for callers and tests: the result body only when it verified. */
  get verificationResult(): ReceiptVerificationResult | null {
    return this.verdict?.stage === 'verified' ? this.verdict.result : null;
  }

  constructor(private api: PrivateSubmissionApiService) {}

  stageTitle(stage: ReceiptVerificationStage): string {
    switch (stage) {
      case 'verified': return 'The provider signed it';
      case 'duplicate': return 'Already checked';
      case 'unavailable-trust': return 'We do not know this provider';
      case 'wrong-network': return 'It is for another network';
      case 'expired': return 'It has expired';
      case 'unsupported': return 'We cannot read this kind';
      default: return 'This receipt is not right';
    }
  }

  get wrong(): boolean { return !!this.verdict && this.verdict.stage !== 'verified' && !this.unsure; }
  /** Nothing is wrong with the receipt itself, but it is not proof either. */
  get unsure(): boolean { return this.verdict?.stage === 'duplicate' || this.verdict?.stage === 'unavailable-trust'; }

  stageExplanation(verdict: ReceiptVerdict): string {
    switch (verdict.stage) {
      case 'verified': return 'That does not prove the payment or the speed-up.';
      case 'duplicate': return 'This receipt was checked here before.';
      case 'unavailable-trust': return 'So nothing was checked.';
      case 'wrong-network': return 'Switch network to check it.';
      case 'expired': return 'Its expiry time has passed.';
      case 'unsupported': return 'Ask the provider for a newer one.';
      default: return 'Something is missing, or the signature does not match.';
    }
  }

  private isResult(body: unknown): body is ReceiptVerificationResult {
    const r = body as ReceiptVerificationResult;
    return !!r && typeof r.verified === 'boolean' && RECEIPT_VERIFICATION_STAGES.includes(r.stage) && Array.isArray(r.errors);
  }

  public verifyReceipt(): void {
    this.reset();
    if (!this.receiptJson) return;
    if (this.receiptJson.length > 16384) {
      this.loadError = 'This is too long for a receipt.';
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(this.receiptJson);
    } catch {
      // Unreadable input is the reader's error to see. Sending an empty body
      // instead, as the revision this replaces did, verified nothing and then
      // rendered whatever came back as the verdict on their receipt.
      this.verdict = null;
      this.loadError = $localize`:@@submission.receipt.malformed:This is not a receipt. Copy it again.`;
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      this.verdict = null;
      this.loadError = $localize`:@@submission.receipt.object:This is not a receipt. Copy it again.`;
      return;
    }
    const requested = parsed as Record<string, unknown>;
    this.verifying = true;
    this.loadError = null;
    this.verdict = null;
    this.request = this.api.verifyReceipt$(parsed).subscribe({
      next: (res) => {
        this.verifying = false;
        // A 200 is only verified when the body says so with the verified
        // stage; anything else on a 200 is not a verdict this page can show.
        if (!this.isResult(res) || res.verified !== true || res.stage !== 'verified' || !res.key_id || !res.verified_at_utc) {
          this.verdict = null;
          this.loadError =
            'Could not verify this receipt.';
          return;
        }
        if (res.receipt_id !== undefined && res.receipt_id !== requested['receipt_id']) {
          this.verdict = null;
          this.loadError = 'Could not verify this receipt.';
          return;
        }
        this.requested = requested;
        this.verdict = { stage: 'verified', httpStatus: 200, result: res };
      },
      error: (err) => {
        this.verifying = false;
        const body = err?.error;
        if (this.isResult(body) && body.verified === false && body.stage !== 'verified') {
          this.requested = requested;
          this.verdict = { stage: body.stage, httpStatus: typeof err?.status === 'number' ? err.status : null, result: body };
          return;
        }
        this.verdict = null;
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }
}
