import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { JoinmarketWarningComponent } from '@app/universe/collaborative-privacy/joinmarket-warning.component';

interface PayjoinWallet { name: string; logo: string; site: string; on: 'Phone' | 'Computer'; pay: boolean; receive: boolean }

/** The day each wallet's own code and release notes were last read. */
export const CHECKED = '2026-12-25';
/**
 * Only wallets whose current code still makes Payjoins. The server's list is not
 * used here: on that day it still named three that had stopped, one of them unsafe.
 */
export const WALLETS: PayjoinWallet[] = [
  { name: 'Bull Bitcoin', logo: 'bull-bitcoin', site: 'https://www.bullbitcoin.com', on: 'Phone', pay: true, receive: true },
  { name: 'Cake Wallet', logo: 'cake-wallet', site: 'https://cakewallet.com', on: 'Phone', pay: true, receive: true },
  { name: 'Sparrow', logo: 'sparrow', site: 'https://sparrowwallet.com', on: 'Computer', pay: true, receive: false },
];
export const STOPPED = ['BTCPay Server', 'Wasabi Wallet'];

@Component({
  selector: 'app-payjoin-compatibility',
  standalone: true,
  imports: [CommonModule, JoinmarketWarningComponent, RelativeUrlPipe, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl wallets-page">
      <h1 i18n="@@mempool.pj-wallets.pick-a-payjoin-wallet">Pick a Payjoin wallet</h1>
      <p class="lead-in" i18n="@@mempool.pj-wallets.the-person-you-pay-needs-one-too">The person you pay needs one too.</p>

      <ul class="wallets">
        <li *ngFor="let wallet of wallets">
          <span class="logo"><img [src]="'/resources/universe/brands/' + wallet.logo + '.png'" alt="" width="72" height="72" /></span>
          <h2>{{ wallet.name }}</h2>
          <p class="on"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="wallet.on === 'Phone' ? 'M7 2.500h10v19H7zM11 18.500h2' : 'M3 4h18v12H3zM8 20.500h8M12 16v4.500'" /></svg>{{ wallet.on }}</p>
          <ul class="can">
            <li [class.no]="!wallet.pay"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="wallet.pay ? tick : cross" /></svg><span *ngIf="!wallet.pay" class="visually-hidden" i18n="@@mempool.pj-wallets.can-t">Can't: </span><ng-container i18n="@@mempool.pj-wallets.pay">Pay</ng-container></li>
            <li [class.no]="!wallet.receive"><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="wallet.receive ? tick : cross" /></svg><span *ngIf="!wallet.receive" class="visually-hidden" i18n="@@mempool.pj-wallets.can-t">Can't: </span><ng-container i18n="@@mempool.pj-wallets.get-paid">Get paid</ng-container></li>
          </ul>
          <a class="site" [href]="wallet.site" target="_blank" rel="noopener noreferrer"><ng-container i18n="@@mempool.pj-wallets.open-website">Open website</ng-container><span class="visually-hidden" i18n="@@mempool.pj-wallets.of-n-opens-in-a-new-tab"> of {{ wallet.name }} (opens in a new tab)</span></a>
        </li>
      </ul>

      <app-joinmarket-warning></app-joinmarket-warning>
      <p class="stopped"><ng-container i18n="@@mempool.pj-wallets.no-longer-do-payjoin-n">No longer do Payjoin: {{ stopped.join(', ') }}.</ng-container><br /><ng-container i18n="@@mempool.pj-wallets.checked-n">Checked {{ checked | date: 'mediumDate' }}.</ng-container></p>
      <p class="back"><a [routerLink]="'/payments/payjoin' | relativeUrl" i18n="@@mempool.pj-wallets.how-payjoin-works">How Payjoin works</a></p>
    </div>
  `,
  styles: [`
    .wallets-page { max-width: 960px; padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0; text-align: center; }
    .lead-in { font-size: 1.125rem; margin: .5rem 0 1.5rem; text-align: center; }
    ul { list-style: none; margin: 0; padding: 0; }
    .wallets { display: grid; gap: 1rem; margin-bottom: 2rem; }
    .wallets > li { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; flex-direction: column; padding: 1.5rem 1.25rem; text-align: center; }
    .logo { align-items: center; background: #fff; border: 1px solid var(--u-border-strong); border-radius: 22px; display: flex; height: 96px; justify-content: center; width: 96px; }
    .logo img { border-radius: 12px; }
    h2 { font-size: 1.5rem; font-weight: 700; margin: .75rem 0 .25rem; }
    .on { align-items: center; color: var(--u-text-secondary); display: flex; gap: .375rem; margin: 0 0 1rem; }
    svg { fill: none; height: 22px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 22px; }
    .can { display: flex; flex-wrap: wrap; font-size: 1.125rem; font-weight: 600; gap: .5rem 1.25rem; justify-content: center; margin-bottom: 1.25rem; }
    .can li { align-items: center; display: flex; gap: .375rem; }
    .can svg { color: var(--u-state-proven); stroke-width: 2.6; }
    .can .no { color: var(--u-text-secondary); font-weight: 400; }
    .can .no svg { color: var(--u-text-secondary); }
    .site { align-items: center; background: var(--u-brand); border-radius: var(--u-radius-md); color: var(--u-brand-contrast); display: flex; font-weight: 700; justify-content: center; margin-top: auto; min-height: 52px; padding: .5rem 1rem; text-decoration: none; width: 100%; }
    .stopped { color: var(--u-text-secondary); margin: 1.25rem 0 0; text-align: center; }
    .back { margin: .5rem 0 0; text-align: center; }
    .back a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    @media (min-width: 768px) { .wallets { grid-template-columns: repeat(3, 1fr); } }
  `],
})
export class PayjoinCompatibilityComponent {
  readonly wallets = WALLETS;
  readonly stopped = STOPPED;
  readonly checked = CHECKED;
  readonly tick = 'M5 12.500l4.500 4.500L19 7.500';
  readonly cross = 'M7 7l10 10M17 7 7 17';
}
