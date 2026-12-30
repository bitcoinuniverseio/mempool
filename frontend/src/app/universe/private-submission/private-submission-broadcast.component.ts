import { rawTransactionId, validCapabilities } from './submission-validation';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import {
  classifyLoadFailure,
  loadFailureMessage,
} from '@app/shared/load-state';
import {
  PrivateBroadcastRecord,
  PrivateBroadcastStatus,
  PRIVATE_BROADCAST_STATUSES,
  PrivateSubmissionApiService,
  SubmissionCapabilities,
  SubmissionMethod,
} from './private-submission.service';
import { SendOutcomeComponent } from '@app/shared/components/send-outcome/send-outcome.component';
import { sendOutcome, SendOutcome } from '@app/shared/components/send-outcome/send-outcome';
import { isUnclear, markSending, settleSending } from '@app/shared/components/send-outcome/unclear-sends';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface MethodChoice {
  method: SubmissionMethod;
  label: string;
  detail: string;
}

/**
 * Turns the backend's capability report into the choices a user can make.
 * Nothing is offered that the deployment did not report as enabled.
 */
export function methodChoices(
  capabilities: SubmissionCapabilities | null
): MethodChoice[] {
  if (!validCapabilities(capabilities)) {
    return [];
  }
  const choices: MethodChoice[] = [];
  if (
    capabilities.privatebroadcast_tor_enabled === true &&
    capabilities.tor_active === true
  ) {
    choices.push({
      method: 'privatebroadcast_tor',
      label: 'Tor',
      detail: 'Your address stays hidden',
    });
  }
  if (
    capabilities.privatebroadcast_i2p_enabled === true &&
    capabilities.i2p_active === true
  ) {
    choices.push({
      method: 'privatebroadcast_i2p',
      label: 'I2P',
      detail: 'Your address stays hidden',
    });
  }
  if (capabilities.public_p2p_enabled) {
    choices.push({
      method: 'public_p2p',
      label: 'Normal',
      detail: 'Not private',
    });
  }
  return choices;
}

/** Only a completed broadcast is a success; every other status is what it says. */
export function statusPresentation(status: PrivateBroadcastStatus): {
  heading: string;
  badge: string;
  tone: 'success' | 'warning' | 'danger' | 'secondary';
} {
  switch (status) {
    case 'broadcast_completed':
      return {
        heading: 'The relay says it is done',
        badge: 'REPORTED COMPLETED',
        tone: 'secondary',
      };
    case 'queued':
      return { heading: 'Next in line', badge: 'QUEUED', tone: 'warning' };
    case 'acknowledged':
      return {
        heading: 'The relay has it',
        badge: 'ACKNOWLEDGED',
        tone: 'warning',
      };
    case 'aborted':
      return {
        heading: 'Cancelled. Nothing was sent',
        badge: 'ABORTED',
        tone: 'secondary',
      };
    case 'failed':
      return { heading: 'This may have been sent', badge: 'FAILED', tone: 'danger' };
    case 'relaying':
      return {
        heading: 'Being sent',
        badge: 'RELAYING',
        tone: 'warning',
      };
    case 'submitted':
      return {
        heading: 'Sent. Waiting for a block',
        badge: 'SUBMITTED',
        tone: 'warning',
      };
    case 'confirmed':
      return {
        heading: 'Confirmed',
        badge: 'CONFIRMED',
        tone: 'success',
      };
    case 'rejected':
      return {
        heading: 'Not sent',
        badge: 'REJECTED',
        tone: 'danger',
      };
    case 'cancelled':
      return {
        heading: 'Cancelled. Nothing was sent',
        badge: 'CANCELLED',
        tone: 'secondary',
      };
    case 'abort-too-late':
      return {
        heading: 'Too late to cancel',
        badge: 'ABORT TOO LATE',
        tone: 'warning',
      };
    default:
      return {
        heading: 'Not known yet',
        badge: String(status).toUpperCase(),
        tone: 'secondary',
      };
  }
}

