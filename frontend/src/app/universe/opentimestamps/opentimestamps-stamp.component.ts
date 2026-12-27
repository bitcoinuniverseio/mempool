import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { distinctUntilChanged } from 'rxjs/operators';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { OpenTimestampsApiService, TimestampStampResult, TimestampUpgradeResult } from './opentimestamps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const DIGEST = /^[0-9a-f]{64}$/i;

/**
 * Stamp a digest.
 *
 * The file, if one is chosen, is hashed in the browser and never uploaded;
 * only its SHA-256 goes to the allowlisted calendars, through this
 * deployment's own record store. A stamp is a calendar's promise. The
 * Bitcoin attestation exists only after the calendar has anchored, which is
 * why the result shows "pending" until the reader asks for the attestation
 * and the owned Bitcoin reader confirms it.
 */
@Component({
  selector: 'app-opentimestamps-stamp',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  template: `
    <div class="container-xl stamp">
      <div class="top"><h1 i18n="@@mempool.stamp.stamp-file">Stamp a file</h1><a [routerLink]="'/tools/timestamp' | relativeUrl" i18n="@@mempool.stamp.all-tools">All timestamp tools</a></div>

      <section class="card" *ngIf="closed">
        <div class="verdict"><img src="/resources/universe/brands/opentimestamps.png" width="64" height="64" alt=""><div><h2 i18n="@@mempool.stamp.not-open">Not open here yet</h2><p i18n="@@mempool.stamp.free">You can stamp for free at OpenTimestamps.</p></div></div>
        <div class="go"><a class="btn btn-primary" href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer"><span i18n="@@mempool.stamp.open-ots">Open OpenTimestamps</span><span class="visually-hidden" i18n="@@mempool.stamp.new-tab"> (opens a new tab)</span></a><a class="btn btn-outline-secondary" [routerLink]="'/tools/timestamp/verify' | relativeUrl" i18n="@@mempool.stamp.check-ts">Check a timestamp</a></div>
      </section>

      <section class="card drop" *ngIf="!closed && !stampResult" [class.over]="over" (dragover)="$event.preventDefault(); over = true" (dragleave)="over = false" (drop)="drop($event)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4" /></svg>
        <h2>{{ fileName || words.prove }}</h2>
        <p role="status">{{ hashing ? words.reading : fileName ? (fileSize | number) + ' bytes' : words.stays }}</p>
        <div class="go">
          <label class="btn btn-outline-primary">{{ fileName ? words.another : words.choose }}<input id="ots-file" class="visually-hidden" type="file" (change)="hashFile($event)" [disabled]="hashing || stamping"></label>
          <button type="button" class="btn btn-primary" (click)="stamp()" [disabled]="stamping || hashing || !digestValid">{{ stamping ? words.stamping : words.stamp }}</button>
        </div>
        <p class="hint" role="alert" *ngIf="loadError">{{ loadError }}</p>
        <details>
          <summary i18n="@@mempool.stamp.paste-hash">Paste a hash instead</summary>
          <label for="ots-digest"><span i18n="@@mempool.stamp.sha">SHA-256 hash</span><input id="ots-digest" [(ngModel)]="digest" (ngModelChange)="digestEdited()" autocomplete="off" autocapitalize="off" spellcheck="false" [attr.aria-invalid]="digest && !digestValid ? true : null"></label>
          <p *ngIf="digest && !digestValid" i18n="@@mempool.stamp.64">It has 64 letters and numbers.</p>
        </details>
      </section>

      <section class="card" *ngIf="stampResult" role="status" aria-live="polite">
        <div class="verdict" [class.verified]="upgrade?.verified">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="upgrade?.verified ? 'm7.500 12.500 3 3 6-7' : 'M12 6.500V12l3.500 2'" /></svg>
          <div><h2>{{ upgrade?.verified ? words.isIn : words.waits }}</h2><p>{{ upgrade?.verified ? words.existed + ' ' + (upgrade.verification?.earliest_proven_time_utc | date: 'd MMMM y': 'UTC') : words.hours }}</p></div>
        </div>
        <p class="hint" i18n="@@mempool.stamp.only-copy">Save the proof now. It is the only copy.</p>
        <div class="go">
          <a class="btn btn-primary" [href]="proofHref" [download]="proofFileName" i18n="@@mempool.stamp.save-proof">Save the proof</a>
          <button type="button" class="btn btn-outline-primary" *ngIf="!upgrade?.verified" (click)="checkAttestation()" [disabled]="upgrading">{{ upgrading ? words.busy : words.isBlock }}</button>
          <a class="btn btn-outline-primary" *ngIf="upgrade?.verified" [routerLink]="['/block' | relativeUrl, upgrade.verification?.bitcoin_block_hash]"><img src="/resources/universe/chains/bitcoin.svg" width="24" height="24" alt=""><span i18n="@@mempool.stamp.block-n">Block {{ upgrade.verification?.earliest_proven_block_height | number }}</span></a>
          <button type="button" class="btn btn-outline-secondary" (click)="another()" i18n="@@mempool.stamp.stamp-another">Stamp another</button>
        </div>
        <p class="hint" *ngIf="upgradeNote">{{ upgradeNote }}</p>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <dl>
            <dt i18n="@@mempool.stamp.file-hash">File hash</dt><dd>{{ digest }}</dd>
            <ng-container *ngFor="let calendar of calendarRows"><dt>{{ calendar.calendar_id }}</dt><dd>{{ calendarLabel(calendar.status) }}</dd></ng-container>
            <ng-container *ngIf="upgrade?.verified"><dt i18n="@@mempool.stamp.block-hash">Block hash</dt><dd>{{ upgrade.verification?.bitcoin_block_hash }}</dd></ng-container>
            <dt i18n="@@mempool.stamp.network">Network</dt><dd>{{ api.network }}</dd>
          </dl>
          <label for="ots-proof-out"><span i18n="@@mempool.stamp.as-text">Proof as text</span><textarea id="ots-proof-out" rows="4" readonly [value]="currentProof"></textarea></label>
          <button type="button" class="btn btn-outline-secondary" (click)="copyProof()">{{ copied ? words.copied : words.copy }}</button>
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
    .slot { align-items: center; border: 2px solid transparent; border-radius: var(--u-radius-md); display: flex; flex: 1 1 0; flex-direction: column; gap: 4px; max-width: 240px; min-width: 0; padding: 12px 8px; }
    .slot span { color: var(--u-text-secondary); max-width: 100%; overflow-wrap: anywhere; }
    .slot.full { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .slot.full span { color: var(--u-text-primary); }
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
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 0.5rem; overflow-wrap: anywhere; }
    .verdict img { border-radius: 14px; }
    .drop > svg { margin-bottom: .5rem; }
    .drop h2 { overflow-wrap: anywhere; }
    .btn img { margin-right: 8px; }
    .btn + .btn { margin-left: 0; }
  `],
})
export class OpenTimestampsStampComponent implements OnDestroy, OnInit {
  /** Words the template chooses between. */
  readonly words = {
    prove: $localize`:@@mempool.stamp.prove:Prove a file exists today`,
    reading: $localize`:@@mempool.stamp.reading:Reading…`,
    stays: $localize`:@@mempool.stamp.stays:It stays on this device.`,
    another: $localize`:@@mempool.stamp.another:Choose another`,
    choose: $localize`:@@mempool.stamp.choose:Choose a file`,
    stamping: $localize`:@@mempool.stamp.stamping:Stamping…`,
    stamp: $localize`:@@mempool.stamp.stamp-it:Stamp it`,
    isIn: $localize`:@@mempool.stamp.is-in:In Bitcoin`,
    waits: $localize`:@@mempool.stamp.waits:Stamped, waiting`,
    existed: $localize`:@@mempool.stamp.existed:It existed by`,
    hours: $localize`:@@mempool.stamp.hours:Usually in a block within hours.`,
    isBlock: $localize`:@@mempool.stamp.is-block:Is it in a block?`,
    copy: $localize`:@@mempool.stamp.copy-proof:Copy proof`,
    busy: $localize`:@@mempool.real.busy:Checking…`,
    copied: $localize`:@@mempool.common.copied:Copied`,
  };
  public digest = '';
  public fileName = '';
  public fileSize = 0;
  public hashing = false;
  public stamping = false;
  public upgrading = false;
  public copied = false;
  public stampResult: TimestampStampResult | null = null;
  public upgrade: TimestampUpgradeResult | null = null;
  public upgradeNote: string | null = null;
  public loadError: string | null = null;
  public over = false;
  /** True only when the server says it has no calendar to stamp with. */
  public closed = false;
  /** Bumped on every file choice or digest edit; a late hash result for an older input is dropped. */
  private selection = 0;
  private readonly networkSubscription: Subscription;
  private calendarSubscription?: Subscription;

