import { Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { OpenTimestampsApiService, TimestampNetwork, TimestampVerificationResult, TimestampVerifyRequest } from './opentimestamps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { EXAMPLE, hashFile, hashOfProof, isProof, toBase64 } from './timestamp-file';

@Component({
  selector: 'app-opentimestamps-verify',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  template: `
    <div class="container-xl stamp">
      <div class="top"><h1 i18n="@@mempool.stamp.check-ts">Check a timestamp</h1><a [routerLink]="'/tools/timestamp' | relativeUrl" i18n="@@mempool.stamp.all-tools">All timestamp tools</a></div>

      <section class="card drop" [class.over]="over" (dragover)="$event.preventDefault(); over = true" (dragleave)="over = false" (drop)="drop($event)">
        <div class="pair">
          <div class="slot" [class.full]="fileName">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4" /></svg>
            <strong i18n="@@mempool.stamp.your-file">Your file</strong><span>{{ fileName || words.stays }}</span>
          </div>
          <span class="plus" aria-hidden="true">+</span>
          <div class="slot" [class.full]="proofBase64.trim()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 13c0-3-2-3.500-2-6a5 5 0 0 1 10 0c0 2.500-2 3-2 6M5 13h14v4H5zM6 20.500h12" /></svg>
            <strong i18n="@@mempool.stamp.its-proof">Its proof</strong><span>{{ proofName || (proofBase64.trim() ? words.pasted : words.ends) }}</span>
          </div>
        </div>
        <span *ngIf="isExample" class="u-sample-badge" i18n="@@mempool.silent.sample">Sample data</span>
        <div class="go">
          <label class="btn btn-primary">{{ verifying || reading ? words.busy : words.choose }}<input class="visually-hidden" type="file" multiple (change)="choose($event)" /></label>
          <button type="button" class="btn btn-outline-secondary" *ngIf="!proofBase64 && !fileName" (click)="example()" i18n="@@mempool.silent.try">Try an example</button>
          <button type="button" class="btn btn-outline-secondary" *ngIf="proofBase64 || fileName" (click)="reset()" i18n="@@mempool.common.clear">Clear</button>
        </div>
        <p class="hint" *ngIf="fileName && !proofBase64.trim()" role="status" i18n="@@mempool.stamp.now-add">Now add the .ots proof.</p>
        <p class="hint" *ngIf="fileError" role="alert">{{ fileError }}</p>
        <details>
          <summary i18n="@@mempool.stamp.paste">Paste instead</summary>
          <label for="ots-proof"><span i18n="@@mempool.stamp.p-base64">Proof (base64)</span><textarea id="ots-proof" rows="4" spellcheck="false" [(ngModel)]="proofBase64" (ngModelChange)="proofName = ''; clearVerification()"></textarea></label>
          <label for="ots-digest"><span i18n="@@mempool.stamp.p-hash">File hash (optional)</span><input id="ots-digest" autocomplete="off" spellcheck="false" [(ngModel)]="expectedDigest" (ngModelChange)="digestTyped()"></label>
          <button type="button" class="btn btn-outline-secondary" (click)="verifyProof()" [disabled]="verifying || !proofBase64.trim()" i18n="@@mempool.common.check">Check</button>
        </details>
      </section>

      <p class="card" role="alert" *ngIf="loadError && !verificationState">{{ loadError }}</p>

      <section class="card" *ngIf="verificationState as state" role="status" aria-live="polite">
        <div class="verdict" [ngClass]="state">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path *ngIf="state === 'verified'" d="m7.500 12.500 3 3 6-7" /><path *ngIf="state === 'pending'" d="M12 6.500V12l3.500 2" /><path *ngIf="state === 'invalid'" d="m8.500 8.500 7 7M15.500 8.500l-7 7" /><path *ngIf="state === 'unavailable'" d="M12 7v6M12 16.500v.500" /></svg>
          <div>
            <h2 *ngIf="state === 'verified'">{{ verificationResult.digest_matches === true ? words.existed : words.isFrom }} {{ verificationResult.earliest_proven_time_utc | date:'d MMMM y':'UTC' }}</h2>
            <h2 *ngIf="state !== 'verified'">{{ answer.title }}</h2>
            <p>{{ state === 'verified' ? (verificationResult.digest_matches === true ? words.same : words.add) : answer.text }}</p>
          </div>
        </div>
        <ol class="chain" *ngIf="state === 'verified'" aria-label="How it is proven" i18n-aria-label="@@mempool.stamp.how">
          <li><span>{{ fileName || words.file }}</span></li><li><span i18n="@@mempool.stamp.proof">Proof</span></li>
          <li><a [routerLink]="['/block' | relativeUrl, verificationResult.bitcoin_block_hash]"><img src="/resources/universe/chains/bitcoin.svg" width="24" height="24" alt=""><span i18n="@@mempool.stamp.block-n">Block {{ verificationResult.earliest_proven_block_height | number }}</span></a></li>
        </ol>
        <button type="button" class="btn btn-outline-secondary" *ngIf="state === 'unavailable'" (click)="verifyProof()" i18n="@@mempool.common.retry">Retry</button>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <p>{{ resultHeading }} <span *ngIf="state === 'verified'">(Confirmed)</span></p>
          <p *ngIf="loadError">{{ loadError }}</p>
          <ng-container *ngIf="verificationResult as result">
            <p *ngIf="state === 'verified'">{{ result.digest_matches === true ? words.matches : words.noHash }}</p>
            <p *ngFor="let line of result.notices.concat(result.errors)">{{ line }}</p>
            <dl>
              <ng-container *ngIf="state === 'verified'">
                <dt i18n="@@mempool.stamp.block">Block</dt><dd>{{ result.earliest_proven_block_height }}</dd>
                <dt i18n="@@mempool.stamp.block-hash">Block hash</dt><dd>{{ result.bitcoin_block_hash }}</dd>
                <dt i18n="@@mempool.stamp.block-time">Block time</dt><dd>{{ result.earliest_proven_time_utc }}</dd>
              </ng-container>
              <dt i18n="@@mempool.stamp.file-hash">File hash</dt><dd>{{ result.file_hash_algorithm }}: {{ result.file_digest }}</dd>
              <dt i18n="@@mempool.stamp.network">Network</dt><dd>{{ result.network }}, {{ result.operation_count }} step(s)</dd>
            </dl>
          </ng-container>
        </details>
      </section>
    </div>
  `,
  styles: [`
    .stamp { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    .top { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1.5rem; justify-content: space-between; margin-bottom: 1rem; }
    .top a { align-items: center; color: inherit; display: inline-flex; min-height: 44px; text-decoration: underline; }
    h1 { font-weight: 700; margin: 0; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .drop { border: 2px dashed var(--u-border-strong); text-align: center; }
    .drop.over { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .pair { align-items: stretch; display: flex; gap: 0.75rem; justify-content: center; margin: 0.75rem 0 1.25rem; }
    .slot { align-items: center; border: 2px solid transparent; border-radius: var(--u-radius-md); display: flex; flex: 1 1 0; flex-direction: column; gap: 4px; max-width: 240px; min-width: 0; padding: 12px 8px; }
    .slot span { color: var(--u-text-secondary); max-width: 100%; overflow-wrap: anywhere; }
    .slot.full { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .slot.full span { color: var(--u-text-primary); }
    .plus { align-self: center; font-size: 1.75rem; }
    svg { fill: none; flex: none; height: 56px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 56px; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; margin: 0; min-height: 48px; position: relative; }
    .btn:focus-within, .btn:focus-visible, textarea:focus-visible, input:focus-visible, summary:focus-visible, a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .hint { font-weight: 600; margin-top: 1rem; }
    details { text-align: left; }
    details p { margin: 0.25rem 0; overflow-wrap: anywhere; }
    summary { align-items: center; cursor: pointer; display: inline-flex; margin-top: 0.75rem; min-height: 44px; text-decoration: underline; }
    details label { display: flex; flex-direction: column; gap: 4px; margin: 0 0 1rem; }
    textarea, #ots-digest { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; padding: 8px 12px; width: 100%; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { stroke: var(--u-text-secondary); }
    .verdict.verified svg { stroke: var(--u-state-proven); }
    .verdict.invalid svg { stroke: var(--u-state-unavailable); }
    .chain { align-items: center; display: flex; flex-wrap: wrap; gap: 8px; list-style: none; margin: 1.25rem 0 0; padding: 0; }
    .chain li { align-items: center; display: flex; gap: 8px; min-width: 0; }
    .chain li + li::before { border-top: 3px dotted var(--u-state-proven); content: ''; width: 24px; }
    .chain span, .chain a { align-items: center; border: 1px solid var(--u-border-strong); border-radius: 999px; color: inherit; display: inline-flex; gap: 8px; min-height: 44px; overflow-wrap: anywhere; padding: 4px 16px; }
    .chain a { font-weight: 600; text-decoration: underline; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 0.5rem; overflow-wrap: anywhere; }
  `],
})
export class OpenTimestampsVerifyComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    stays: $localize`:@@mempool.stamp.stays-on:Stays on this device`,
    pasted: $localize`:@@mempool.stamp.pasted:Pasted`,
    ends: $localize`:@@mempool.stamp.ends:Ends in .ots`,
    choose: $localize`:@@mempool.stamp.choose-files:Choose files`,
    existed: $localize`:@@mempool.stamp.file-existed:Your file existed by`,
    isFrom: $localize`:@@mempool.stamp.is-from:This proof is from`,
    same: $localize`:@@mempool.stamp.same:And it has not changed since.`,
    add: $localize`:@@mempool.stamp.add:Add the file to check that it belongs to this proof.`,
    file: $localize`:@@mempool.stamp.w-file:File`,
    matches: $localize`:@@mempool.stamp.matches:Your file hash matches the proof.`,
    noHash: $localize`:@@mempool.stamp.no-hash:No file hash given, so the file was not checked.`,
    busy: $localize`:@@mempool.real.busy:Checking…`,
  };
  public proofBase64 = '';
  public expectedDigest = '';
  public verifying = false;
  public verificationResult: TimestampVerificationResult | null = null;
  public verificationState: 'verified' | 'pending' | 'invalid' | 'unavailable' | null = null;
  public loadError: string | null = null;
  public fileName = '';
  public proofName = '';
  public fileError = '';
  public over = false;
  public reading = false;
  private file: ArrayBuffer | null = null;
  private selection = 0;
  private verificationSubscription?: Subscription;
  private readonly networkSubscription: Subscription;

  constructor(private api: OpenTimestampsApiService, private stateService: StateService) {
    this.networkSubscription = this.stateService.networkChanged$.subscribe(() => this.clearVerification());
  }

  public get resultHeading(): string {
    if (this.verificationState === 'verified') { return $localize`:@@mempool.stamp.h-verified:Bitcoin anchoring verified`; }
    if (this.verificationState === 'pending') { return $localize`:@@mempool.stamp.h-pending:Pending calendar attestation`; }
    if (this.verificationState === 'invalid') { return this.verificationResult ? $localize`:@@mempool.stamp.h-failed:Proof verification failed` : $localize`:@@mempool.stamp.h-invalid:Invalid proof`; }
    return $localize`:@@mempool.stamp.h-off:Verification unavailable`;
  }

  public get isExample(): boolean { return this.proofBase64 === EXAMPLE.proof && this.expectedDigest === EXAMPLE.digest; }

  /** What to tell a person. The exact verdict stays in Details. */
  public get answer(): { title: string; text: string } {
    const status = this.verificationResult?.status;
    if (this.verificationState === 'pending') { return { title: $localize`:@@mempool.stamp.v-wait:Not in a block yet`, text: $localize`:@@mempool.stamp.v-wait2:The proof only has a receipt so far.` }; }
    if (status === 'file_mismatch') { return { title: $localize`:@@mempool.stamp.v-diff:This is a different file`, text: $localize`:@@mempool.stamp.v-diff2:It was changed, or the proof belongs to another file.` }; }
    if (status === 'network_mismatch') { return { title: $localize`:@@mempool.stamp.v-net:Wrong network`, text: $localize`:@@mempool.stamp.v-net2:This proof belongs to another Bitcoin network.` }; }
    if (this.verificationState === 'invalid') {
      return status ? { title: $localize`:@@mempool.stamp.v-bad:This proof is not valid`, text: $localize`:@@mempool.stamp.v-bad2:It does not match the Bitcoin block it names.` }
        : { title: $localize`:@@mempool.stamp.v-none:This is not a timestamp proof`, text: $localize`:@@mempool.stamp.v-none2:Choose the file that ends in .ots.` };
    }
    if (status?.startsWith('unsupported') || status === 'proof_incomplete') { return { title: $localize`:@@mempool.stamp.v-could-not:Could not check it`, text: $localize`:@@mempool.stamp.v-kind:We cannot read this kind of proof.` }; }
    return { title: $localize`:@@mempool.stamp.v-could-not:Could not check it`, text: $localize`:@@mempool.stamp.v-moment:Try again in a moment.` };
  }

  public choose(event: Event): void {
    const input = event.target as HTMLInputElement, files = Array.from(input.files ?? []);
    input.value = '';
    this.take(files);
  }

  public drop(event: DragEvent): void {
    event.preventDefault();
    this.over = false;
    this.take(Array.from(event.dataTransfer?.files ?? []));
  }

  /** Tells the proof from the file by its contents, in any order, then checks. */
  public async take(files: readonly File[]): Promise<void> {
    if (!files.length) { return; }
    const selection = ++this.selection;
    this.clearVerification();
    this.fileError = '';
    this.reading = true;
    try {
      for (const file of files.slice(0, 2)) {
        const bytes = await file.arrayBuffer();
        if (selection !== this.selection) { return; }
        const view = new Uint8Array(bytes);
        if (isProof(view)) {
          this.proofBase64 = toBase64(view); this.proofName = file.name;
        } else if (/\.ots$/i.test(file.name)) {
          this.fileError = file.name + ' is not a timestamp proof.';
          return;
        } else { this.file = bytes; this.fileName = file.name; this.expectedDigest = ''; }
      }
      if (!this.proofBase64.trim()) { return; }
      if (this.file) {
        const algorithm = hashOfProof(this.proofBase64);
        if (!algorithm) { this.fileError = $localize`:@@mempool.stamp.v-hash:This proof uses a hash we cannot make here. Paste the file hash instead.`; return; }
        const digest = await hashFile(this.file, algorithm);
        if (selection !== this.selection) { return; }
        this.expectedDigest = digest;
      }
      this.verifyProof();
    } catch {
      if (selection === this.selection) { this.fileError = $localize`:@@mempool.stamp.v-unread:That file could not be read. Choose it again.`; }
    } finally {
      if (selection === this.selection) { this.reading = false; }
    }
  }

  /** A typed hash replaces the chosen file. */
  public digestTyped(): void { this.selection++; this.reading = false; this.file = null; this.fileName = ''; this.clearVerification(); }

  public example(): void {
    this.reset();
    this.proofBase64 = EXAMPLE.proof; this.proofName = EXAMPLE.name + '.ots';
    this.expectedDigest = EXAMPLE.digest; this.fileName = EXAMPLE.name;
    this.verifyProof();
  }

  public reset(): void {
    this.selection++;
    this.reading = false;
    this.file = null;
    this.proofBase64 = this.proofName = this.fileName = this.expectedDigest = this.fileError = '';
    this.clearVerification();
  }

  public clearVerification(): void {
    this.verificationSubscription?.unsubscribe();
    this.verifying = false;
    this.verificationResult = null;
    this.verificationState = null;
    this.loadError = null;
  }

  public ngOnDestroy(): void {
    this.selection++;
    this.verificationSubscription?.unsubscribe();
    this.networkSubscription.unsubscribe();
  }

  public verifyProof(): void {
    this.clearVerification();
    if (!this.proofBase64.trim()) { return; }
    const digest = this.expectedDigest.trim().toLowerCase();
    if (digest && !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(digest)) {
      this.loadError = $localize`:@@mempool.stamp.v-hex:Enter a 40 or 64 character hexadecimal file hash.`;
      return;
    }
    const network = this.stateService.network || 'mainnet';
    if (!['mainnet', 'testnet', 'testnet4', 'signet', 'regtest'].includes(network)) {
      this.loadError = $localize`:@@mempool.stamp.v-pick:Pick a Bitcoin network first.`;
      return;
    }
    const request: TimestampVerifyRequest = { proof: this.proofBase64.trim(), network: network as TimestampNetwork, ...(digest ? { digest } : {}) };
    this.verifying = true;
    this.verificationSubscription = this.api.verifyProof$(request).subscribe({
      next: res => {
        this.verifying = false;
        if (!this.isConsistentResult(res, request)) {
          this.verificationState = 'unavailable';
          this.loadError = $localize`:@@mempool.stamp.v-off:Not available right now. No proof was verified.`;
          return;
        }
        this.verificationResult = res;
        this.verificationState = res.verified ? 'verified'
          : res.status === 'pending_calendar_attestation' ? 'pending'
          : ['bitcoin_attestation_invalid', 'file_mismatch', 'bitcoin_attestation_reorg', 'network_mismatch', 'conflicting_attestations'].includes(res.status)
            ? 'invalid' : 'unavailable';
      },
      error: err => {
        this.verificationResult = null;
        this.verificationState = err?.status === 400 && err?.error?.stage !== 'unsupported-operation' ? 'invalid' : 'unavailable';
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
        this.verifying = false;
      },
    });
  }

  private isConsistentResult(result: TimestampVerificationResult, request: TimestampVerifyRequest): boolean {
    const statuses = ['bitcoin_attestation_verified', 'pending_calendar_attestation', 'bitcoin_attestation_invalid',
      'file_mismatch', 'proof_incomplete', 'unsupported_operation', 'unsupported_attestation', 'calendar_unavailable',
      'network_mismatch', 'conflicting_attestations', 'bitcoin_attestation_reorg', 'digest_matches', 'proof_structure_valid'];
    const digestLength = ['sha1', 'ripemd160'].includes(result?.file_hash_algorithm) ? 40 : 64;
    if (!result || !statuses.includes(result.status) || typeof result.verified !== 'boolean'
      || ![null, true, false].includes(result.digest_matches)
      || !['mainnet', 'testnet', 'testnet4', 'signet', 'regtest'].includes(result.network)
      || (result.network !== request.network && result.status !== 'network_mismatch')
      || !['sha1', 'ripemd160', 'sha256', 'keccak256'].includes(result.file_hash_algorithm)
      || typeof result.file_digest !== 'string' || result.file_digest.length !== digestLength || !/^[0-9a-f]+$/i.test(result.file_digest)
      || !Number.isSafeInteger(result.operation_count) || result.operation_count < 0
      || !Array.isArray(result.notices) || !result.notices.every(value => typeof value === 'string')
      || !Array.isArray(result.errors) || !result.errors.every(value => typeof value === 'string')
      || !Array.isArray(result.calendar_attestations)) { return false; }
    if (result.verified !== (result.status === 'bitcoin_attestation_verified')) { return false; }
    if (!result.verified) { return true; }
    return result.errors.length === 0 && result.attestation_type === 'bitcoin'
      && Number.isSafeInteger(result.earliest_proven_block_height) && result.earliest_proven_block_height >= 0
      && typeof result.bitcoin_block_hash === 'string' && /^[0-9a-f]{64}$/i.test(result.bitcoin_block_hash)
      && typeof result.earliest_proven_time_utc === 'string' && Number.isFinite(Date.parse(result.earliest_proven_time_utc))
      && (request.digest ? result.digest_matches === true && result.file_digest.toLowerCase() === request.digest : result.digest_matches === null);
  }
}
