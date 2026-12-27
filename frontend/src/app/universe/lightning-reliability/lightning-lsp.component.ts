import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { LightningReliabilityApiService, LightningLspProvider } from './lightning-reliability.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { sourceOff } from '@app/universe/page-state/source-off';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { LIGHTNING_STYLES, LightningHeadComponent, LightningOffComponent, btc } from './lightning-look';

@Component({
  selector: 'app-lightning-lsp',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, LightningHeadComponent, LightningOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-lightning-head heading="Who sells Lightning channels?" i18n-heading="@@mempool.ln-sell.who-sells-lightning-channels"></app-lightning-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-lightning-off *ngIf="off || (!loading && !error && !lsps.length)" says="We do not list any seller yet"></app-lightning-off>
      <ul class="cards">
        <li *ngFor="let lsp of lsps">
          <h2>{{ lsp.name }}</h2>
          <p><b>{{ amount(lsp.active_channel_capacity_sats) }}</b>&ngsp;<ng-container i18n="@@mempool.ln-sell.in-channels">in channels</ng-container></p>
          <ul class="can"><li *ngFor="let c of can(lsp)" [class.no]="!c.yes"><span aria-hidden="true">{{ c.yes ? '✓' : '×' }}</span>{{ c.name }}<span class="visually-hidden">{{ c.yes ? spoken.yes : spoken.no }}</span></li></ul>
          <a class="btn btn-outline-primary" [routerLink]="['/lightning/node' | relativeUrl, lsp.node_pubkey, 'reliability']"><ng-container i18n="@@mempool.ln-sell.is-it-reliable">Is it reliable?</ng-container><span class="visually-hidden"> {{ lsp.name }}</span></a>
        </li>
      </ul>
    </div>
  `,
  styles: [LIGHTNING_STYLES, `
    .cards { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto; max-width: 960px; padding: 0; }
    .cards > li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 14px; padding: 20px 16px; }
    .can { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; }
    .can li { align-items: center; display: flex; gap: 10px; }
    .can li > span:first-child { color: var(--u-state-proven); font-size: 1.2rem; font-weight: 700; text-align: center; width: 24px; }
    .can li.no, .can li.no > span:first-child { color: var(--u-text-secondary); }
  `],
})
export class LightningLspComponent implements OnInit, OnDestroy {
  /** Read aloud after each name. */
  readonly spoken = { yes: $localize`:@@mempool.common.said-yes:, yes`, no: $localize`:@@mempool.common.said-no:, no` };
lsps: LightningLspProvider[] = [];
  loading = true;
  error: string | null = null;
  off = false;
  readonly amount = btc;
  can(l: LightningLspProvider): { name: string; yes: boolean }[] {
    return [{ name: $localize`:@@mempool.ln-sell.buy-a-channel:Buy a channel`, yes: l.lsps1_order_supported }, { name: $localize`:@@mempool.ln-sell.get-paid-right-away:Get paid right away`, yes: l.lsps2_jit_supported }, { name: $localize`:@@mempool.ln-sell.wake-up-your-phone:Wake up your phone`, yes: l.lsps5_metrics_supported }];
  }
  private sub = new Subscription();

  constructor(
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getLspProviders$().subscribe({
        next: data => {
          this.lsps = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.off = sourceOff(err);
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
