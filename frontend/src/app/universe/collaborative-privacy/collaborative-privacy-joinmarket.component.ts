import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { JoinmarketWarningComponent } from './joinmarket-warning.component';

@Component({
  selector: 'app-collaborative-privacy-joinmarket',
  standalone: true,
  imports: [JoinmarketWarningComponent, RelativeUrlPipe, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl joinmarket">
      <h1>JoinMarket</h1>
      <app-joinmarket-warning></app-joinmarket-warning>
      <nav aria-label="Other choices" i18n-aria-label="@@mempool.jm-page.other-choices">
        <a class="main" [routerLink]="'/payments/payjoin/compatibility' | relativeUrl" i18n="@@mempool.mix-whirl.see-payjoin-wallets">See Payjoin wallets</a>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" i18n="@@mempool.mix-wabi.back-to-coinjoin">Back to CoinJoin</a>
      </nav>
    </div>
  `,
  styles: [`
    .joinmarket { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0 0 1.5rem; text-align: center; }
    nav { display: grid; gap: .75rem; margin-top: 1.5rem; }
    nav a { align-items: center; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; font-weight: 600; justify-content: center; min-height: 52px; padding: .5rem 1rem; text-decoration: none; }
    nav .main { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    @media (min-width: 576px) { nav { grid-template-columns: 1fr 1fr; } }
  `],
})
export class CollaborativePrivacyJoinmarketComponent {}
