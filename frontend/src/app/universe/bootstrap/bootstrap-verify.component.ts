import { Subscription, timer } from 'rxjs';
import { exhaustMap, take } from 'rxjs/operators';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { sourceOff } from '@app/universe/page-state/source-off';
import { SNAPSHOT_STYLES, CHECK_NAMES, SnapshotHeadComponent, SnapshotOffComponent } from './snapshot-look';
import {
  BootstrapApiService,
  BootstrapVerificationRequest,
  BOOTSTRAP_TERMINAL_VERIFICATION_STATES,
  BOOTSTRAP_VERIFICATION_CHECKS,
  NodeBootstrapCheck,
  NodeBootstrapCheckName,
  NodeBootstrapVerification,
} from './bootstrap.service';

/** How the request or the readback of a run failed, with the backend's typed reason. */
export interface BootstrapVerifyFailure {
  /** not-found: 404, the snapshot is not in the catalogue or the run is unknown; unavailable: 5xx; rejected: 4xx input; other: transport. */
  kind: 'not-found' | 'unavailable' | 'rejected' | 'other';
  stage: string | null;
  httpStatus: number | null;
  message: string;
}

/** Readback interval and bound: a run over gigabytes takes minutes, so this stops after ten minutes of readback. */
export const BOOTSTRAP_VERIFY_POLL_MS = 3000;
export const BOOTSTRAP_VERIFY_MAX_POLLS = 200;

const HEX64 = /^[0-9a-fA-F]{64}$/;