  constructor(public api: OpenTimestampsApiService, private stateService: StateService) {
    // A result belongs to the network it was stamped on. A switch clears the
    // display; the proof the user downloaded is theirs and is unaffected.
    this.networkSubscription = this.stateService.networkChanged$.pipe(distinctUntilChanged()).subscribe(() => this.reset());
  }

  public ngOnInit(): void {
    this.calendarSubscription = this.api.getCalendars$().subscribe({ next: calendars => { this.closed = calendars.length === 0; }, error: () => { this.closed = false; } });
  }

  public drop(event: DragEvent): void {
    event.preventDefault();
    this.over = false;
    const file = event.dataTransfer?.files?.[0];
    if (file && !this.hashing && !this.stamping) { void this.take(file); }
  }

  public another(): void {
    this.digest = '';
    this.digestEdited();
  }

  public ngOnDestroy(): void {
    this.networkSubscription.unsubscribe();
    this.calendarSubscription?.unsubscribe();
  }

  public get digestValid(): boolean {
    return DIGEST.test(this.digest.trim());
  }

  public get currentProof(): string {
    return this.upgrade?.ots_proof_base64 ?? this.stampResult?.ots_proof_base64 ?? '';
  }

  public get proofHref(): string {
    return 'data:application/octet-stream;base64,' + this.currentProof;
  }