/** Answers the server gives before it stores anything, so nothing can have left. */
const BEFORE_STORING = new Set(['invalid-input', 'unavailable-relay', 'durable-store-unavailable']);
/** The only states that prove the payment did not go out. */
const NOT_OUT: readonly PrivateBroadcastStatus[] = ['cancelled', 'aborted', 'rejected'];
const STEPS = ['In line', 'Sending', 'In a block'];

@Component({
  selector: 'app-private-submission-broadcast',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule, PageStateComponent, SendOutcomeComponent],
  template: `
    <div class="container-xl py-4">
      <h1 class="mid" i18n="@@mempool.hidden-send.send-privately">Send privately</h1>
      <section class="panel">
        <svg class="picture" viewBox="0 0 360 120" role="img" aria-label="Your payment goes through hidden relays, so the network never sees where it came from." i18n-aria-label="@@mempool.hidden-send.your-payment-goes-through-hidden-r">
          <rect x="14" y="22" width="44" height="76" rx="9" /><path d="M30 88h12" />
          <path class="wire" d="M66 60h30M264 60h30M286 52l8 8-8 8" />
          <circle class="layer" cx="180" cy="60" r="50" /><circle class="layer" cx="180" cy="60" r="35" /><circle class="layer in" cx="180" cy="60" r="20" />
          <path class="lock" d="M174 58v-4a6 6 0 0 1 12 0v4M172 58h16v11h-16z" /><path class="wire dash" d="M96 60h64M200 60h64" />
          <circle cx="324" cy="60" r="24" /><path d="M300 60h48M324 36q-22 24 0 48q22-24 0-48" />
        </svg>

        <app-page-state [loading]="!capabilities && !capabilityError"></app-page-state>
        <ng-container *ngIf="capabilityError || (capabilities && !choices.length)">
          <h2>{{ capabilityError || txt.notReadyHereYet }}</h2>
          <a class="btn btn-primary" [routerLink]="'/tx/push' | relativeUrl" i18n="@@mempool.hidden-send.send-the-normal-way">Send the normal way</a>
        </ng-container>

        <form *ngIf="capabilities && choices.length && !broadcastReceipt" (ngSubmit)="submitPrivate()">
          <label for="rawTxHex" i18n="@@mempool.hidden-send.signed-transaction">Signed transaction</label>
          <textarea id="rawTxHex" name="rawTxHex" class="form-control" rows="4" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="Paste it here" i18n-placeholder="@@mempool.off-check.paste-it-here" maxlength="8000000" [(ngModel)]="rawTxHex" (ngModelChange)="reset()"></textarea>
          <fieldset *ngIf="choices.length > 1"><legend class="visually-hidden" i18n="@@mempool.hidden-send.send-through">Send through</legend>
            <label *ngFor="let choice of choices" class="way" [class.on]="method === choice.method"><input type="radio" name="method" [value]="choice.method" [(ngModel)]="method" (ngModelChange)="reset()"><span><b>{{ choice.label }}</b>{{ choice.detail }}</span></label>
          </fieldset>
          <p *ngIf="loadError && !outcome" class="wrong" role="alert">{{ loadError }}</p>
          <app-send-outcome [outcome]="outcome"></app-send-outcome>
          <button class="btn btn-primary" type="submit" [disabled]="!canSubmit">{{ submitting ? 'Sending…' : method === 'public_p2p' ? txt.stepSend : txt.sendPrivately }}</button>
        </form>

        <div *ngIf="broadcastReceipt as receipt" class="receipt">
          <h2 aria-live="polite">{{ presentation.heading }}</h2>
          <ol *ngIf="step >= 0"><li *ngFor="let name of steps; let i = index" [class.done]="i < step || receipt.status === 'confirmed'" [class.now]="i === step && receipt.status !== 'confirmed'" [attr.aria-current]="i === step ? 'step' : null"><span aria-hidden="true"></span>{{ name }}</li></ol>
          <p *ngIf="loadError" class="wrong" role="alert">{{ loadError }}</p>
          <div class="go">
            <a *ngIf="visible(receipt.status)" class="btn btn-primary" [routerLink]="['/tx/' | relativeUrl, receipt.txid]" i18n="@@mempool.hidden-send.see-the-payment">See the payment</a>
            <button *ngIf="!isTerminal(receipt.status)" type="button" class="btn btn-outline-primary" [disabled]="refreshing" (click)="refreshStatus()">{{ refreshing ? 'Checking…' : txt.checkAgain }}</button>
            <button *ngIf="receipt.can_abort" type="button" class="btn btn-outline-secondary" [disabled]="aborting" (click)="abort()">{{ aborting ? 'Cancelling…' : txt.cancel }}</button>
            <button *ngIf="isTerminal(receipt.status)" type="button" class="btn btn-outline-primary" (click)="another()" i18n="@@mempool.hidden-send.send-another">Send another</button>
          </div>
          <details><summary i18n="@@mempool.stuck.id">Payment ID</summary><p>{{ receipt.txid }}</p></details>
        </div>
      </section>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); margin: 0 auto 20px; max-width: clamp(720px, 63.0857vw, 972px); }
    h2 { font-size: 1.4rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 20px; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 28px 16px; text-align: center; }
    .picture { color: var(--u-text-muted); fill: none; max-width: clamp(440px, 41.9048vw, 616px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; width: 100%; }
    .wire, .layer, .lock { stroke: var(--u-brand); }
    .layer { fill: var(--u-brand); fill-opacity: .08; }
    .dash { stroke-dasharray: 3 7; }
    form, .receipt { display: grid; gap: 16px; width: 100%; }
    form > label { font-weight: 700; margin: 0 0 -8px; text-align: left; }
    textarea { font-family: monospace; }
    fieldset { border: 0; display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); margin: 0; padding: 0; }
    .way { align-items: center; border: 2px solid var(--u-border); border-radius: var(--u-radius-md); cursor: pointer; display: flex; gap: 12px; margin: 0; min-height: 64px; padding: 10px 14px; text-align: left; }
    .way.on { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .way:focus-within { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .way input { accent-color: var(--u-brand); flex: none; height: 22px; width: 22px; }
    .way b { display: block; }
    .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 52px; padding-inline: 24px; }
    .wrong { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); padding: 12px 16px; }
    ol { display: grid; grid-template-columns: repeat(3, 1fr); list-style: none; margin: 0; padding: 0; }
    li { font-weight: 600; position: relative; }
    li span { background: var(--u-surface-raised); border: 3px solid var(--u-border-strong); border-radius: 50%; display: block; height: 28px; margin: 0 auto 8px; position: relative; width: 28px; z-index: 1; }
    li + li::before { background: var(--u-border-strong); content: ''; height: 3px; left: -50%; position: absolute; right: 50%; top: 13px; }
    li.done span { background: var(--u-state-proven); border-color: var(--u-state-proven); }
    li.now span { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .go { display: grid; gap: 12px; }
    @media (min-width: 576px) { .go { display: flex; justify-content: center; } }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; list-style: none; min-height: 44px; }
    details p { overflow-wrap: anywhere; }
    @media (prefers-reduced-motion: no-preference) { li.now span { animation: wait 1.6s infinite; } }
    @keyframes wait { 50% { box-shadow: 0 0 0 8px var(--u-brand-subtle); } }
  `],
})
export class PrivateSubmissionBroadcastComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    notReadyHereYet: $localize`:@@mempool.private-send.not-ready-here-yet:Not ready here yet.`,
    stepSend: $localize`:@@mempool.send.step-send:Send`,
    sendPrivately: $localize`:@@mempool.private-send.send-privately:Send privately`,
    checkAgain: $localize`:@@universe.health.check-again:Check again`,
    cancel: $localize`:@@mempool.private-send.cancel:Cancel`,
  };
  rawTxHex = '';
  method: SubmissionMethod | null = null;
  capabilities: SubmissionCapabilities | null = null;
  capabilityError: string | null = null;
  choices: MethodChoice[] = [];
  submitting = false;
  refreshing = false;
  aborting = false;
  broadcastReceipt: PrivateBroadcastRecord | null = null;
  loadError: string | null = null;
  outcome: SendOutcome | null = null;
  readonly steps = STEPS;
  private request?: Subscription;
  private capabilityRequest?: Subscription;
  private networkSub?: Subscription;
  private expected?: {
    txid: string;
    method: SubmissionMethod;
    network: string;
    raw: string;
    token?: string;
    ownerToken?: string;
  };
  constructor(private api: PrivateSubmissionApiService) {}
  ngOnInit(): void {
    this.networkSub = this.api.network$.subscribe(() => {
      this.reset();
      this.capabilityRequest?.unsubscribe();
      this.capabilities = null;
      this.choices = [];
      this.method = null;
      this.capabilityError = null;
      this.capabilityRequest = this.api.getCapabilities$().subscribe({
        next: (c) => {
          if (!validCapabilities(c)) {
            this.capabilityError = $localize`:@@mempool.common.off:Not available right now.`;
            return;
          }
          this.capabilities = c;
          this.choices = methodChoices(c);
          this.method = this.choices[0]?.method ?? null;
        },
        error: (e) => {
          this.capabilityError =
            loadFailureMessage(classifyLoadFailure(e));
        },
      });
    });
  }
  reset(): void {
    this.request?.unsubscribe();
    this.broadcastReceipt = null;
    this.expected = undefined;
    this.loadError = null;
    this.outcome = null;
    this.submitting = false;
    this.refreshing = false;
    this.aborting = false;
  }
  get canSubmit(): boolean {
    return (
      !this.submitting &&
      this.outcome?.kind !== 'unknown' &&
      (!this.broadcastReceipt || NOT_OUT.includes(this.broadcastReceipt.status)) &&
      !this.refreshing &&
      !this.aborting &&
      !!this.rawTxHex.trim() &&
      this.method !== null &&
      this.choices.some((c) => c.method === this.method)
    );
  }
  get presentation(): ReturnType<typeof statusPresentation> {
    return statusPresentation(this.broadcastReceipt?.status ?? 'failed');
  }
  /** Where it is on its way; -1 when it is not on its way. */
  get step(): number {
    switch (this.broadcastReceipt?.status) {
      case 'queued': case 'acknowledged': return 0;
      case 'relaying': case 'abort-too-late': return 1;
      case 'submitted': case 'broadcast_completed': case 'confirmed': return 2;
      default: return -1;
    }
  }
  visible(s: PrivateBroadcastStatus): boolean {
    return ['submitted', 'broadcast_completed', 'confirmed', 'failed'].includes(s);
  }
  another(): void { this.rawTxHex = ''; this.reset(); }
  isTerminal(s: PrivateBroadcastStatus): boolean {
    return [
      'broadcast_completed',
      'aborted',
      'failed',
      'confirmed',
      'rejected',
      'cancelled',
    ].includes(s);
  }
  submitPrivate(): void {
    if (!this.canSubmit || !this.method) return;
    const raw = this.rawTxHex.trim(),
      method = this.method;
    this.reset();
    try {
      this.expected = {
        txid: rawTransactionId(raw),
        method,
        network: this.api.network,
        raw,
      };
    } catch {
      this.loadError = 'This is not a valid transaction.';
      return;
    }
    const { txid, network } = this.expected;
    if (isUnclear(network, [raw])) { this.outcome = sendOutcome(undefined, [txid]); return; }
    this.submitting = true;
    // Written down before it leaves: an answer that gets lost, a reload or an edit cannot repeat it.
    markSending(network, [raw]);
    this.request = this.api.submitPrivate$({ raw_tx: raw, method }).subscribe({
      next: (r) => {
        this.broadcastReceipt = this.acceptRecord(r);
        if (!this.broadcastReceipt) { this.outcome = sendOutcome(undefined, [txid]); }
        this.submitting = false;
      },
      error: (e) => {
        this.broadcastReceipt = null;
        this.loadError =
          loadFailureMessage(classifyLoadFailure(e));
        this.outcome = [400, 503].includes(e?.status) && BEFORE_STORING.has(e?.error?.stage)
          ? { kind: 'not-sent', title: 'Nothing was sent', text: e.error.stage === 'invalid-input' ? 'This is not a complete signed transaction.' : 'Private sending is not ready right now.', txids: [] }
          : sendOutcome({ status: [400, 404, 405].includes(e?.status) ? 0 : e?.status }, [txid]);
        if (this.outcome.kind !== 'unknown') { settleSending(network, [raw]); }
        this.submitting = false;
      },
    });
  }
  refreshStatus(): void {
    const token = this.broadcastReceipt?.submission_token;
    if (!token || !this.expected) return;
    this.request?.unsubscribe();
    this.refreshing = true;
    this.loadError = null;
    this.request = this.api
      .getPrivateSubmission$(token, this.expected.ownerToken)
      .subscribe({
      next: (r) => {
        this.broadcastReceipt = this.acceptRecord(r);
        this.refreshing = false;
      },
      error: (e) => {
        // The receipt stays: without it the payment could not be followed or cancelled.
        this.loadError =
          loadFailureMessage(classifyLoadFailure(e));
        this.refreshing = false;
      },
    });
  }
  abort(): void {
    const token = this.broadcastReceipt?.submission_token;
    if (!token || !this.broadcastReceipt?.can_abort) return;
    this.request?.unsubscribe();
    this.refreshing = false;
    this.aborting = true;
    this.request = this.api
      .abortPrivate$(token, this.expected?.ownerToken)
      .subscribe({
      next: (r) => {
        this.aborting = false;
        if (r?.success !== true || !['aborted', 'cancelled'].includes(r.status)) {
          // abort-too-late is a truthful answer: the relay already started and
          // nothing was reversed. Refresh status shows the record's real state.
          this.loadError =
            r?.status === 'abort-too-late'
              ? 'Too late to cancel. The relay already started.'
              : 'The relay did not confirm it. It may still be sent.';
          return;
        }
        this.refreshStatus();
      },
      error: (e) => {
        this.aborting = false;
        this.loadError =
          loadFailureMessage(classifyLoadFailure(e));
      },
    });
  }
  private acceptRecord(
    r: PrivateBroadcastRecord | null | undefined
  ): PrivateBroadcastRecord | null {
    const e = this.expected;
    if (
      !r ||
      !e ||
      typeof r.submission_token !== 'string' ||
      !r.submission_token.trim() ||
      r.submission_token.length > 256 ||
      !/^[0-9a-f]{64}$/i.test(r.txid) ||
      r.txid.toLowerCase() !== e.txid ||
      r.method !== e.method ||
      r.network !== e.network ||
      this.api.network !== e.network ||
      (e.token !== undefined && r.submission_token !== e.token) ||
      !PRIVATE_BROADCAST_STATUSES.includes(r.status) ||
      typeof r.can_abort !== 'boolean' ||
      !Number.isSafeInteger(r.retry_count) ||
      r.retry_count < 0 ||
      !Number.isFinite(Date.parse(r.queued_at_utc))
    ) {
      this.loadError =
        'The answer was unclear (not a broadcast record for this transaction).';
      return null;
    }
    e.token = r.submission_token;
    if (NOT_OUT.includes(r.status)) { settleSending(e.network, [e.raw]); }
    if (typeof r.owner_token === 'string' && /^[0-9a-f]{64}$/i.test(r.owner_token)) {
      // Kept in memory only for this page's readback and abort; never rendered.
      e.ownerToken = r.owner_token;
    }
    return r;
  }
  ngOnDestroy(): void {
    this.reset();
    this.capabilityRequest?.unsubscribe();
    this.networkSub?.unsubscribe();
  }
}
