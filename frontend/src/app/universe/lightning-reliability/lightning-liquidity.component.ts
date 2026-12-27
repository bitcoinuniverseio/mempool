import { Component, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { LightningReliabilityApiService, LightningLiquiditySimulationResult } from './lightning-reliability.service';
import { LIGHTNING_STYLES, LightningHeadComponent, LightningOffComponent, ShareRingComponent } from './lightning-look';

@Component({
  selector: 'app-lightning-liquidity',
  standalone: true,
  imports: [CommonModule, FormsModule, LightningHeadComponent, LightningOffComponent, ShareRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-lightning-head heading="Will my payment arrive?" i18n-heading="@@mempool.ln-arrive.will-my-payment-arrive"></app-lightning-head>
      <form class="panel" (ngSubmit)="simulate()">
        <div class="field"><label for="amountSats" i18n="@@mempool.ln-arrive.how-much">How much?</label>
          <div class="amounts"><button *ngFor="let a of amounts" type="button" class="pick" [attr.aria-pressed]="amountSats === a" (click)="pickAmount(a)">{{ a | number }}</button></div>
          <div class="unit"><input id="amountSats" name="amountSats" type="number" inputmode="numeric" min="1" class="form-control" aria-describedby="unit" [ngModel]="amountSats" (ngModelChange)="pickAmount($event)"><span id="unit">sats</span></div>
        </div>
        <div class="field"><label for="targetPubkey" i18n="@@mempool.ln-arrive.to-which-node">To which node?</label><input id="targetPubkey" name="targetPubkey" type="text" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Node key" i18n-placeholder="@@mempool.ln-arrive.node-key" [ngModel]="targetPubkey" (ngModelChange)="pickNode($event)"></div>
        <button type="submit" class="btn btn-primary" [disabled]="simulating || !ready">{{ simulating ? say.checking : say.check }}</button>
      </form>
      <app-lightning-off *ngIf="errorMessage" [says]="errorMessage"></app-lightning-off>
      <section *ngIf="result" class="panel" aria-live="polite">
        <app-share-ring [value]="result.estimated_path_probability * 100" label="likely" i18n-label="@@mempool.ln-arrive.likely"></app-share-ring>
        <dl class="facts"><div><dt i18n="@@mempool.send.fee">Fee</dt><dd>{{ result.estimated_fee_sats | number }} sats</dd></div><div><dt i18n="@@mempool.ln-arrive.stops">Stops</dt><dd>{{ result.min_hops }}</dd></div></dl>
        <p class="quiet" i18n="@@mempool.ln-arrive.an-estimate-from-public-channels">An estimate from public channels.</p>
      </section>
    </div>
  `,
  styles: [LIGHTNING_STYLES, `
    .field { display: grid; gap: 10px; text-align: left; width: 100%; }
    label { font-weight: 700; margin: 0; }
    .unit { align-items: center; display: flex; gap: 12px; }
    .unit .form-control { flex: 1; min-width: 0; }
    .unit span { font-weight: 600; }
    .form-control { min-height: 48px; }
    .amounts { display: flex; flex-wrap: wrap; gap: 8px; }
    .pick { background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-md); color: var(--u-text-primary); flex: 1 1 auto; font-weight: 600; min-height: 48px; padding-inline: 12px; white-space: nowrap; }
    .pick[aria-pressed=true] { background: var(--u-brand-subtle); border-color: var(--u-brand); }
    form .btn { width: 100%; }
  `],
})
export class LightningLiquidityComponent implements OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    checking: $localize`:@@mempool.common.checking:Checking…`,
    check: $localize`:@@mempool.common.check:Check`,
  };
  private sub?: Subscription;
  readonly amounts = [10_000, 100_000, 1_000_000];
  targetPubkey = '';
  amountSats: number | null = 100_000;
  simulating = false;
  errorMessage: string | null = null;
  result: LightningLiquiditySimulationResult | null = null;

  constructor(
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  get ready(): boolean { return /^0[23][0-9a-f]{64}$/i.test(this.targetPubkey.trim()) && Number.isSafeInteger(this.amountSats) && this.amountSats! > 0; }
  /** A new question drops the old answer, and any answer still on its way. */
  pickAmount(value: number | null): void { this.drop(); this.amountSats = value; }
  pickNode(value: string): void { this.drop(); this.targetPubkey = value; }
  private drop(): void { this.sub?.unsubscribe(); this.simulating = false; this.result = null; this.errorMessage = null; }
  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  simulate(): void {
    if (!this.ready) { return; }
    this.drop();
    this.simulating = true;
    this.errorMessage = null;
    this.result = null;

    this.sub = this.api.simulateLiquidity$(this.targetPubkey.trim(), Number(this.amountSats)).subscribe({
      next: res => {
        this.result = res;
        this.simulating = false;
        this.cd.markForCheck();
      },
      error: err => {
        this.errorMessage = err?.error?.stage === 'unavailable-pathfinder' ? $localize`:@@mempool.ln-arrive.we-cannot-estimate-this-yet:We cannot estimate this yet` : $localize`:@@mempool.ln-arrive.we-could-not-check-it-try-again:We could not check it. Try again.`;
        this.simulating = false;
        this.cd.markForCheck();
      },
    });
  }
}
