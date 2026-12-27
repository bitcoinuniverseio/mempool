import { Component, OnInit, OnDestroy, Inject, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { ReservesApiService, VerificationResult } from './reserves.service';
import { RESERVES_STYLES, ReservesHeadComponent, btc } from './reserves-look';

const MAX_FILE = 1_000_000;

@Component({
  selector: 'app-reserves-verify',
  standalone: true,
  imports: [CommonModule, FormsModule, ReservesHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-reserves-head heading="Check a proof" i18n-heading="@@mempool.reserves.check"></app-reserves-head>
      <div class="picks" role="group" aria-label="What to check" i18n-aria-label="@@mempool.reserves.what">
        <button type="button" class="pick" [attr.aria-pressed]="proofType === 'merkle'" (click)="setProofType('merkle')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 8h8M8 12h3M13 14l2 2 3.500-4" /></svg><span i18n="@@mempool.reserves.q-list">My balance is on the list</span>
        </button>
        <button type="button" class="pick" [attr.aria-pressed]="proofType === 'bip127'" (click)="setProofType('bip127')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4.500" /><path d="m11.500 11.500 8-8M16 7l3 3" /></svg><span i18n="@@mempool.reserves.q-hold">They hold the coins</span>
        </button>
      </div>

      <form class="panel" (ngSubmit)="verify()">
        <ng-container *ngIf="proofType === 'merkle'">
          <div class="field">
            <label for="proof-json" i18n="@@mempool.reserves.from-co">Proof from the company</label>
            <textarea id="proof-json" name="proof" rows="7" class="form-control" spellcheck="false" placeholder="Paste it, or choose the file" i18n-placeholder="@@mempool.reserves.ph" [ngModel]="proofJson" (ngModelChange)="editProof($event)"></textarea>
          </div>
          <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.silent.sample">Sample data</span>
        </ng-container>
        <ng-container *ngIf="proofType === 'bip127'">
          <div class="field">
            <label for="proof-message" i18n="@@mempool.reserves.message">Message they signed</label>
            <input id="proof-message" name="message" class="form-control" autocomplete="off" [ngModel]="message" (ngModelChange)="editMessage($event)">
          </div>
          <div class="field">
            <label for="proof-transaction" i18n="@@mempool.reserves.signed-proof">Signed proof</label>
            <textarea id="proof-transaction" name="transaction" rows="5" class="form-control" spellcheck="false" [ngModel]="transaction" (ngModelChange)="editTransaction($event)"></textarea>
          </div>
        </ng-container>
        <div class="go">
          <button type="submit" class="btn btn-primary" [disabled]="verifying || !ready">{{ verifying ? words.busy : words.check }}</button>
          <button type="button" class="btn btn-outline-primary" (click)="file.click()" i18n="@@mempool.stamp.choose">Choose a file</button>
          <button *ngIf="proofType === 'merkle' && !isSample" type="button" class="btn btn-outline-primary" (click)="loadSample()" i18n="@@mempool.silent.try">Try an example</button>
        </div>
        <input #file type="file" class="visually-hidden" tabindex="-1" aria-hidden="true" accept=".json,.txt,application/json,text/plain" (change)="read(file)">
        <p class="lock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2.500" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg><span i18n="@@mempool.reserves.server">Our server checks it. No payment is sent.</span></p>
      </form>

      <section *ngIf="error" class="panel" role="alert"><p><b>{{ error }}</b></p></section>
      <section *ngIf="result" class="panel" aria-live="polite">
        <span *ngIf="isSample" class="u-sample-badge" i18n="@@mempool.silent.sample">Sample data</span>
        <h2>{{ headline }}</h2>
        <ul class="checks">
          <ng-container *ngIf="result.proof_type === 'merkle_inclusion'">
            <li [class.good]="result.inclusion_verified" [class.bad]="!result.inclusion_verified">{{ result.inclusion_verified ? words.isOn : words.notOn }}</li>
            <li [class.good]="result.authenticated_root">{{ result.authenticated_root ? words.signed : words.unsigned }}</li>
          </ng-container>
          <ng-container *ngIf="result.proof_type === 'bip127'">
            <li [class.good]="result.verified" [class.bad]="!result.verified">{{ result.verified ? words.holds : words.fails }}</li>
            <li *ngIf="result.verified" i18n="@@mempool.reserves.who">Who signed is not confirmed</li>
          </ng-container>
          <li i18n="@@mempool.reserves.everyone">Enough for everyone? Not proven</li>
        </ul>
        <details *ngIf="result.scope || result.errors?.length || result.warnings?.length || result.attestation_digest">
          <summary i18n="@@mempool.common.details">Details</summary>
          <p *ngFor="let message of result.errors">{{ message }}</p>
          <p *ngFor="let warning of result.warnings">{{ warning }}</p>
          <p *ngIf="result.scope">{{ result.scope }}</p>
          <code *ngIf="result.attestation_digest">{{ result.attestation_digest }}</code>
        </details>
      </section>
    </div>
  `,
  styles: [RESERVES_STYLES, `
    .picks { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); }
    .pick { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; font-weight: 600; gap: 8px; min-height: 96px; padding: 14px 10px; text-align: center; }
    .pick[aria-pressed=true] { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .pick:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    svg { fill: none; flex: none; height: 32px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.800; width: 32px; }
    .pick svg { color: var(--u-brand); }
    .field { display: grid; gap: 8px; text-align: left; width: 100%; }
    label { font-weight: 700; margin: 0; }
    input.form-control { min-height: 48px; }
    .go { display: flex; flex-wrap: wrap; gap: 12px; width: 100%; }
    .go .btn { flex: 1 1 10rem; }
    .lock { align-items: center; color: var(--u-text-secondary); display: flex; gap: 8px; }
    .lock svg { height: 22px; width: 22px; }
  `],
})
export class ReservesVerifyComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    isOn: $localize`:@@mempool.reserves.is-on:Your balance is on the list`,
    notOn: $localize`:@@mempool.reserves.not-on:This balance does not match the list`,
    signed: $localize`:@@mempool.reserves.list-signed:The company signed the list`,
    unsigned: $localize`:@@mempool.reserves.list-unsigned:Company not confirmed`,
    holds: $localize`:@@mempool.reserves.signer-holds:The signer holds these coins now`,
    fails: $localize`:@@mempool.reserves.fails:This proof does not check out`,
    busy: $localize`:@@mempool.real.busy:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  proofType: 'bip127' | 'merkle' = 'merkle';
  proofJson = '';
  message = '';
  transaction = '';
  verifying = false;
  result: VerificationResult | null = null;
  error: string | null = null;
  private revision = 0;
  private pending?: Subscription;
  private network?: Subscription;

  constructor(
    @Inject(ReservesApiService) private api: ReservesApiService,
    @Inject(ChangeDetectorRef) private cd: ChangeDetectorRef,
    @Inject(StateService) private state: StateService,
  ) {}

  ngOnInit(): void { this.network = this.state.networkChanged$.subscribe(() => this.clear()); }
  ngOnDestroy(): void { this.clear(); this.network?.unsubscribe(); }

  /** Any change drops the old answer, so it can never sit beside a proof it was not about. */
  clear(): void {
    this.revision++; this.pending?.unsubscribe(); this.result = null; this.error = null; this.verifying = false; this.cd.markForCheck();
  }
  editProof(value: string): void { this.clear(); this.proofJson = value; }
  editMessage(value: string): void { this.clear(); this.message = value; }
  editTransaction(value: string): void { this.clear(); this.transaction = value; }
  setProofType(type: 'bip127' | 'merkle'): void { this.clear(); this.proofType = type; }

  get ready(): boolean { return this.proofType === 'merkle' ? !!this.proofJson.trim() : !!this.message && !!this.transaction.trim(); }
  get isSample(): boolean { return this.proofType === 'merkle' && this.proofJson.trim() === SAMPLE; }
  loadSample(): void { this.clear(); this.proofType = 'merkle'; this.proofJson = SAMPLE; }

  /** Only what was proven. An amount is named only when the check that covers it passed. */
  get headline(): string {
    const r = this.result;
    if (r?.proof_type === 'bip127') { return r.verified ? $localize`:@@mempool.reserves.held:${btc(r.total_verified_sats)}:INTERPOLATION: held` : $localize`:@@mempool.reserves.not-confirmed:Not confirmed`; }
    return r?.inclusion_verified ? $localize`:@@mempool.reserves.sats-on:${(r.included_liability_sats ?? 0).toLocaleString('en-US')}:INTERPOLATION: sats on the list` : $localize`:@@mempool.reserves.not-confirmed:Not confirmed`;
  }

  async read(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0]; input.value = '';
    if (!file) { return; }
    this.clear(); const revision = this.revision;
    if (file.size > MAX_FILE) { this.error = $localize`:@@mempool.reserves.too-big:This file is too big for a proof.`; return; }
    const text = await file.text().catch(() => null);
    if (revision !== this.revision) { return; }
    if (text === null) { this.error = $localize`:@@mempool.reserves.unread:We could not read this file.`; } else { this.take(text); }
    this.cd.markForCheck();
  }

  /** A file can hold either kind of proof, so the page picks the right one. */
  take(text: string): void {
    this.clear();
    let value: any = null;
    try { value = JSON.parse(text); } catch { /* not JSON: a bare signed proof, or a mistake the check will name */ }
    if (typeof value?.transaction_hex === 'string') { this.proofType = 'bip127'; this.message = String(value.expected_message ?? ''); this.transaction = value.transaction_hex; }
    else if (!value && this.proofType === 'bip127') { this.transaction = text.trim(); }
    else { this.proofType = 'merkle'; this.proofJson = text.trim(); }
  }

  verify(): void {
    this.clear();
    let merkle: any;
    if (this.proofType === 'merkle') {
      try { merkle = JSON.parse(this.proofJson); } catch { merkle = null; }
      if (!merkle || typeof merkle !== 'object') { this.error = $localize`:@@mempool.reserves.no-proof:This does not look like a proof. Paste all of it.`; return; }
    }
    const revision = this.revision; this.verifying = true;
    this.pending = this.api.verifyProof(this.proofType === 'bip127'
      ? { proof_type: 'bip127', bip127_proof: { expected_message: this.message, transaction_hex: this.transaction.trim().toLowerCase() } }
      : { proof_type: 'merkle_inclusion', merkle_proof: merkle }).subscribe({
      next: value => { if (revision !== this.revision) { return; } this.result = value; this.verifying = false; this.cd.markForCheck(); },
      error: () => { if (revision !== this.revision) { return; } this.error = $localize`:@@mempool.reserves.no-check:We could not check it. Try again.`; this.verifying = false; this.cd.markForCheck(); },
    });
  }
}

/** A list with one made-up customer. */
const SAMPLE = JSON.stringify({ scheme: 'universe-liability-sha256-v1', leaf: { account_id: 'example-account', nonce: '00'.repeat(16), liability_sats: 1000 }, merkle_root: '4722cfd8a94ac803d74c18b00d4e9903269db7ec3234ab859bdf49ca0a948faf', path: [], index: 0 }, null, 2);
