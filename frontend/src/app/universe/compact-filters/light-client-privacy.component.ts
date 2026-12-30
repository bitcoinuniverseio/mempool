import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { LIGHT_STYLES, LightHeadComponent } from './light-client-look';

@Component({
  selector: 'app-light-client-privacy',
  standalone: true,
  imports: [RouterModule, RelativeUrlPipe, LightHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-light-head heading="Who can see my payments?" i18n-heading="@@mempool.light-priv.who-can-see-my-payments"></app-light-head>
      <div class="ways">
        <section class="panel">
          <h2 i18n="@@mempool.light-priv.most-light-wallets">Most light wallets</h2>
          <svg class="picture" viewBox="0 0 320 130" aria-hidden="true"><rect x="16" y="12" width="60" height="106" rx="12" /><path d="M38 106h16" /><rect class="mine" x="34" y="48" width="24" height="24" rx="5" /><path class="leak" d="M94 60h100M184 50l10 10-10 10" /><rect class="mine" x="126" y="28" width="20" height="20" rx="4" /><rect x="212" y="20" width="92" height="80" rx="10" /><path d="M226 60s12-18 32-18 32 18 32 18-12 18-32 18-32-18-32-18z" /><circle class="mine" cx="258" cy="60" r="7" /></svg>
          <p class="bad" i18n="@@mempool.light-priv.the-server-learns-your-addresses">× The server learns your addresses</p>
        </section>
        <section class="panel">
          <h2 i18n="@@mempool.light-priv.with-filters">With filters</h2>
          <svg class="picture" viewBox="0 0 320 130" aria-hidden="true"><rect x="16" y="12" width="60" height="106" rx="12" /><path d="M38 106h16" /><rect class="mine" x="34" y="48" width="24" height="24" rx="5" /><path class="wire" d="M194 60H94M104 50 94 60l10 10" /><path class="funnel" d="M126 18h40l-14 17v13h-12V35z" /><rect x="212" y="20" width="92" height="80" rx="10" /><path d="M226 56s12 14 32 14 32-14 32-14M238 66l-5 8M258 70v9M278 66l5 8" /></svg>
          <p class="good" i18n="@@mempool.light-priv.your-phone-looks-by-itself">✓ Your phone looks by itself</p>
        </section>
      </div>
      <section class="panel">
        <h2 i18n="@@mempool.light-priv.hide-even-more">Hide even more</h2>
        <ul>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.500 8 8 9 4.500-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></svg><span><b i18n="@@mempool.light-priv.use-tor">Use Tor</b><ng-container i18n="@@mempool.light-priv.hides-where-you-are">Hides where you are</ng-container></span></li>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="6" rx="2" /><rect x="3" y="14" width="18" height="6" rx="2" /><path d="M7 7h3M7 17h3" /></svg><span><b i18n="@@mempool.light-priv.use-several-servers">Use several servers</b><ng-container i18n="@@mempool.light-priv.none-sees-everything">None sees everything</ng-container></span></li>
          <li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><path d="M17 13v8M13 17h8" /></svg><span><b i18n="@@mempool.light-priv.get-extra-blocks">Get extra blocks</b><ng-container i18n="@@mempool.light-priv.hides-which-ones-are-yours">Hides which ones are yours</ng-container></span></li>
        </ul>
        <a class="btn btn-primary" [routerLink]="'/network/light-client/scan' | relativeUrl" i18n="@@mempool.light.check-an-address-privately">Check an address privately</a>
      </section>
    </div>
  `,
  styles: [LIGHT_STYLES, `
    .ways { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); }
    .ways .panel { margin: 0; width: 100%; }
    .picture { max-width: clamp(340px, 32.381vw, 476px); }
    .leak { stroke: var(--u-state-unavailable); }
    ul { display: grid; gap: 12px; list-style: none; margin: 0; padding: 0; width: 100%; }
    li { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: flex; gap: 16px; min-height: 68px; padding: 12px 16px; text-align: left; }
    li svg { color: var(--u-brand); flex: none; height: 34px; stroke-width: 2; width: 34px; }
    li b { display: block; font-size: 1.1rem; }
  `],
})
export class LightClientPrivacyComponent {}
