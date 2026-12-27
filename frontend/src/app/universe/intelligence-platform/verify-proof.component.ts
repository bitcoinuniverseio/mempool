import { Component, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { StateService } from '@app/services/state.service';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { Subscription } from 'rxjs';
import { EXAMPLE_MESSAGE, EXAMPLE_PAYMENT, formatOf, paymentIn, splitSigned, squaresFor } from './signed-message';

@Component({
  selector: 'app-verify-proof', standalone: true, imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl proof">
      <h1 i18n="@@mempool.real.title">Is it real?</h1>
      <div class="modes" role="group" aria-label="What to check" i18n-aria-label="@@mempool.real.what">
        <button type="button" [attr.aria-pressed]="mode === 'payment'" (click)="mode = 'payment'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9" /></svg><span i18n="@@mempool.real.payment">A payment</span></button>
        <button type="button" [attr.aria-pressed]="mode === 'message'" (click)="mode = 'message'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M6 15.500 16 5.500l3 3-10 10H6z" /></svg><span i18n="@@mempool.real.signed">A signed message</span></button>
      </div>

      <ng-container *ngIf="mode === 'payment'">
        <section class="card">
          <label for="spvTxid" i18n="@@mempool.real.id">Payment ID or link</label>
          <input id="spvTxid" autocomplete="off" spellcheck="false" [ngModel]="spvTxid" (ngModelChange)="txidTyped($event)">
          <span *ngIf="isPaymentExample" class="u-sample-badge" i18n="@@mempool.will-it.sample">Sample data</span>
          <div class="go">
            <button type="button" class="btn btn-primary" [disabled]="loadingSpv || !spvTxid.trim()" (click)="findPayment()">{{ loadingSpv ? say.busy : say.check }}</button>
            <button type="button" class="btn btn-outline-secondary" *ngIf="!spvTxid" (click)="paymentExample()" i18n="@@mempool.will-it.try">Try an example</button>
            <button type="button" class="btn btn-outline-secondary" *ngIf="spvTxid" (click)="resetSpv()" i18n="@@mempool.common.clear">Clear</button>
          </div>
          <details>
            <summary i18n="@@mempool.real.saved">I have a saved proof</summary>
            <label for="spvProofHex" i18n="@@mempool.real.proof">Proof</label>
            <textarea id="spvProofHex" rows="3" spellcheck="false" [(ngModel)]="spvProofHex" (ngModelChange)="invalidateSpv()"></textarea>
            <button type="button" class="btn btn-outline-secondary" [disabled]="loadingSpv || !spvTxid.trim() || !spvProofHex.trim()" (click)="checkSaved()" i18n="@@mempool.real.check-proof">Check proof</button>
          </details>
        </section>
        <section class="card verdict" *ngIf="spvNote || spvError" role="status">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path *ngIf="spvNote === 'waiting'" d="M12 6.500V12l3.500 2" /><path *ngIf="spvNote !== 'waiting'" d="M12 7v6M12 16.500v.500" /></svg>
          <div *ngIf="spvNote === 'waiting'"><h2 i18n="@@mempool.real.not-yet">Not in a block yet</h2><p i18n="@@mempool.real.waiting">It is still waiting.</p></div>
          <div *ngIf="spvNote === 'missing'"><h2 i18n="@@mempool.real.none">No such payment</h2><p i18n="@@mempool.real.check-id">Check the ID and the network.</p></div>
          <div *ngIf="spvError"><h2 i18n="@@mempool.real.could-not">Could not check it</h2><p>{{ spvError }}</p></div>
        </section>
        <section class="card" *ngIf="spvResult as result" aria-live="polite">
          <div class="verdict" [class.yes]="result.is_valid" [class.no]="!result.is_valid">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="result.is_valid ? 'm7.500 12.500 3 3 6-7' : 'm8.500 8.500 7 7M15.500 8.500l-7 7'" /></svg>
            <div *ngIf="result.is_valid"><h2 i18n="@@mempool.real.in-block">In this block</h2><p>{{ result.confirmations === 1 ? say.newest : (result.confirmations - 1 | number) + ' ' + (result.confirmations === 2 ? say.onTopOne : say.onTop) }}</p></div>
            <div *ngIf="!result.is_valid"><h2 i18n="@@mempool.real.invalid">Not valid</h2><p i18n="@@mempool.real.proof-no">This proof does not match the payment.</p></div>
          </div>
          <ng-container *ngIf="result.is_valid">
            <figure *ngIf="squares as map">
              <div class="squares" aria-hidden="true"><i *ngFor="let square of map.squares" [class.lit]="square === map.lit"></i></div>
              <figcaption><a [routerLink]="['/block' | relativeUrl, result.block_hash]"><img src="/resources/universe/chains/bitcoin.svg" width="24" height="24" alt=""><span i18n="@@mempool.next-block.height">Block {{ result.block_height | number }}</span></a><span i18n="@@mempool.real.place">Payment {{ result.tx_index + 1 | number }} of {{ result.transaction_count | number }}</span></figcaption>
            </figure>
            <div class="go"><a class="btn btn-outline-secondary" [routerLink]="['/tx' | relativeUrl, result.txid]" i18n="@@mempool.real.open">Open payment</a><button type="button" class="btn btn-outline-secondary" (click)="save()" i18n="@@mempool.real.save">Save proof</button></div>
          </ng-container>
          <details><summary i18n="@@mempool.common.details">Details</summary><p *ngIf="result.nonzero_flag_padding" i18n="@@mempool.real.bits">The proof has unused bits set. They are ignored.</p><p>{{ result.verification_scope }}</p><pre tabindex="0">{{ result | json }}</pre></details>
        </section>
      </ng-container>

      <ng-container *ngIf="mode === 'message'">
        <section class="card">
          <label for="sigMessage" i18n="@@mempool.real.message">Message</label><textarea id="sigMessage" rows="3" [ngModel]="sigMessage" (ngModelChange)="messageTyped($event)" placeholder="Or paste everything here" i18n-placeholder="@@mempool.real.paste-all"></textarea>
          <label for="sigAddress" i18n="@@mempool.real.address">Address</label><input id="sigAddress" autocomplete="off" spellcheck="false" [(ngModel)]="sigAddress" (ngModelChange)="invalidateSig()">
          <label for="sigPayload" i18n="@@mempool.real.signature">Signature</label><textarea id="sigPayload" rows="2" spellcheck="false" [(ngModel)]="sigPayload" (ngModelChange)="invalidateSig()"></textarea>
          <span *ngIf="isMessageExample" class="u-sample-badge" i18n="@@mempool.will-it.sample">Sample data</span>
          <div class="go">
            <button type="button" class="btn btn-primary" [disabled]="loadingSig || !sigAddress.trim() || !sigPayload.trim()" (click)="verifySig()">{{ loadingSig ? say.busy : say.check }}</button>
            <button type="button" class="btn btn-outline-secondary" *ngIf="!sigAddress && !sigPayload && !sigMessage" (click)="messageExample()" i18n="@@mempool.will-it.try">Try an example</button>
            <button type="button" class="btn btn-outline-secondary" *ngIf="sigAddress || sigPayload || sigMessage" (click)="resetSig()" i18n="@@mempool.common.clear">Clear</button>
          </div>
        </section>
        <section class="card verdict" *ngIf="sigError" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="M12 7v6M12 16.500v.500" /></svg><div><h2 i18n="@@mempool.real.could-not">Could not check it</h2><p>{{ sigError }}</p></div></section>
        <section class="card" *ngIf="sigResult as result" role="status">
          <div class="verdict" [class.yes]="result.is_valid" [class.no]="!result.is_valid">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path [attr.d]="result.is_valid ? 'm7.500 12.500 3 3 6-7' : 'm8.500 8.500 7 7M15.500 8.500l-7 7'" /></svg>
            <div><h2>{{ result.is_valid ? say.signedIt : say.noMatch }}</h2><p>{{ result.is_valid ? say.unchanged : say.different }}</p></div>
          </div>
          <div class="signed" *ngIf="result.is_valid">
            <blockquote>{{ result.message || say.empty }}</blockquote>
            <a [routerLink]="['/address' | relativeUrl, result.address]"><img src="/resources/universe/chains/bitcoin.svg" width="24" height="24" alt=""><span>{{ result.address }}</span></a>
          </div>
          <div class="go" *ngIf="!result.is_valid && hasLooseSpace"><button type="button" class="btn btn-outline-secondary" (click)="trimMessage()" i18n="@@mempool.real.no-space">Try without the extra space</button></div>
          <details><summary i18n="@@mempool.common.details">Details</summary><p>{{ result.verification_scope }}</p><p *ngIf="result.error">{{ result.error }}</p></details>
        </section>
      </ng-container>
    </div>`,
  styles: [`
    .proof { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(760px, 66.5905vw, 1026px); padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0 0 1rem; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { margin: 0; overflow-wrap: anywhere; }
    svg { fill: none; flex: none; height: 48px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 48px; }
    .modes { display: grid; gap: 0.75rem; grid-template-columns: 1fr 1fr; margin-bottom: 1rem; }
    .modes button { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; flex-direction: column; font-weight: 600; gap: 8px; justify-content: center; min-height: 116px; padding: 12px 8px; }
    .modes button[aria-pressed=true] { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    label { display: block; font-weight: 600; margin: 0 0 4px; }
    input, textarea { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; margin-bottom: 1rem; min-height: 48px; padding: 8px 12px; width: 100%; }
    ::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .go { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem; }
    .btn { align-items: center; display: inline-flex; flex: 1 1 10rem; justify-content: center; margin: 0; min-height: 48px; }
    button:focus-visible, a:focus-visible, input:focus-visible, textarea:focus-visible, summary:focus-visible, pre:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    summary { align-items: center; cursor: pointer; display: inline-flex; margin-top: 0.75rem; min-height: 44px; text-decoration: underline; }
    pre { background: var(--u-surface-inset); border-radius: var(--u-radius-sm); color: var(--u-text-primary); margin: 0.75rem 0 0; max-height: 20rem; overflow: auto; padding: 12px; }
    .verdict { align-items: center; display: flex; gap: 1rem; }
    .verdict svg { stroke: var(--u-text-secondary); }
    .verdict.yes svg { stroke: var(--u-state-proven); }
    .verdict.no svg { stroke: var(--u-state-unavailable); }
    figure { margin: 1.25rem 0 0; }
    .squares { border: 2px solid var(--u-border-strong); border-radius: var(--u-radius-sm); display: grid; gap: 3px; grid-template-columns: repeat(16, 1fr); padding: 6px; }
    .squares i { aspect-ratio: 2; background: var(--u-surface-inset); border-radius: 2px; }
    .squares i.lit { background: var(--u-brand); outline: 2px solid var(--u-text-primary); }
    figcaption { align-items: center; display: flex; flex-wrap: wrap; gap: 0 1rem; justify-content: space-between; }
    figcaption a, .signed a { align-items: center; color: inherit; display: inline-flex; font-weight: 600; gap: 8px; min-height: 44px; text-decoration: underline; }
    .signed { border-left: 4px solid var(--u-state-proven); margin-top: 1.25rem; padding-left: 1rem; }
    .signed span { min-width: 0; overflow-wrap: anywhere; }
    blockquote { font-size: 1.25rem; margin: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
  `],
})
export class VerifyProofComponent implements OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    busy: $localize`:@@mempool.real.busy:Checking…`, check: $localize`:@@mempool.common.check:Check`, newest: $localize`:@@mempool.real.newest:The newest block.`,
    onTopOne: $localize`:@@mempool.real.on-top-one:block on top since.`, onTop: $localize`:@@mempool.real.on-top:blocks on top since.`,
    signedIt: $localize`:@@mempool.real.signed-it:This address signed it`, noMatch: $localize`:@@mempool.real.no-match:It does not match`,
    unchanged: $localize`:@@mempool.real.unchanged:Not a letter has changed.`, different: $localize`:@@mempool.real.different:The message, address or signature is different.`,
    empty: $localize`:@@mempool.real.empty:(empty message)`,
  };
  mode: 'payment' | 'message' = 'payment';
  spvNote: 'waiting' | 'missing' | null = null;
  squares: ReturnType<typeof squaresFor> = null;
  spvTxid = ''; spvBlockHash = ''; spvProofHex = ''; spvResult: any = null; spvError: string | null = null; loadingSpv = false;
  sigAddress = ''; sigMessage = ''; sigPayload = ''; sigResult: any = null; sigError: string | null = null; loadingSig = false;
  private spvAttempt = 0; private sigAttempt = 0; private destroyed = false;
  private spvPending?: Subscription; private sigPending?: Subscription; private networkSubscription: Subscription;
  constructor(private http: HttpClient, private state: StateService, private cdr: ChangeDetectorRef) {
    this.networkSubscription = state.networkChanged$.subscribe(() => { this.invalidateSpv(); this.invalidateSig(); this.cdr.markForCheck(); });
  }
  get isPaymentExample(): boolean { return this.spvTxid === EXAMPLE_PAYMENT; }
  get isMessageExample(): boolean { return this.sigAddress === EXAMPLE_MESSAGE.address && this.sigMessage === EXAMPLE_MESSAGE.message && this.sigPayload === EXAMPLE_MESSAGE.signature; }
  get hasLooseSpace(): boolean { return this.sigMessage !== this.sigMessage.trim(); }

  /** A whole ID or link needs no button press. */
  txidTyped(text: string): void {
    if (text === this.spvTxid) return;
    this.invalidateSpv();
    this.spvBlockHash = '';
    this.spvTxid = paymentIn(text) ?? text;
    if (paymentIn(text) && !this.spvProofHex.trim()) this.findPayment();
  }
  paymentExample(): void { this.spvProofHex = ''; this.txidTyped(EXAMPLE_PAYMENT); }
  checkSaved(): void { this.spvBlockHash = ''; this.verifySpv(); }

  /** Finds the block by itself, then asks for the proof. */
  findPayment(): void {
    if (this.destroyed) return;
    this.invalidateSpv();
    const txid = paymentIn(this.spvTxid), attempt = this.spvAttempt, network = this.network();
    if (!txid) { this.spvError = $localize`:@@mempool.real.id-long:A payment ID has 64 letters and numbers.`; return; }
    this.spvTxid = txid; this.loadingSpv = true;
    const current = () => !this.destroyed && attempt === this.spvAttempt && network === this.network() && txid === this.spvTxid;
    this.spvPending = this.http.get<any>(this.prefix() + '/api/tx/' + txid + '/status').subscribe({
      next: status => { if (!current()) return;
        if (status?.confirmed === true && typeof status.block_hash === 'string') { this.spvBlockHash = status.block_hash; this.generateSpv(); }
        else { this.loadingSpv = false; if (status?.confirmed === false) this.spvNote = 'waiting'; else this.spvError = $localize`:@@mempool.common.off:Not available right now.`; }
        this.cdr.markForCheck();
      }, error: error => { if (!current()) return; this.loadingSpv = false; if (error?.status === 404) this.spvNote = 'missing'; else this.spvError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); },
    });
  }

  save(): void {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([this.spvResult.proof_hex], { type: 'text/plain' }));
    link.download = 'payment-proof-' + this.spvResult.txid.slice(0, 8) + '.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  messageTyped(text: string): void {
    // The field reports itself again once the parts are filled in.
    if (text === this.sigMessage) return;
    this.invalidateSig();
    const parts = splitSigned(text);
    if (!parts) { this.sigMessage = text; return; }
    this.sigMessage = parts.message; this.sigAddress = parts.address; this.sigPayload = parts.signature;
    this.verifySig();
  }
  messageExample(): void { this.sigMessage = EXAMPLE_MESSAGE.message; this.sigAddress = EXAMPLE_MESSAGE.address; this.sigPayload = EXAMPLE_MESSAGE.signature; this.verifySig(); }
  trimMessage(): void { this.sigMessage = this.sigMessage.trim(); this.verifySig(); }

  private network(): string { return this.state.network || this.state.env.ROOT_NETWORK || 'mainnet'; }
  private prefix(): string { return this.state.network && this.state.network !== this.state.env.ROOT_NETWORK ? '/' + this.state.network : ''; }
  private url(operation: string): string { return this.prefix() + '/api/v1/intelligence/verification/' + operation; }
  invalidateSpv(): void { this.spvAttempt++; this.spvPending?.unsubscribe(); this.spvPending = undefined; this.spvResult = null; this.squares = null; this.spvNote = null; this.spvError = null; this.loadingSpv = false; }
  invalidateSig(): void { this.sigAttempt++; this.sigPending?.unsubscribe(); this.sigPending = undefined; this.sigResult = null; this.sigError = null; this.loadingSig = false; }
  resetSpv(): void { this.invalidateSpv(); this.spvTxid = ''; this.spvBlockHash = ''; this.spvProofHex = ''; }
  resetSig(): void { this.invalidateSig(); this.sigAddress = ''; this.sigMessage = ''; this.sigPayload = ''; }
  generateSpv(): void { this.runSpv(false); }
  verifySpv(): void { this.runSpv(true); }
  private runSpv(raw: boolean): void {
    if (this.destroyed) return;
    this.invalidateSpv();
    const txid = this.spvTxid.trim(), block = this.spvBlockHash.trim(), bytes = this.spvProofHex.trim(), network = this.network(), attempt = this.spvAttempt;
    if (!/^[0-9a-f]{64}$/.test(txid) || ((!raw || block) && !/^[0-9a-f]{64}$/.test(block)) || raw && (!bytes || bytes.length > 1200000)) { this.spvError = $localize`:@@mempool.real.enter:Enter a lowercase transaction ID, block hash and proof.`; return; }
    this.loadingSpv = true;
    const current = () => !this.destroyed && attempt === this.spvAttempt && network === this.network() && txid === this.spvTxid.trim() && block === this.spvBlockHash.trim() && bytes === this.spvProofHex.trim();
    this.spvPending = this.http.post<any>(this.url(raw ? 'verify-spv' : 'spv-proof'), { txid, ...(block ? { block_hash: block } : {}), network, ...(raw ? { proof_hex: bytes } : {}) }).subscribe({
      next: result => { if (!current()) return;
        if (result?.network !== network || typeof result.is_valid !== 'boolean' || result.is_verified !== result.is_valid || result.is_valid && (result.txid !== txid || block && result.block_hash !== block || result.source?.network !== network || result.verification_status !== 'valid' || !Number.isSafeInteger(result.tx_index) || !Number.isSafeInteger(result.block_height) || typeof result.proof_hex !== 'string' || raw && result.proof_hex !== bytes.toLowerCase())) this.spvError = 'The response was inconsistent. Try again.';
        else { this.spvResult = result; this.squares = result.is_valid ? squaresFor(result.tx_index, result.transaction_count) : null; }
        this.loadingSpv = false; this.cdr.markForCheck();
      }, error: () => { if (!current()) return; this.spvError = $localize`:@@mempool.common.off:Not available right now.`; this.loadingSpv = false; this.cdr.markForCheck(); },
    });
  }
  verifySig(): void {
    if (this.destroyed) return;
    this.invalidateSig();
    const address = this.sigAddress.trim(), message = this.sigMessage, signature = this.sigPayload.trim(), format = formatOf(this.sigPayload), network = this.network(), attempt = this.sigAttempt;
    if (!address || !signature) return;
    this.loadingSig = true;
    const current = () => !this.destroyed && attempt === this.sigAttempt && network === this.network() && address === this.sigAddress.trim() && message === this.sigMessage && signature === this.sigPayload.trim();
    this.sigPending = this.http.post<any>(this.url('verify-signature'), { address, message, signature, format, network }).subscribe({
      next: result => { if (!current()) return; if (typeof result?.is_valid !== 'boolean' || result.address !== address || result.message !== message || result.signature !== signature || result.format !== format) this.sigError = 'The response was inconsistent. Try again.'; else this.sigResult = result; this.loadingSig = false; this.cdr.markForCheck(); },
      error: () => { if (!current()) return; this.sigError = $localize`:@@mempool.common.off:Not available right now.`; this.loadingSig = false; this.cdr.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.destroyed = true; this.invalidateSpv(); this.invalidateSig(); this.networkSubscription.unsubscribe(); }
}
