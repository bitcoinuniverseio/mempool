import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SwapsApiService, SwapRecoveryPlan } from './swaps.service';
import { publicSwapPackage, checkRecoveryArtifact } from './swaps-package';
import { refundStatus, SwapStatus } from './swap-status';
import { BOLTZ_RESCUE, SwapHeadComponent, SwapServicesComponent } from './swap-look';
import { SwapMarkComponent } from './swap-mark.component';
import { failureText } from '@app/universe/page-state/failure-text';

@Component({
  selector: 'app-swaps-recover', standalone: true, imports: [CommonModule, RouterModule, FormsModule, SwapHeadComponent, SwapServicesComponent, SwapMarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; gap: 12px; margin: 0 auto 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding: 20px 16px; }
    label { font-weight: 700; margin: 0 0 -6px; }
    .form-control { min-height: 48px; }
    form .btn { min-height: 52px; }
    .wrong { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); margin: 0 auto 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding: 12px 16px; }
    .first { margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); }
    .or { font-size: 1.35rem; font-weight: 700; margin: 28px auto 12px; max-width: clamp(720px, 63.0857vw, 972px); }
    .answer { display: grid; gap: 1rem; }
    .say, .pay { align-items: center; display: flex; gap: 1rem; }
    .say h2 { font-size: 1.5rem; font-weight: 700; margin: 0; }
    .say p { margin: 0; }
    .pay { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 1rem; }
    .pay div { display: grid; min-width: 0; }
    .pay strong { font-size: 1.5rem; }
    .pay span { overflow-wrap: anywhere; }
    .acts { display: flex; flex-wrap: wrap; gap: .5rem; }
    .acts .btn { flex: 1 1 8rem; min-height: 48px; display: inline-flex; align-items: center; justify-content: center; }
    summary { cursor: pointer; font-weight: 600; min-height: 44px; padding: .6rem 0; }
  `],
  template: `
    <div class="container-xl py-4">
      <app-swap-head heading="Get your money back" i18n-heading="@@mempool.swap.back"></app-swap-head>
      <app-swap-services class="first" [services]="[boltz]"></app-swap-services>
      <h2 class="or" i18n="@@mempool.swap.or-here">Or make it here</h2>
      <form class="card box" (ngSubmit)="generate()">
        <label for="swap-file" i18n="@@mempool.swap.public">Public swap details</label>
        <input id="swap-file" class="form-control" type="file" accept="application/json,.json" (change)="importFile($event)">
        <details [open]="pasteOpen" (toggle)="pasteOpen = $any($event.target).open"><summary i18n="@@mempool.swap.or-paste">Or paste it</summary>
          <label class="visually-hidden" for="swap-package" i18n="@@mempool.swap.swap-details">Swap details</label>
          <textarea id="swap-package" class="form-control font-monospace" rows="5" name="package" [(ngModel)]="raw" (ngModelChange)="reset()" maxlength="16384" spellcheck="false" autocomplete="off" placeholder="Never paste a seed, key or secret" i18n-placeholder="@@mempool.swap.never"></textarea>
        </details>
        <label for="swap-destination" i18n="@@mempool.swap.send-to">Send it to</label>
        <input id="swap-destination" class="form-control" name="destination" placeholder="Your bitcoin address" i18n-placeholder="@@mempool.swap.your-address" [(ngModel)]="destination" (ngModelChange)="reset()" required autocomplete="off" spellcheck="false">
        <label for="swap-fee" i18n="@@mempool.swap.fee-sats">Network fee in sats</label>
        <input id="swap-fee" class="form-control" type="number" inputmode="numeric" name="fee" [(ngModel)]="fee" (ngModelChange)="reset()" min="1" step="1" required>
        <button class="btn btn-primary" type="submit" [disabled]="loading || !raw || !destination || !fee">{{ loading ? checking : make }}</button>
        <details *ngIf="api.network !== 'mainnet'" open><summary i18n="@@mempool.swap.test">Test network</summary>
          <label class="visually-hidden" for="swap-network" i18n="@@mempool.swap.network">Network</label>
          <select id="swap-network" class="form-control" name="network" [ngModel]="api.network" (ngModelChange)="changeNetwork($event)">
            <option value="mainnet">Mainnet</option><option value="signet">Signet</option><option value="testnet">Testnet</option><option value="testnet4">Testnet4</option><option value="regtest">Regtest</option>
          </select>
        </details>
      </form>
      <div *ngIf="error" class="wrong" role="alert">{{ error }}</div>
      <section *ngIf="plan && status as say" class="card box answer" aria-live="polite">
        <div class="say"><app-swap-mark [mark]="say.mark" /><div><h2>{{ say.title }}</h2><p>{{ say.text }}</p></div></div>
        <ng-container *ngIf="plan.unsigned_recovery_psbt && decoded">
          <div class="pay"><img src="/resources/universe/chains/bitcoin.svg" alt="Bitcoin" width="48" height="48"><div><strong>{{ plan.recoverable_value_sats | number }} sats</strong><span i18n="@@mempool.swap.to">to {{ destination.trim() }}</span><span i18n="@@mempool.swap.fee-is">Network fee {{ plan.estimated_miner_fee_sats | number }} sats</span></div></div>
          <div class="acts"><button class="btn btn-primary" type="button" (click)="download()" i18n="@@mempool.swap.save">Save refund</button><button class="btn btn-outline-primary" type="button" (click)="copy()" i18n="@@mempool.common.copy">Copy</button><a class="btn btn-outline-secondary" [routerLink]="api.path('/tools/psbt')" i18n="@@mempool.swap.look">Look inside</a></div>
          <p class="mb-0" *ngIf="copyStatus" role="status">{{ copyStatus }}</p>
        </ng-container>
        <details><summary i18n="@@mempool.common.details">Details</summary>
          <p *ngFor="let note of plan.notes">{{ note }}</p>
          <p *ngIf="plan.source_context" class="text-break" i18n="@@mempool.swap.checked-at">Checked at block {{ plan.source_context.block_height | number }}, {{ plan.source_context.block_hash }}</p>
          <ng-container *ngIf="plan.unsigned_recovery_psbt && decoded"><label for="swap-psbt" i18n="@@mempool.swap.psbt">Refund (PSBT)</label><textarea id="swap-psbt" class="form-control font-monospace" rows="5" readonly [value]="plan.unsigned_recovery_psbt"></textarea></ng-container>
        </details>
      </section>
    </div>
  `,
})
export class SwapsRecoverComponent implements OnInit, OnDestroy {
  readonly boltz = BOLTZ_RESCUE;
  readonly checking = $localize`:@@mempool.swap.checking:Checking…`;
  readonly make = $localize`:@@mempool.swap.make:Make my refund`;
  pasteOpen = false;
  raw = ''; destination = ''; fee: number | null = null; loading = false; error = ''; decoded = false; copyStatus = '';
  plan: SwapRecoveryPlan | null = null;
  private request?: Subscription;
  private networkSub?: Subscription;
  private revision = 0;
  constructor(public api: SwapsApiService, private cdr: ChangeDetectorRef, private router: Router) {}
  ngOnInit(): void { this.networkSub = this.api.network$.subscribe(() => this.reset()); }
  get status(): SwapStatus | null { return this.plan && refundStatus(this.plan); }
  reset(): void { this.revision++; this.request?.unsubscribe(); this.loading = false; this.plan = null; this.error = ''; this.decoded = false; this.copyStatus = ''; this.cdr.markForCheck(); }
  changeNetwork(network: string): void { this.reset(); this.router.navigateByUrl((network === 'mainnet' ? '' : '/' + network) + '/swaps/recover'); }
  async importFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.reset();
    if (file.size > 16384) { this.error = $localize`:@@mempool.swap.e-big:File is too large.`; return; }
    const revision = this.revision;
    try {
      const raw = await file.text();
      if (revision === this.revision) { this.raw = raw; this.pasteOpen = true; }
    } catch {
      if (revision === this.revision) this.error = $localize`:@@mempool.swap.e-read:Could not read the file. Paste the details instead.`;
    }
    this.cdr.markForCheck();
  }
  generate(): void {
    this.reset();
    const network = this.api.network;
    let pkg: Record<string, any>;
    try {
      pkg = { ...publicSwapPackage(this.raw, network), destination_address: this.destination.trim(), fee_sats: this.fee };
      if (!Number.isSafeInteger(this.fee) || this.fee! < 1) throw new Error($localize`:@@mempool.swap.e-fee:Enter a network fee of at least 1 sat.`);
    } catch (err) { this.error = err instanceof Error ? err.message : $localize`:@@mempool.swap.e-not:These are not swap details.`; return; }
    this.loading = true;
    this.request = this.api.recover$(pkg, network).subscribe({
      next: ({ recovery_plan }) => {
        if (this.api.network !== network) return;
        this.loading = false;
        try {
          if (recovery_plan.unsigned_recovery_psbt) { checkRecoveryArtifact(recovery_plan, pkg, network); this.decoded = true; }
          this.plan = recovery_plan;
        } catch { this.error = $localize`:@@mempool.swap.e-match:Do not sign this refund. It does not match your swap.`; }
        this.cdr.markForCheck();
      },
      error: err => { this.loading = false; this.error = failureText(err, $localize`:@@mempool.swap.e-refused:These swap details were refused. Copy them again from your swap app.`); this.cdr.markForCheck(); },
    });
  }
  async copy(): Promise<void> {
    if (!this.plan?.unsigned_recovery_psbt || !this.decoded) return;
    try { await navigator.clipboard.writeText(this.plan.unsigned_recovery_psbt); this.copyStatus = $localize`:@@mempool.swap.copied:Copied.`; }
    catch { this.copyStatus = $localize`:@@mempool.swap.e-copy:Could not copy. Use Save refund instead.`; }
    this.cdr.markForCheck();
  }
  download(): void {
    if (!this.plan?.unsigned_recovery_psbt || !this.decoded) return;
    const bytes = Uint8Array.from(atob(this.plan.unsigned_recovery_psbt), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const link = document.createElement('a'); link.href = url; link.download = 'unsigned-swap-refund.psbt'; link.click(); URL.revokeObjectURL(url);
  }
  ngOnDestroy(): void { this.revision++; this.request?.unsubscribe(); this.networkSub?.unsubscribe(); }
}
