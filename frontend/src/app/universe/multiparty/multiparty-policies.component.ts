import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { KeyRowComponent, SHARED_WALLET_STYLES, SharedWalletHeadComponent } from './shared-wallet-look';

const BLOCKS_A_DAY = 144;

/** Two keys now, or one of them once the coins have not moved for this long. */
export function timeLockRule(days: number): string {
  return `wsh(thresh(2,pk(@0/**),s:pk(@1/**),sln:older(${days * BLOCKS_A_DAY})))`;
}

@Component({
  selector: 'app-multiparty-policies',
  standalone: true,
  imports: [CommonModule, SharedWalletHeadComponent, KeyRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-shared-wallet-head heading="Lose a key, wait, pay" i18n-heading="@@mempool.ms-lock.lose-a-key-wait-pay"></app-shared-wallet-head>
      <div class="picks" role="group" aria-label="How long to wait" i18n-aria-label="@@mempool.ms-lock.how-long-to-wait">
        <button *ngFor="let wait of waits" type="button" class="pick" [attr.aria-pressed]="wait === chosen" (click)="chosen = wait; copied = false">{{ wait.name }}</button>
      </div>
      <div class="line" aria-live="polite">
        <section class="panel"><h2 i18n="@@mempool.ms-lock.now">Now</h2><app-key-row aria-hidden="true" [keys]="['used', 'used']" [open]="true"></app-key-row><p><b i18n="@@mempool.ms-lock.both-keys">Both keys</b></p></section>
        <div class="wait"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="19" /><path d="M24 13v11l8 5" /></svg><b>{{ chosen.name }}</b><span i18n="@@mempool.ms-lock.without-a-payment">without a payment</span></div>
        <section class="panel"><h2 i18n="@@mempool.ms-lock.after-that">After that</h2><app-key-row aria-hidden="true" [keys]="['used', 'lost']" [open]="true"></app-key-row><p><b i18n="@@mempool.ms-lock.either-key">Either key</b></p></section>
      </div>
      <details><summary i18n="@@mempool.ms-lock.rule-for-your-wallet-app">Rule for your wallet app</summary><div class="rule"><code>{{ rule }}</code><button type="button" class="btn btn-outline-primary" (click)="copy()">{{ copied ? say.copied : say.copy }}</button></div></details>
    </div>
  `,
  styles: [SHARED_WALLET_STYLES, `
    .line { align-items: center; display: grid; gap: 16px; }
    .wait { align-items: center; display: flex; flex-direction: column; text-align: center; }
    .wait svg { color: var(--u-brand); fill: none; height: 56px; stroke: currentColor; stroke-linecap: round; stroke-width: 3; width: 56px; }
    details { margin-top: 16px; }
    .rule { align-items: center; display: flex; flex-direction: column; gap: 12px; }
    code { color: var(--u-text-primary); font-size: 1rem; overflow-wrap: anywhere; text-align: center; }
    @media (min-width: 768px) { .line { grid-template-columns: 1fr auto 1fr; } }
  `],
})
export class MultipartyPoliciesComponent {
  /** Words the page switches between. */
  readonly say = {
    copied: $localize`:@@mempool.ms-lock.copied:Copied`,
    copy: $localize`:@@mempool.ms-lock.copy:Copy`,
  };
  /** The network counts waits in blocks and allows 65,535 at most, about 15 months. */
  readonly waits = [{ name: '1 month', days: 30 }, { name: '3 months', days: 90 }, { name: '6 months', days: 180 }, { name: '1 year', days: 365 }];
  chosen = this.waits[1];
  copied = false;
  get rule(): string { return timeLockRule(this.chosen.days); }
  copy(): void { void navigator.clipboard?.writeText(this.rule); this.copied = true; }
}