@Component({
  selector: 'app-bootstrap-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, SnapshotHeadComponent, SnapshotOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-snapshot-head heading="Is my snapshot right?" i18n-heading="@@mempool.check-snap.is-my-snapshot-right"></app-snapshot-head>
      <section class="panel">
        <div class="field"><label for="bootstrap-verify-height" i18n="@@mempool.check-snap.taken-at-which-block">Taken at which block?</label><input type="number" inputmode="numeric" class="form-control" id="bootstrap-verify-height" placeholder="840000" [(ngModel)]="snapshotHeight" (ngModelChange)="clear()"></div>
        <details><summary i18n="@@mempool.check-snap.i-know-its-fingerprints">I know its fingerprints</summary>
          <div class="field"><label for="bootstrap-verify-checksum" i18n="@@mempool.check-snap.file-fingerprint-sha-256">File fingerprint (SHA-256)</label><input type="text" class="form-control" id="bootstrap-verify-checksum" [(ngModel)]="computedSha256" (ngModelChange)="clear()" autocomplete="off" spellcheck="false"></div>
          <div class="field"><label for="bootstrap-verify-utxo-hash" i18n="@@mempool.check-snap.snapshot-fingerprint">Snapshot fingerprint</label><input type="text" class="form-control" id="bootstrap-verify-utxo-hash" [(ngModel)]="computedUtxoHash" (ngModelChange)="clear()" autocomplete="off" spellcheck="false"></div>
        </details>
        <button type="button" class="btn btn-primary wide" (click)="verifyChecksum()" [disabled]="verifying || polling || snapshotHeight === null">{{ verifying || polling ? say.checking : say.check }}</button>
        <button *ngIf="polling" type="button" class="btn btn-outline-primary wide" (click)="clear()" i18n="@@mempool.check-snap.stop-waiting">Stop waiting</button>
        <p *ngIf="failure" role="alert"><b>{{ failureTitle(failure) }}</b></p>
      </section>
      <app-snapshot-off *ngIf="off"></app-snapshot-off>
      <section *ngIf="report as r" class="panel" aria-live="polite">
        <h2 [class.good]="r.state === 'valid'" [class.bad]="r.state === 'invalid'">{{ stateTitle(r.state) }}</h2>
        <p *ngIf="polling" class="quiet" i18n="@@mempool.check-snap.this-can-take-some-minutes">This can take some minutes.</p>
        <p *ngIf="pollExhausted" i18n="@@mempool.check-snap.we-stopped-waiting-it-may-still-be">We stopped waiting. It may still be running.</p>
        <p *ngIf="r.caller_inputs.matched === false" class="bad" i18n="@@mempool.check-snap.your-fingerprints-are-different-fr">Your fingerprints are different from ours.</p>
        <p *ngIf="r.caller_inputs.matched === true" class="good" i18n="@@mempool.check-snap.your-fingerprints-are-the-same-as">Your fingerprints are the same as ours.</p>
        <ul class="list"><li *ngFor="let c of checks(r)" [class.good]="c.check.status === 'valid'" [class.bad]="c.check.status === 'invalid'"><span aria-hidden="true">{{ c.check.status === 'valid' ? '✓' : c.check.status === 'invalid' ? '×' : c.check.status === 'pending' ? '…' : '?' }}</span><span>{{ names[c.name] }}<span class="visually-hidden">: {{ c.check.status === 'valid' ? verdicts.right : c.check.status === 'invalid' ? verdicts.wrong : c.check.status === 'pending' ? say.beingChecked : say.notChecked }}</span></span></li></ul>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.check-snap.report">Report</dt><dd>{{ r.details }}</dd><ng-container *ngFor="let c of checks(r)"><ng-container *ngIf="c.check.reason || c.check.expected || c.check.observed"><dt>{{ names[c.name] }}</dt><dd><div *ngIf="c.check.expected" i18n="@@mempool.check-snap.expected-n">Expected {{ c.check.expected }}</div><div *ngIf="c.check.observed" i18n="@@mempool.check-snap.found-n">Found {{ c.check.observed }}</div><div *ngIf="c.check.reason">{{ c.check.reason }}</div></dd></ng-container></ng-container><ng-container *ngIf="r.evidence"><dt i18n="@@mempool.check-snap.read">Read</dt><dd>{{ r.evidence.bytes_read | number }} bytes from {{ r.evidence.source_ref ?? say.anUnknownPlace }}</dd></ng-container><dt i18n="@@mempool.check-snap.check-number">Check number</dt><dd>{{ r.verification_id }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [SNAPSHOT_STYLES, `
    details .field { margin-bottom: 16px; }
    .list { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; text-align: left; width: 100%; }
    .list li { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: grid; gap: 12px; grid-template-columns: 24px 1fr; min-height: 48px; padding: 8px 14px; }
  `],
})
export class BootstrapVerifyComponent implements OnInit, OnDestroy {
  readonly verdicts = { right: $localize`:@@mempool.snap-check.right:right`, wrong: $localize`:@@mempool.snap-check.wrong:wrong` };
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
    beingChecked: $localize`:@@mempool.snap-check.being-checked:being checked`,
    notChecked: $localize`:@@mempool.snap-check.not-checked:not checked`,
    anUnknownPlace: $localize`:@@mempool.snap-check.an-unknown-place:an unknown place`,
  };
  readonly names = CHECK_NAMES;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  private networkSub?: Subscription;
  private request?: Subscription;
  private poll?: Subscription;
  snapshotHeight: number | null = null;
  computedSha256 = '';
  computedUtxoHash = '';
  /** The POST is in flight. */
  verifying = false;
  /** A run was accepted and is being read back until it reaches a final state. */
  polling = false;
  polls = 0;
  pollExhausted = false;
  report: NodeBootstrapVerification | null = null;
  failure: BootstrapVerifyFailure | null = null;

  constructor(
    private bootstrapApi: BootstrapApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {this.networkSub=this.bootstrapApi.networkChanged$.subscribe(() => this.clear());}
  clear(): void {
    this.request?.unsubscribe();this.poll?.unsubscribe();this.poll=undefined;
    this.report=null;this.verifying=false;this.polling=false;this.polls=0;this.pollExhausted=false;this.failure=null;this.off=false;this.cdr.markForCheck();
  }
  ngOnDestroy(): void {this.clear();this.networkSub?.unsubscribe();}

  checks(report: NodeBootstrapVerification): { name: NodeBootstrapCheckName; check: NodeBootstrapCheck }[] {
    return BOOTSTRAP_VERIFICATION_CHECKS.map((name) => ({ name, check: report.checks?.[name] ?? { status: 'not-evaluated', reason: $localize`:@@mempool.snap-check.the-run-did-not-report-this-check:The run did not report this check.` } }));
  }
  stateTitle(state: NodeBootstrapVerification['state']): string {
    switch (state) {
      case 'valid': return $localize`:@@mempool.snap-say.right:Yes, this snapshot is right`;
      case 'invalid': return $localize`:@@mempool.snap-say.wrong:No. Do not use this snapshot.`;
      case 'unavailable': return $localize`:@@mempool.snap-say.unfinished:We could not finish the check`;
      default: return $localize`:@@mempool.snap-say.whole:Checking the whole file`;
    }
  }
  failureTitle(failure: BootstrapVerifyFailure): string {
    switch (failure.kind) {
      case 'not-found': return failure.stage === 'snapshot-not-in-catalogue' ? $localize`:@@mempool.snap-say.no-block:We have no snapshot at that block.` : $localize`:@@mempool.snap-say.lost:We lost this check. Start it again.`;
      case 'unavailable': return this.off ? $localize`:@@mempool.snap-say.not-yet:We cannot check snapshots yet.` : $localize`:@@mempool.common.off:Not available right now.`;
      case 'rejected': return failure.httpStatus === null ? failure.message : $localize`:@@mempool.snap-say.typed:We could not use what you typed. Check it.`;
      default: return $localize`:@@mempool.snap-say.again:That did not work. Try again.`;
    }
  }

  verifyChecksum(): void {
    this.clear();
    const height = this.snapshotHeight;
    if (typeof height !== 'number' || !Number.isSafeInteger(height) || height < 0) {
      this.failure = { kind: 'rejected', stage: null, httpStatus: null, message: $localize`:@@mempool.snap-say.type-block:Type a block number.` };
      this.cdr.markForCheck();
      return;
    }
    const sha256 = this.computedSha256.trim();
    const utxoHash = this.computedUtxoHash.trim();
    if ((sha256 && !HEX64.test(sha256)) || (utxoHash && !HEX64.test(utxoHash))) {
      this.failure = { kind: 'rejected', stage: null, httpStatus: null, message: $localize`:@@mempool.snap-check.a-fingerprint-has-64-characters-0-to:A fingerprint has 64 characters: 0 to 9 and a to f.` };
      this.cdr.markForCheck();
      return;
    }
    const request: BootstrapVerificationRequest = { height };
    if (sha256) request.sha256 = sha256;
    if (utxoHash) request.utxo_hash = utxoHash;
    this.verifying = true;
    this.cdr.markForCheck();

    this.request = this.bootstrapApi
      .verifySnapshotChecksum$(request)
      .subscribe({
        next: (res) => {
          this.verifying = false;
          if (!this.isRun(res)) {
            this.report = null;
            this.failure = { kind: 'other', stage: null, httpStatus: null, message: 'No verification run record was returned. Supplied hashes alone do not verify a file.' };
          } else {
            this.apply(res);
          }
          this.cdr.markForCheck();
        },
        // A check that did not run has not passed. The revision this replaces
        // set the report to valid, with a status of pinned_core_verified and a
        // block hash, so a failed request rendered as "Snapshot Commitments
        // Verified Authentic. Safe to load."
        error: (err) => {
          this.verifying = false;
          this.report = null;
          this.off = sourceOff(err);
          this.failure = this.classify(err);
          this.cdr.markForCheck();
        },
      });
  }

  private isRun(res: unknown): res is NodeBootstrapVerification {
    const run = res as NodeBootstrapVerification;
    return !!run && typeof run.verification_id === 'string' && typeof run.state === 'string' && run.network === this.bootstrapApi.network && !!run.checks && !!run.caller_inputs;
  }

  private classify(err: any): BootstrapVerifyFailure {
    const httpStatus = typeof err?.status === 'number' ? err.status : null;
    const stage = typeof err?.error?.stage === 'string' ? err.error.stage : null;
    const message = err?.error?.error || loadFailureMessage(classifyLoadFailure(err));
    const kind: BootstrapVerifyFailure['kind'] = httpStatus === 404 ? 'not-found' : httpStatus !== null && httpStatus >= 500 ? 'unavailable' : httpStatus !== null && httpStatus >= 400 ? 'rejected' : 'other';
    return { kind, stage, httpStatus, message };
  }

  private apply(run: NodeBootstrapVerification): void {
    this.report = run;
    if (BOOTSTRAP_TERMINAL_VERIFICATION_STATES.includes(run.state)) {
      this.poll?.unsubscribe();this.poll=undefined;this.polling=false;
      return;
    }
    if (!this.poll) {
      this.startPolling(run.verification_id);
    }
  }

  private startPolling(verificationId: string): void {
    this.polling = true;
    this.polls = 0;
    this.pollExhausted = false;
    this.poll = timer(BOOTSTRAP_VERIFY_POLL_MS, BOOTSTRAP_VERIFY_POLL_MS)
      .pipe(
        take(BOOTSTRAP_VERIFY_MAX_POLLS),
        exhaustMap(() => { this.polls++; return this.bootstrapApi.getVerification$(verificationId); })
      )
      .subscribe({
        next: (run) => {
          if (this.isRun(run) && run.verification_id === verificationId) {
            this.apply(run);
          }
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.polling = false;
          this.poll = undefined;
          this.failure = this.classify(err);
          this.cdr.markForCheck();
        },
        complete: () => {
          if (this.polling) {
            this.polling = false;
            this.pollExhausted = true;
            this.poll = undefined;
            this.cdr.markForCheck();
          }
        },
      });
  }
}
