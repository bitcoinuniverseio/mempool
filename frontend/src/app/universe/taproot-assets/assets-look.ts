import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

export const ASSET_STYLES = `
  .page { padding-block: 2rem 4rem; }
  .card-box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin: 0 auto 16px; max-width: clamp(760px, 66.5905vw, 1026px); padding: 24px 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); }
  .mid { align-items: center; display: flex; flex-direction: column; gap: 14px; text-align: center; }
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; overflow-wrap: anywhere; }
  .quiet { color: var(--u-text-secondary); }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; }
  .btn, .btn:hover { text-decoration: none; }
  .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; width: 100%; }
  .go .btn { flex: 1 1 200px; max-width: 300px; }
  label { font-weight: 600; margin: 0; }
  .form-control { min-height: 52px; }
  .cards { display: grid; gap: 12px; list-style: none; margin: 16px 0 0; padding: 0; }
  .cards li, .cards a.item { background: var(--u-surface-inset); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: grid; gap: 4px; padding: 14px; text-decoration: none; }
  .cards li:has(a.item) { background: none; padding: 0; }
  .cards b { font-size: 1.1rem; overflow-wrap: anywhere; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  dl { margin: 8px 0 0; text-align: left; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;

/** The heading and tabs of Taproot Assets and Lightning offers. */
@Component({
  selector: 'app-assets-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Pages" i18n-aria-label="@@mempool.offer.pages">
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLink]="'/taproot-assets' | relativeUrl" i18n="@@mempool.offer.tokens">Tokens</a>
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLink]="'/lightning/offers' | relativeUrl" i18n="@@mempool.offer.read-offer">Read an offer</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class AssetsHeadComponent { @Input() heading = ''; }

/** Made on Bitcoin, handed from phone to phone over Lightning. */
@Component({
  selector: 'app-assets-picture', standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 340 120" aria-hidden="true">
      <image href="/resources/universe/chains/bitcoin.svg" x="8" y="34" width="56" height="56" /><path class="hot" d="M76 62h30M99 55l8 7-8 7" />
      <rect x="122" y="14" width="54" height="94" rx="10" /><circle class="coin" cx="149" cy="56" r="15" /><path class="coin-mark" d="M149 48v16M154 51c-7-4-13 3-5 5s2 9-5 5" />
      <path class="hot" d="M190 62h76M259 55l8 7-8 7" /><image href="/resources/universe/brands/lightning.png" x="212" y="26" width="28" height="28" />
      <rect x="278" y="14" width="54" height="94" rx="10" /><circle class="coin" cx="305" cy="56" r="15" /><path class="coin-mark" d="M305 48v16M310 51c-7-4-13 3-5 5s2 9-5 5" />
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: clamp(420px, 40vw, 588px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); stroke-width: 4; }
    .coin { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    .coin-mark { stroke: var(--u-brand); stroke-width: 2.500; }
  `],
})
export class AssetsPictureComponent {}
