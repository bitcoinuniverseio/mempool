import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SwapsApiService, SwapRecoveryPlan } from './swaps.service';
import { publicSwapPackage, checkRecoveryArtifact } from './swaps-package';
import { refundStatus, SwapStatus } from './swap-status';
import { SwapMarkComponent } from './swap-mark.component';
import { failureText } from '@app/universe/page-state/failure-text';

@Component({
  selector: 'app-swaps-recover', standalone: true, imports: [CommonModule, RouterModule, FormsModule, SwapMarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .text-muted { color: var(--u-text-muted) !important; }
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
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <h1>Get a refund</h1>
        <p class="text-muted">Build a refund if a swap fails.</p>
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle" aria-label="Swap tools">
          <a class="nav-link" [routerLink]="api.path('/swaps')">Overview</a>
          <a class="nav-link" [routerLink]="api.path('/swaps/submarine')">Submarine</a>
          <a class="nav-link" [routerLink]="api.path('/swaps/reverse')">Reverse</a>
          <a class="nav-link" [routerLink]="api.path('/swaps/chain')">Chain</a>
          <a class="nav-link" [routerLink]="api.path('/swaps/providers')">Providers</a>
          <a class="nav-link" [routerLink]="api.path('/swaps/inspect')">Check</a>
          <a class="nav-link active" [routerLink]="api.path('/swaps/recover')">Recover</a>
          <a class="nav-link" [routerLink]="api.path('/swaps/simulate')">Refund time</a>
        </nav>
      </header>
      <form class="card p-4 bg-body-tertiary border" (ngSubmit)="generate()">
        <p class="text-muted small">For Boltz swaps. Never paste seeds, keys, invoices or preimages.</p>
        <label for="swap-network">Network</label>
        <select id="swap-network" class="form-control mb-3" name="network" [ngModel]="api.network" (ngModelChange)="changeNetwork($event)">
          <option value="mainnet">Mainnet</option><option value="signet">Signet</option><option value="testnet">Testnet</option><option value="testnet4">Testnet4</option><option value="regtest">Regtest</option>
        </select>
        <label for="swap-package">Swap details</label>
        <textarea id="swap-package" class="form-control font-monospace mb-2" rows="9" name="package" [(ngModel)]="raw" (ngModelChange)="reset()" maxlength="16384" required spellcheck="false" autocomplete="off" aria-describedby="swap-fields"></textarea>
        <p id="swap-fields" class="small text-muted">From your swap service.</p>
        <label for="swap-file">Or upload the file</label>
        <input id="swap-file" class="form-control mb-3" type="file" accept="application/json,.json" (change)="importFile($event)">
        <label for="swap-destination">Send refund to</label>
        <input id="swap-destination" class="form-control mb-3" name="destination" [(ngModel)]="destination" (ngModelChange)="reset()" required autocomplete="off">
        <label for="swap-fee">Network fee (sats)</label>
        <input id="swap-fee" class="form-control mb-3" type="number" name="fee" [(ngModel)]="fee" (ngModelChange)="reset()" min="1" step="1" required>
        <button class="btn btn-primary align-self-start" type="submit" [disabled]="loading || !raw || !destination || !fee">{{ loading ? 'Loading…' : 'Build refund' }}</button>
      </form>
      <div *ngIf="error" class="alert alert-danger mt-3" role="alert">{{ error }}</div>
      <section *ngIf="plan && status as say" class="card p-4 mt-3 answer" aria-live="polite">
        <div class="say"><app-swap-mark [mark]="say.mark" /><div><h2>{{ say.title }}</h2><p>{{ say.text }}</p></div></div>
        <ng-container *ngIf="plan.unsigned_recovery_psbt && decoded">
          <div class="pay"><img src="/resources/universe/chains/bitcoin.svg" alt="Bitcoin" width="48" height="48"><div><strong>{{ plan.recoverable_value_sats | number }} sats</strong><span>to {{ destination.trim() }}</span><span>Network fee {{ plan.estimated_miner_fee_sats | number }} sats</span></div></div>
          <div class="acts"><button class="btn btn-primary" type="button" (click)="download()">Save refund</button><button class="btn btn-outline-primary" type="button" (click)="copy()">Copy</button><a class="btn btn-outline-secondary" [routerLink]="api.path('/tools/psbt')">Look inside</a></div>
          <p class="mb-0" *ngIf="copyStatus" role="status">{{ copyStatus }}</p>
        </ng-container>
        <details><summary>Details</summary>
          <p *ngFor="let note of plan.notes">{{ note }}</p>
          <p *ngIf="plan.source_context" class="text-break">Checked at block {{ plan.source_context.block_height | number }}, {{ plan.source_context.block_hash }}</p>
          <ng-container *ngIf="plan.unsigned_recovery_psbt && decoded"><label for="swap-psbt">Refund (PSBT)</label><textarea id="swap-psbt" class="form-control font-monospace" rows="5" readonly [value]="plan.unsigned_recovery_psbt"></textarea></ng-container>
        </details>
      </section>
    </div>
  `,
})
export class SwapsRecoverComponent implements OnInit, OnDestroy {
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
    if (file.size > 16384) { this.error = 'File is too large.'; return; }
    const revision = this.revision;
    try {
      const raw = await file.text();
      if (revision === this.revision) this.raw = raw;
    } catch {
      if (revision === this.revision) this.error = 'Could not read the file. Paste the details instead.';
    }
    this.cdr.markForCheck();
  }
  generate(): void {
    this.reset();
    const network = this.api.network;
    let pkg: Record<string, any>;
    try {
      pkg = { ...publicSwapPackage(this.raw, network), destination_address: this.destination.trim(), fee_sats: this.fee };
      if (!Number.isSafeInteger(this.fee) || this.fee! < 1) throw new Error('Enter a network fee of at least 1 sat.');
    } catch (err) { this.error = err instanceof Error ? err.message : 'These are not swap details.'; return; }
    this.loading = true;
    this.request = this.api.recover$(pkg, network).subscribe({
      next: ({ recovery_plan }) => {
        if (this.api.network !== network) return;
        this.loading = false;
        try {
          if (recovery_plan.unsigned_recovery_psbt) { checkRecoveryArtifact(recovery_plan, pkg, network); this.decoded = true; }
          this.plan = recovery_plan;
        } catch { this.error = 'Do not sign this refund. It does not match your swap.'; }
        this.cdr.markForCheck();
      },
      error: err => { this.loading = false; this.error = failureText(err, 'These swap details were refused. Copy them again from your swap app.'); this.cdr.markForCheck(); },
    });
  }
  async copy(): Promise<void> {
    if (!this.plan?.unsigned_recovery_psbt || !this.decoded) return;
    try { await navigator.clipboard.writeText(this.plan.unsigned_recovery_psbt); this.copyStatus = 'Copied.'; }
    catch { this.copyStatus = 'Could not copy. Use Save refund instead.'; }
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
