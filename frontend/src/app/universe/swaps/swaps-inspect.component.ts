import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { SwapsApiService } from './swaps.service';
import { publicSwapPackage } from './swaps-package';
import { CommonModule } from '@angular/common';
import { SwapHeadComponent } from './swap-look';
import { swapSteps } from './swap-status';
import { SwapMarkComponent } from './swap-mark.component';
import { failureText } from '@app/universe/page-state/failure-text';

@Component({
  selector: 'app-swaps-inspect',
  standalone: true,
  imports: [CommonModule, FormsModule, SwapHeadComponent, SwapMarkComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    .box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: block; margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(860px, 75.3524vw, 1161px); padding: 20px 16px; }
    label { font-weight: 700; }
    .btn { min-height: 52px; width: 100%; }
    .safe { margin: 0 0 12px; }
    .wrong { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); margin: 16px 0 0; padding: 12px 16px; }
    .steps { display: grid; gap: .75rem; list-style: none; margin: 1.5rem 0 1rem; padding: 0; }
    .steps li { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: flex; gap: 1rem; padding: 1rem; }
    .steps div { display: grid; min-width: 0; }
    .steps strong { font-size: 1.25rem; }
    .steps p { margin: 0; }
    @media (min-width: 992px) { .steps { grid-template-columns: repeat(3, 1fr); } }
    summary { cursor: pointer; font-weight: 600; min-height: 44px; padding: .6rem 0; }
  `],
  template: `
    <div class="container-xl py-4">
      <app-swap-head heading="Check a swap" i18n-heading="@@mempool.swap.i-title"></app-swap-head>

      <div class="card box">
        <div class="mb-3">
          <label for="inspect-package" i18n="@@mempool.swap.swap-details">Swap details</label><textarea id="inspect-package" [(ngModel)]="raw" (ngModelChange)="clear()" maxlength="16384" class="form-control font-monospace" rows="6" spellcheck="false" autocomplete="off" placeholder="Paste the public details of your swap" i18n-placeholder="@@mempool.swap.i-paste"></textarea>
        </div>
        <p class="safe" i18n="@@mempool.swap.i-never">Never paste a secret, seed or key.</p><button class="btn btn-primary" type="button" [disabled]="loading || !raw.trim()" (click)="verify()">{{ loading ? checking : check }}</button><p class="wrong" *ngIf="error" role="alert">{{ error }}</p><section *ngIf="result" aria-live="polite"><h2 class="visually-hidden" i18n="@@mempool.swap.i-result">Result</h2><ol class="steps"><li *ngFor="let step of steps"><app-swap-mark [mark]="step.mark" /><div><span *ngIf="step.name !== step.title">{{ step.name }}</span><strong>{{ step.title }}</strong><p>{{ step.text }}</p></div></li></ol><p class="mb-0" i18n="@@mempool.swap.i-lightning">Lightning payments cannot be checked here.</p><details><summary i18n="@@mempool.common.details">Details</summary><ng-container *ngFor="let part of ['lockup', 'claim', 'refund']"><p *ngFor="let reason of result[part]?.errors">{{ reason }}</p></ng-container></details></section>
      </div>
    </div>
  `,
})
export class SwapsInspectComponent implements OnDestroy {
  readonly checking = $localize`:@@mempool.swap.checking:Checking…`; readonly check = $localize`:@@mempool.swap.t-check:Check`;
  raw = ''; message = ''; error = ''; loading = false; result: any = null;
  private request?: Subscription;
  private networkSub: Subscription;
  constructor(public api: SwapsApiService, private cdr: ChangeDetectorRef) { this.networkSub = api.network$.subscribe(() => this.clear()); }
  get steps() { return swapSteps(this.result); }
  clear(): void { this.request?.unsubscribe(); this.message = ''; this.error = ''; this.loading = false; this.result = null; this.cdr.markForCheck(); }
  inspect(): void { this.clear(); try { const pkg = publicSwapPackage(this.raw, this.api.network); this.message = $localize`:@@mempool.swap.i-format:Format looks right (${Object.keys(pkg).length}:count: fields). Not checked on chain yet.`; } catch (e) { this.error = e instanceof Error ? e.message : $localize`:@@mempool.swap.e-not:These are not swap details.`; } }
  verify(): void {
    this.clear(); const network = this.api.network; let pkg: object;
    try { pkg = publicSwapPackage(this.raw, network); } catch (e) { this.error = e instanceof Error ? e.message : $localize`:@@mempool.swap.e-not:These are not swap details.`; return; }
    this.loading = true;
    this.request = this.api.verify$(pkg, network).subscribe({ next: result => { if (this.api.network === network) { this.result = result; this.loading = false; this.cdr.markForCheck(); } }, error: e => { this.loading = false; this.error = failureText(e, $localize`:@@mempool.swap.e-refused:These swap details were refused. Copy them again from your swap app.`); this.cdr.markForCheck(); } });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.networkSub.unsubscribe(); }
}
