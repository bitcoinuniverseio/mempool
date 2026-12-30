import { Subscription } from 'rxjs';
import { FORMAL_PROOF_SAMPLE } from './formal-proof-sample';
import { LEAN_PROOF_SAMPLE } from './lean-proof-sample';
import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SimplicityApiService } from './simplicity.service';
import { SimplicityHeadComponent, SIMPLICITY_STYLES } from './simplicity-look';

const SAMPLE_MANIFESTS = [JSON.stringify(FORMAL_PROOF_SAMPLE, null, 2), JSON.stringify(LEAN_PROOF_SAMPLE, null, 2)];

@Component({
  selector: 'app-simplicity-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, SimplicityHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <app-simplicity-head heading="Check a proof" i18n-heading="@@mempool.sc-proof.check-a-proof"></app-simplicity-head>

      <section class="panel">
        <svg class="paper" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 14l2 2 4-5" /></svg>
        <h2>{{ isSample ? say.proofThat42Equals42 : say.yourProof }}</h2>
        <span class="u-sample-badge" *ngIf="isSample" i18n="@@mempool.swap.sample">Sample data</span>
        <div class="go">
          <button type="button" class="btn btn-primary" (click)="verifyProof()" [disabled]="verifying">{{ verifying ? say.checking : say.checkIt }}</button>
          <label class="btn btn-outline-secondary file"><ng-container i18n="@@mempool.off-check.open-a-file">Open a file</ng-container><input class="visually-hidden" type="file" accept=".json,application/json" (change)="openFile($event)"></label>
        </div>
        <p i18n="@@mempool.sc-proof.sent-to-our-server-leave-out-secre">Sent to our server. Leave out secrets.</p>
        <details>
          <summary i18n="@@mempool.sc-proof.paste-or-edit">Paste or edit</summary>
          <label for="simplicity-verify-manifest" i18n="@@mempool.sc-proof.proof-json">Proof (JSON)</label>
          <textarea id="simplicity-verify-manifest" class="code" rows="10" autocomplete="off" autocapitalize="off" spellcheck="false" [(ngModel)]="manifestInput" (ngModelChange)="edited()"></textarea>
          <div class="go more"><button type="button" class="btn btn-outline-secondary" (click)="loadSample()" i18n="@@mempool.sc-proof.program-example">Program example</button><button type="button" class="btn btn-outline-secondary" (click)="loadLeanSample()" i18n="@@mempool.sc-proof.lean-example">Lean example</button></div>
        </details>
      </section>

      <section class="panel" *ngIf="result" role="status">
        <ng-container *ngIf="answer === 'yes'"><div class="verdict good"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg></div><h2 i18n="@@mempool.sc-proof.the-proof-holds">The proof holds</h2><p i18n="@@mempool.sc-proof.it-covers-only-this-claim-not-the">It covers only this claim, not the safety of any coins.</p></ng-container>
        <ng-container *ngIf="answer === 'no'"><div class="verdict bad"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m8.500 8.500 7 7M15.500 8.500l-7 7" /></svg></div><h2 i18n="@@mempool.sc-proof.this-proof-was-not-accepted">This proof was not accepted</h2></ng-container>
        <ng-container *ngIf="answer === 'unknown'"><div class="verdict quiet"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M8 12h8" /></svg></div><h2 i18n="@@mempool.sc-proof.we-could-not-check-it">We could not check it</h2><p i18n="@@mempool.sc-proof.that-says-nothing-about-the-proof">That says nothing about the proof.</p></ng-container>
        <details *ngIf="result.message || result.program_cmr || result.statement">
          <summary i18n="@@mempool.common.details">Details</summary>
          <dl>
            <ng-container *ngIf="result.message"><dt i18n="@@mempool.sc-proof.answer">Answer</dt><dd>{{ result.message }}</dd></ng-container>
            <ng-container *ngIf="result.statement"><dt i18n="@@mempool.sc-proof.claim">Claim</dt><dd>{{ result.statement }}</dd></ng-container>
            <ng-container *ngIf="result.program_cmr"><dt i18n="@@mempool.sc-proof.program-fingerprint-cmr">Program fingerprint (CMR)</dt><dd>{{ result.program_cmr }}</dd></ng-container>
            <ng-container *ngIf="result.proof_system"><dt i18n="@@mempool.sc-one.kind-of-proof">Kind of proof</dt><dd>{{ result.proof_system }}</dd></ng-container>
            <ng-container *ngIf="result.kernel_revision"><dt i18n="@@mempool.sc-proof.checked-with">Checked with</dt><dd>{{ result.kernel_revision }}</dd><dt i18n="@@mempool.sc-proof.lean-file-sha-256">Lean file (SHA-256)</dt><dd>{{ result.kernel_artifact_hash }}</dd></ng-container>
          </dl>
        </details>
      </section>
    </div>
  `,
  styles: [SIMPLICITY_STYLES, `
    .paper { fill: none; height: 88px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.4; width: 88px; }
    .file { margin: 0; position: relative; width: auto; }
    .file:focus-within { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .more { margin-top: 12px; }
  `],
})
export class SimplicityVerifyComponent implements OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    proofThat42Equals42: $localize`:@@mempool.sc-proof.proof-that-42-equals-42:Proof that 42 equals 42`,
    yourProof: $localize`:@@mempool.sc-proof.your-proof:Your proof`,
    checking: $localize`:@@mempool.common.checking:Checking…`,
    checkIt: $localize`:@@mempool.sc-proof.check-it:Check it`,
  };
  manifestInput = '';
  verifying = false;
  result: any = null;
  private generation = 0;
  private request: Subscription | null = null;
  constructor(private simplicityApi: SimplicityApiService, private cdr: ChangeDetectorRef) { this.loadSample(); }
  /** True while the editor still holds one of the bundled examples, so its results read as sample output. */
  get isSample(): boolean { return SAMPLE_MANIFESTS.includes(this.manifestInput); }
  /** Only a checker that ran and refused is a "no". No checker, no kernel or no answer is not a verdict. */
  get answer(): 'yes' | 'no' | 'unknown' {
    if (this.result?.verified === true) { return 'yes'; }
    return this.result?.verified === false && this.result.proof_state === 'proof_failed' && !this.result.unanswered ? 'no' : 'unknown';
  }
  async openFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement, file = input.files?.[0];
    input.value = '';
    if (!file) { return; }
    this.edited(); const generation = this.generation;
    const text = file.size > 40000 ? '' : await file.text().catch(() => '');
    if (generation !== this.generation) { return; }
    this.manifestInput = text; this.verifyProof(); this.cdr.markForCheck();
  }
  edited(): void { this.generation++; this.request?.unsubscribe(); this.request = null; this.verifying = false; this.result = null; }
  loadSample(): void { this.edited(); this.manifestInput = JSON.stringify(FORMAL_PROOF_SAMPLE, null, 2); }
  loadLeanSample(): void { this.edited(); this.manifestInput = JSON.stringify(LEAN_PROOF_SAMPLE, null, 2); }
  verifyProof(): void {
    this.edited(); const generation = this.generation; this.verifying = true;
    let pkg: unknown;
    try { if (this.manifestInput.length > 40000) throw new Error(); pkg = JSON.parse(this.manifestInput); }
    catch { this.verifying = false; this.result = { verified: false, proof_state: 'proof_failed', unanswered: true, message: $localize`:@@mempool.sc-proof.could-not-read-this-json:Could not read this JSON.` }; return; }
    this.request = this.simplicityApi.verifyFormalProof$(pkg).subscribe({
      next: (res) => { if (generation !== this.generation) return; this.result = res; this.verifying = false; this.cdr.markForCheck(); },
      error: (err) => { if (generation !== this.generation) return; this.verifying = false; this.result = { verified: false, proof_state: err.error?.stage || 'proof_failed', unanswered: true, message: err.error?.error || $localize`:@@mempool.common.off:Not available right now.` }; this.cdr.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.edited(); }
}