  public get proofFileName(): string {
    return (this.fileName || this.digest.slice(0, 16)) + '.ots';
  }

  /** Calendar rows from the upgrade when one ran, otherwise from the stamp. */
  public get calendarRows(): { calendar_id: string; status: 'pending' | 'upgraded' | 'verified' | 'unreachable' }[] {
    if (this.upgrade) {
      return this.upgrade.calendars.map(c => ({ calendar_id: c.calendar_id ?? c.calendar_url, status: c.status }));
    }
    return (this.stampResult?.calendars_contacted ?? []).map(c => ({ calendar_id: c.calendar_id, status: c.status }));
  }

  public calendarLabel(status: string): string {
    switch (status) {
      case 'verified': return $localize`:@@mempool.stamp.l-in:in a block`;
      case 'upgraded': return $localize`:@@mempool.stamp.l-answered:answered, not verified`;
      case 'pending': return $localize`:@@mempool.stamp.l-promised:promised`;
      default: return $localize`:@@mempool.stamp.l-silent:did not answer`;
    }
  }

  public reset(): void {
    this.stampResult = null;
    this.upgrade = null;
    this.upgradeNote = null;
    this.copied = false;
  }

  /** A digest the user typed belongs to no chosen file. */
  public digestEdited(): void {
    this.selection += 1;
    this.fileName = '';
    this.fileSize = 0;
    this.hashing = false;
    this.reset();
  }

  /**
   * The digest and the file it came from change together. Choosing a file
   * clears the previous digest before the hash starts, a failed hash leaves
   * no file and no digest, and a hash that finishes after a newer choice is
   * dropped, so the Stamp button can never send one file's digest under
   * another file's name.
   */
  public async hashFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) { await this.take(file); }
  }

  private async take(file: File): Promise<void> {
    const selection = ++this.selection;
    this.hashing = true;
    this.fileName = file.name;
    this.fileSize = file.size;
    this.digest = '';
    this.loadError = null;
    this.reset();
    try {
      const bytes = await file.arrayBuffer();
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      if (selection !== this.selection) return;
      this.digest = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
    } catch {
      if (selection !== this.selection) return;
      this.fileName = '';
      this.fileSize = 0;
      this.digest = '';
      this.loadError = $localize`:@@mempool.stamp.unread:This file could not be read. Choose it again.`;
    } finally {
      if (selection === this.selection) this.hashing = false;
    }
  }

  public stamp(): void {
    if (!this.digestValid) return;
    const digest = this.digest.trim().toLowerCase();
    const network = this.api.network;
    this.stamping = true;
    this.loadError = null;
    this.reset();
    // A digest that did not reach a calendar has not been stamped: the API
    // answers an error, never an invented proof, and this page shows that.
    // The request is bound to the network selected now; a switch while it is
    // in flight discards the answer instead of showing it under the new one.
    this.api.stampDigest$(digest).subscribe({
      next: res => {
        this.stamping = false;
        if (this.api.network !== network) return;
        this.stampResult = res;
      },
      error: err => {
        this.stamping = false;
        if (this.api.network !== network) return;
        this.stampResult = null;
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }

  public checkAttestation(): void {
    if (!this.currentProof) return;
    const network = this.api.network;
    this.upgrading = true;
    this.upgradeNote = null;
    this.api.upgradeProof$({ ots_proof: this.currentProof, digest: this.digest.trim().toLowerCase() }).subscribe({
      next: res => {
        this.upgrading = false;
        if (this.api.network !== network || !this.stampResult && !this.upgrade) return;
        this.upgrade = res;
        if (!res.verified) {
          this.upgradeNote = res.upgraded ? $localize`:@@mempool.stamp.not-verified:We got an answer, but it did not verify. Try again later.` : $localize`:@@mempool.stamp.not-in-yet:Not in a block yet. Try again later.`;
        }
      },
      error: err => {
        this.upgrading = false;
        if (this.api.network !== network) return;
        this.upgradeNote = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }

  public async copyProof(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.currentProof);
      this.copied = true;
      setTimeout(() => { this.copied = false; }, 2000);
    } catch {
      this.copied = false;
    }
  }
}
