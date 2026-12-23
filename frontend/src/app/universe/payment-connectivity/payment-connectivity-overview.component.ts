import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService, PaymentConnectivityOverview } from './payment-connectivity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const BRANDS = '/resources/universe/brands/';

/**
 * Only tools that answer on this deployment. The zap checker, relay list and
 * LNURL list need sources that are not connected yet; add them once they are.
 */
export const PAYMENT_TOOLS: readonly { name: string; does: string; path: string; logo?: string; icon?: string }[] = [
  { name: 'Payment link', does: 'See who it pays, and how much', path: '/tools/payment', logo: '/resources/universe/chains/bitcoin.svg' },
  { name: 'Wallet connection', does: 'Check a link before an app can spend', path: '/payments/nwc/inspect', icon: 'M9 15l6-6M8 12l-2 2a3 3 0 0 0 4 4l2-2M16 12l2-2a3 3 0 0 0-4-4l-2 2' },
  { name: 'Payjoin', does: 'Check a private payment link', path: '/payments/payjoin/analyze', logo: BRANDS + 'payjoin.png' },
  { name: 'Silent payments', does: 'One address, a fresh one each time', path: '/payments/silent', logo: BRANDS + 'silent-payments.jpg' },
  { name: 'Lightning address', does: 'How you@site gets paid', path: '/payments/lightning-address', logo: BRANDS + 'lightning.png' },
];

@Component({
  selector: 'app-payment-connectivity-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl pay-home">
      <h1>Payments</h1>
      <p class="lede">Check it before you pay.</p>

      <ul class="tools">
        <li *ngFor="let tool of tools">
          <a class="tool" [routerLink]="tool.path | relativeUrl">
            <img *ngIf="tool.logo; else drawn" [src]="tool.logo" width="48" height="48" alt="">
            <ng-template #drawn>
              <span class="drawn" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path [attr.d]="tool.icon" /></svg></span>
            </ng-template>
            <span class="words"><strong>{{ tool.name }}</strong><span>{{ tool.does }}</span></span>
            <svg class="go" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7" /></svg>
          </a>
        </li>
      </ul>

      <p *ngIf="error" class="quiet" role="status"><strong>Wallets and apps</strong> {{ error }}</p>

      <section *ngIf="overview?.featured_products?.length" aria-labelledby="pay-apps">
        <h2 id="pay-apps">Wallets and apps</h2>
        <ul class="apps">
          <li *ngFor="let p of overview.featured_products">
            <strong>{{ p.name }}</strong>
            <span class="maker">{{ p.vendor }}</span>
            <span class="can">
              <span *ngIf="p.nwc_client || p.nwc_wallet_service">Wallet Connect</span>
              <span *ngIf="p.lnurl_pay">LNURL</span>
              <span *ngIf="p.nip57_zaps">Zaps</span>
            </span>
          </li>
        </ul>
      </section>
    </div>
  `,
  styles: [`
    .pay-home { padding-block: var(--u-space-4) var(--u-space-6); }
    h1 { margin: 0; }
    h2 { font-size: var(--u-text-xl); margin: var(--u-space-6) 0 var(--u-space-3); }
    .lede { color: var(--u-text-secondary); font-size: var(--u-text-lg); margin: var(--u-space-1) 0 var(--u-space-5); }
    .quiet { color: var(--u-text-secondary); font-size: var(--u-text-sm); margin: var(--u-space-5) 0 0; }
    ul { list-style: none; margin: 0; padding: 0; }
    .tools, .apps { display: grid; gap: var(--u-space-3); grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); }
    .tool {
      align-items: center;
      background: var(--u-surface-raised);
      border: 1px solid var(--u-border);
      border-radius: var(--u-radius-lg);
      color: var(--u-text-primary);
      display: flex;
      gap: var(--u-space-4);
      height: 100%;
      padding: var(--u-space-4);
      text-decoration: none;
      transition: border-color 150ms, box-shadow 150ms;
    }
    .tool:hover { border-color: var(--u-brand); box-shadow: var(--u-shadow-md); }
    .tool:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .tool img, .drawn { border-radius: 14px; flex: 0 0 48px; height: 48px; object-fit: cover; }
    .drawn { background: var(--u-brand-subtle); color: var(--u-brand); display: grid; place-items: center; }
    svg { fill: none; flex-shrink: 0; height: 26px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 26px; }
    .go { color: var(--u-text-secondary); height: 20px; margin-left: auto; width: 20px; }
    .words { display: grid; min-width: 0; }
    .words span, .maker { color: var(--u-text-secondary); font-size: var(--u-text-sm); }
    .apps li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; padding: var(--u-space-4); }
    .can { display: flex; flex-wrap: wrap; gap: var(--u-space-2); margin-top: var(--u-space-2); }
    .can span { background: var(--u-surface-sunken); border-radius: var(--u-radius-pill); font-size: var(--u-text-sm); padding: 0 var(--u-space-3); }
    @media (prefers-reduced-motion: reduce) { .tool { transition: none; } }
  `],
})
export class PaymentConnectivityOverviewComponent implements OnInit, OnDestroy {
  readonly tools = PAYMENT_TOOLS;
  error: string | null = null;
  overview: PaymentConnectivityOverview | null = null;
  private sub?: Subscription;

  constructor(
    private paymentApi: PaymentConnectivityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.paymentApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.cdr.markForCheck();
      },
      // The tools never depend on the app directory, so a failed read is one
      // line under them instead of replacing the page.
      error: (err) => {
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
