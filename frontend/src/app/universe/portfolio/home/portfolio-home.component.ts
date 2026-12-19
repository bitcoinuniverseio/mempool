/**
 * The /portfolio home. Behavior is locked by the product spec:
 * - no local portfolio exists → onboarding;
 * - vault locked → locked shell without exposing any private value;
 * - vault unlocked with portfolios → the last active portfolio.
 */

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PortfoliosStore } from '../stores/portfolios.store';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TrackAddressComponent } from '@app/universe/track-address/track-address.component';

@Component({
  selector: 'app-portfolio-home',
  standalone: true,
  imports: [RelativeUrlPipe, RouterLink, TrackAddressComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="home">
      @switch (store.vaultKind()) {
        @case ('absent') {
          <section class="intro" aria-labelledby="pf-title">
            <div class="intro-copy">
              <h1 id="pf-title" i18n="@@universe.portfolio.home.welcome">Portfolio</h1>
              <ul class="perks">
                <li>
                  <span class="chains" aria-hidden="true">
                    <img src="/resources/universe/chains/bitcoin.svg" alt="" width="22" height="22">
                    <img src="/resources/universe/chains/dogecoin.png" alt="" width="22" height="22">
                    <img src="/resources/universe/chains/zcash.png" alt="" width="22" height="22">
                  </span>
                  <span i18n="@@universe.portfolio.home.perk-chains">Bitcoin, Dogecoin and Zcash</span>
                </li>
                <li>
                  <span class="perk-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z"/></svg>
                  </span>
                  <span i18n="@@universe.portfolio.home.perk-private">On this device</span>
                </li>
                <li>
                  <span class="perk-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.2-4-4 1.4-1.4 2.6 2.6 5.6-5.6 1.4 1.4-7 7Z"/></svg>
                  </span>
                  <span i18n="@@universe.portfolio.home.perk-free">Free, no account</span>
                </li>
              </ul>
              <app-track-address class="intro-track"></app-track-address>
              <a class="more-ways" [routerLink]="'/portfolio/new' | relativeUrl" i18n="@@universe.portfolio.home.more-ways">More ways to add a wallet</a>
            </div>

            <figure class="preview" aria-label="Sample portfolio preview" i18n-aria-label="@@universe.portfolio.home.sample-aria">
              <figcaption>
                <span class="sample-badge" i18n="@@universe.portfolio.home.sample">Sample</span>
                <span class="preview-total">3 <small i18n="@@universe.portfolio.home.sample-wallets">wallets</small></span>
              </figcaption>
              <svg class="spark" viewBox="0 0 200 48" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="pf-spark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" style="stop-color: var(--u-brand)" stop-opacity=".35"/>
                    <stop offset="1" style="stop-color: var(--u-brand)" stop-opacity="0"/>
                  </linearGradient>
                </defs>
                <path d="M0 38 L20 34 L40 36 L60 28 L80 30 L100 22 L120 24 L140 16 L160 18 L180 10 L200 12 L200 48 L0 48 Z" fill="url(#pf-spark)"/>
                <path d="M0 38 L20 34 L40 36 L60 28 L80 30 L100 22 L120 24 L140 16 L160 18 L180 10 L200 12" fill="none" stroke="#f7931a" stroke-width="2"/>
              </svg>
              <ul class="rows">
                <li><img src="/resources/universe/chains/bitcoin.svg" alt="" width="24" height="24"><span>Savings</span><b>0.35 BTC</b></li>
                <li><img src="/resources/universe/chains/dogecoin.png" alt="" width="24" height="24"><span>Tips</span><b>1,200 DOGE</b></li>
                <li><img src="/resources/universe/chains/zcash.png" alt="" width="24" height="24"><span>Cold storage</span><b>2.5 ZEC</b></li>
              </ul>
            </figure>
          </section>
        }
        @case ('locked') {
          <section class="panel locked" aria-live="polite">
            <h1 i18n="@@universe.portfolio.home.locked-title">Portfolio locked</h1>
            <p i18n="@@universe.portfolio.home.locked-copy">
              Your portfolios are protected. Nothing - names, balances, counts - is shown until you unlock.
            </p>
            <form (submit)="unlock($event, passphraseInput.value)">
              <label>
                <span i18n="@@universe.portfolio.home.passphrase">Passphrase</span>
                <input #passphraseInput type="password" name="passphrase" autocomplete="current-password" required />
              </label>
              @if (unlockError()) {
                <p class="error" role="alert">{{ unlockError() }}</p>
              }
              <button type="submit" class="primary" i18n="@@universe.portfolio.home.unlock">Unlock</button>
            </form>
          </section>
        }
        @default {
          <p role="status" i18n="@@universe.portfolio.home.opening">Opening your portfolio…</p>
        }
      }
    </div>
  `,
  styles: [
    `
      .home { display: flex; justify-content: center; padding: 6vh 16px 24px; }
      .panel {
        max-width: 460px; width: 100%; padding: 28px; border-radius: 14px;
        background: var(--u-surface-raised);
        color: var(--u-text-primary);
        border: 1px solid var(--u-border);
      }
      h1 { margin: 0 0 8px; font-size: 22px; color: var(--u-text-primary); }
      .intro {
        width: 100%; min-width: 0; max-width: 1040px; display: grid; gap: 32px; align-items: center;
        grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
      }
      .intro h1 { font-size: clamp(32px, 5vw, 48px); letter-spacing: -0.02em; line-height: 1.05; margin-bottom: 12px; }
      .lede { font-size: 18px; color: var(--u-text-secondary); margin: 0 0 20px; }
      /* One row of chips instead of a stacked list: three facts read at a glance. */
      .perks { list-style: none; padding: 0; margin: 8px 0 20px; display: flex; flex-wrap: wrap; gap: 8px; }
      .perks li {
        display: inline-flex; align-items: center; gap: 8px; color: var(--u-text-primary); font-size: 14px;
        padding: 4px 12px 4px 6px; border: 1px solid var(--u-border); border-radius: 999px; background: var(--u-surface-raised);
      }
      .perks li:first-child span:last-child { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
      .perks li:first-child { padding-right: 6px; }
      .chains { display: inline-flex; }
      .chains img { border-radius: 50%; border: 2px solid var(--u-surface-page); margin-left: -6px; }
      .chains img:first-child { margin-left: 0; }
      .perk-icon {
        width: 26px; height: 26px; display: inline-grid; place-items: center; border-radius: 999px;
        background: rgba(247,147,26,.14); color: #f7931a;
      }
      .preview {
        margin: 0; padding: 20px; border-radius: 18px; border: 1px solid var(--u-border);
        background: linear-gradient(160deg, rgba(247,147,26,.10), transparent 55%), var(--u-surface-raised);
        box-shadow: 0 18px 48px rgba(0,0,0,.12);
        transform: rotate(-1deg); transition: transform .25s ease;
      }
      .preview:hover { transform: rotate(0deg) translateY(-2px); }
      figcaption { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
      .sample-badge {
        font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
        padding: 4px 10px; border-radius: 999px; border: 1px dashed var(--u-border-strong); color: var(--u-text-secondary);
      }
      .preview-total { font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--u-text-primary); }
      .preview-total small { font-size: 13px; color: var(--u-text-secondary); font-weight: 600; }
      .spark { width: 100%; height: 56px; display: block; margin: 12px 0; }
      .rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
      .rows li {
        display: grid; grid-template-columns: 24px 1fr auto; gap: 12px; align-items: center;
        padding: 10px 4px; border-top: 1px solid var(--u-divider, var(--u-border));
        color: var(--u-text-primary); font-size: 14px;
      }
      .rows img { border-radius: 50%; }
      .rows b { font-variant-numeric: tabular-nums; font-weight: 600; }
      .actions { display: flex; gap: 10px; margin-top: 18px; flex-wrap: wrap; }
      .intro-track { margin: 22px 0 0; max-width: 520px; }
      .intro-track ::ng-deep .track-hint { text-align: left; padding-left: 18px; }
      a.more-ways { border: 0; padding: 0 0 0 18px; min-height: 32px; color: var(--u-text-secondary); font-size: 14px; text-decoration: underline; text-underline-offset: 3px; }
      a.more-ways:hover { color: var(--u-brand); transform: none; }
      a { padding: 10px 18px; border-radius: 999px; border: 1px solid var(--u-border-strong); color: var(--u-text-primary); min-height: 44px; display: inline-flex; align-items: center; text-decoration: none; transition: transform .15s ease; }
      a:hover { transform: translateY(-1px); text-decoration: none; }
      a.primary { background: var(--u-brand); color: var(--u-brand-contrast); border: none; font-weight: 600; }
      @media (prefers-reduced-motion: reduce) { .preview, a { transition: none; transform: none !important; } }
      label { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; font-size: 13px; color: var(--u-text-primary); }
      input { padding: 10px; border-radius: 8px; border: 1px solid var(--u-border-strong); background: var(--u-surface-page); color: var(--u-text-primary); min-height: 44px; }
      .error { color: #a02020; font-size: 13px; }
      button.primary { background: var(--u-brand); color: var(--u-brand-contrast); border: none; padding: 10px 16px; border-radius: 9px; font-weight: 600; min-height: 44px; cursor: pointer; }
      @media (max-width: 767px) {
        .intro { grid-template-columns: minmax(0, 1fr); gap: 24px; }
        .preview { transform: none; }
        .lede { font-size: 16px; }
      }
      @media (max-width: 599px) {
        .home { padding-top: 24px; }
        .panel { padding: 22px; }
        .actions { gap: 8px; margin-top: 14px; }
        a { padding-inline: 14px; }
      }
    `,
  ],
})
export class PortfolioHomeComponent implements OnInit {
  readonly store = inject(PortfoliosStore);
  private readonly router = inject(Router);

  private readonly unlockErrorSignal = signal('');

  async ngOnInit(): Promise<void> {
    if (this.store.vaultKind() === 'absent' && this.store.portfolios().length === 0) {
      await this.store.initialize();
    }
    if (this.store.vaultKind() === 'unlocked') {
      this.openActive();
    }
  }

  protected unlockError(): string {
    return this.unlockErrorSignal();
  }

  protected unlock(event: Event, passphrase: string): void {
    event.preventDefault();
    void this.store.unlock(passphrase).then((ok) => {
      if (ok) {
        this.unlockErrorSignal.set('');
        this.openActive();
      } else {
        // Constant shape: wrong passphrase and missing vault look alike.
        this.unlockErrorSignal.set($localize`:@@universe.portfolio.home.unlock-failed:That passphrase did not unlock the portfolio.`);
      }
    });
  }

  private openActive(): void {
    const requested = this.router.parseUrl(this.router.url).queryParams['portfolioId'];
    if (typeof requested === 'string' && requested.length > 0) {
      void this.router.navigate(['/portfolio/p', requested, 'overview']);
      return;
    }
    const active = this.store.activePortfolio();
    if (active !== null) {
      void this.router.navigate(['/portfolio/p', active.id, 'overview']);
      return;
    }
    void this.router.navigate(['/portfolio/new']);
  }
}
