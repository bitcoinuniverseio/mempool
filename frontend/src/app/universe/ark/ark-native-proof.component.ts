import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, finalize } from 'rxjs';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { StateService } from '@app/services/state.service';
import { UniverseApiService } from '../universe-api.service';
import { ArkOperator } from '../universe.types';
import { formatAtomicAmount } from '../universe-evidence';
import { ArkNativeProofVerdict, ArkNativeProofInput, ArkNativeObservation, readArkProof, readArkSource, readArkVerdict } from './ark-native-view';

@Component({
  selector: 'app-ark-native-proof', standalone: true, imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" *ngIf="available || text || verdict">
      <h2 i18n="@@mempool.ark-proof.check-an-ark-proof">Check an Ark proof</h2>
      <p i18n="@@mempool.ark-proof.paste-a-proof-file-to-check-it-was">Paste a proof file to check it was signed into a round.</p>
      <label for="ark-native-proof-json" i18n="@@mempool.ark-proof.proof-file-json">Proof file (JSON)</label>
      <textarea id="ark-native-proof-json" class="form-control" rows="8" [ngModel]="text" (ngModelChange)="edit($event)"
        [ngModelOptions]="{standalone:true}" placeholder="universe-ark-native-proof-v1"></textarea>
      <p class="text-muted" i18n="@@mempool.ark-proof.never-paste-private-keys">Never paste private keys.</p>
      <button class="btn btn-primary" (click)="verify()" [disabled]="pending || !text.trim() || !available" i18n="@@mempool.ark-proof.check-proof">Check proof</button>
      <button class="btn btn-outline-secondary" (click)="clear()" [disabled]="!text && !pending && !verdict && !error" i18n="@@mempool.ark-proof.clear-proof">Clear proof</button>
      <p *ngIf="!available" i18n="@@mempool.common.off">Not available right now.</p>
      <p *ngIf="pending" role="status" aria-live="polite" i18n="@@mempool.common.checking">Checking…</p>
      <p *ngIf="error" class="alert alert-warning" role="alert">{{ error }}</p>
      <ng-container *ngIf="verdict">
        <h3>{{ verdict.valid === true ? say.proofVerified : verdict.valid === false ? say.proofNotValid : say.off }}</h3>
        <p *ngIf="verdict.error" role="alert">{{ verdict.error }}</p>
        <p>Exit on your own: Unknown. Full protocol check: Unknown.</p>
        <p>{{ verdict.scope }}</p>
        <p class="mono">Submitted package SHA-256: {{ packageDigest }}</p>
        <ng-container *ngIf="verdict.evidence as evidence">
          <p class="mono">Batch: {{ evidence.batchOutpoint }}. VTXO: {{ evidence.vtxoOutpoint }}.</p>
          <p>Observed amount: {{ formatAtomicAmount(evidence.amountAtomic,8) }} BTC ({{ evidence.amountAtomic }} sats).</p>
          <p>Observed expiry: {{ evidence.expiryUnixSeconds }} Unix seconds. Exit not checked.</p>
          <p class="mono">Provider: {{ verdict.source?.profile?.providerId }}. Source profile: {{ verdict.source?.profileSha256 }}.</p>
          <p class="mono">Observed checkpoint: {{ verdict.source?.anchor?.height }} / {{ verdict.source?.anchor?.hash }} at {{ verdict.source?.observedAt }}.</p>
          <p *ngFor="let digest of evidence.nativePsbtSha256; index as i" class="mono">Original signed PSBT {{ i + 1 }} SHA-256: {{ digest }}</p>
        </ng-container>
      </ng-container>
    </section>`,
  styles: [`
    .panel { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-md); color: var(--u-text-primary); margin-bottom: 1rem; padding: 1.25rem; }
    h2 { font-size: 1.1rem; font-weight: 700; }
    h3 { font-size: 1.1rem; font-weight: 700; margin-top: 16px; }
    p { overflow-wrap: anywhere; }
    .btn { margin: 0 8px 8px 0; min-height: 48px; }
  `],
})
export class ArkNativeProofComponent implements OnInit, OnChanges, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    proofVerified: $localize`:@@mempool.ark-proof.proof-verified:Proof verified`,
    proofNotValid: $localize`:@@mempool.ark-proof.proof-not-valid:Proof not valid`,
    off: $localize`:@@mempool.common.off:Not available right now.`,
  };
  @Input() operators: ArkOperator[] = [];
  text = ''; pending = false; error: string | null = null; verdict: ArkNativeProofVerdict | null = null; packageDigest = '';
  protected readonly formatAtomicAmount = formatAtomicAmount;
  private readonly api = inject(UniverseApiService);
  private readonly state = inject(StateService);
  private readonly cd = inject(ChangeDetectorRef);
  private active = new Subscription(); private networkSubscription = new Subscription();
  private revision = 0; private destroyed = false;
  get network(): string {return this.state.network || this.state.env.ROOT_NETWORK || 'mainnet';}
  get available(): boolean {return this.network === 'signet' && this.operators.some(operator => {
    try {return readArkSource(operator.source, this.network).profile.providerId === operator.id;} catch {return false;}
  });}
  ngOnInit(): void {this.networkSubscription = this.state.networkChanged$.subscribe(() => this.clear());}
  ngOnChanges(): void {this.invalidate();}
  private invalidate(): void {this.revision++; this.active.unsubscribe(); this.pending = false; this.error = null; this.verdict = null; this.packageDigest = ''; this.cd.markForCheck();}
  edit(text: string): void {this.invalidate(); this.text = text;}
  clear(): void {this.invalidate(); this.text = '';}
  verify(): void {
    if (this.destroyed || this.pending) {return;}
    let request: ArkNativeProofInput, selected: ArkNativeObservation;
    try {
      request = readArkProof(this.text, this.network);
      const provider = this.operators.find(operator => operator.id === request.providerId);
      selected = readArkSource(provider?.source, this.network);
      if (selected.profile.providerId !== request.providerId) {throw Error('Select a proof from the observed provider.');}
    } catch (error) {this.verdict = null; this.error = error instanceof Error ? error.message : 'Invalid native proof input.'; this.cd.markForCheck(); return;}
    const revision = ++this.revision;
    this.verdict = null; this.error = null; this.pending = true;
    this.packageDigest = bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(request))));
    const accept = (value: unknown): void => {
      if (this.destroyed || revision !== this.revision) {return;}
      try {this.verdict = readArkVerdict(value, request, selected);}
      catch (error) {this.error = error instanceof Error ? error.message : 'Native proof response could not be validated.';}
      this.cd.markForCheck();
    };
    this.active = this.api.verifyArkNativeProof$(request).pipe(finalize(() => {
      if (!this.destroyed && revision === this.revision) {this.pending = false; this.cd.markForCheck();}
    })).subscribe({next: accept, error: error => {
      if (this.destroyed || revision !== this.revision) {return;}
      if (error?.error?.schema === 'universe-ark-native-proof-verdict-v1') {accept(error.error);}
      else {this.error = 'Not available right now. Try again.'; this.cd.markForCheck();}
    }});
  }
  ngOnDestroy(): void {this.destroyed = true; this.invalidate(); this.networkSubscription.unsubscribe();}
}
