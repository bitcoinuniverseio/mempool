import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** The heading and tabs of the off-chain pages. */
@Component({
  selector: 'app-offchain-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Off-chain pages" i18n-aria-label="@@mempool.off-tab.off-chain-pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: tab.path ? 'subset' : 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/offchain/' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class OffchainHeadComponent {
  @Input() heading = '';
  readonly tabs = [{ name: $localize`:@@mempool.stamp.t-start:Start`, path: 'utxo' }, { name: 'Statechain', path: 'statechains' }, { name: 'CoinSwap', path: 'coinswap' }, { name: $localize`:@@mempool.off-word.get-coins-back:Get coins back`, path: 'recovery' }];
}

/** Two ways to pass coins on, drawn. */
@Component({
  selector: 'app-offchain-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg *ngIf="kind === 'statechain'" viewBox="0 0 340 120" role="img" aria-label="One coin stays where it is while its key passes from you to a friend." i18n-aria-label="@@mempool.off-tab.one-coin-stays-where-it-is-while-i">
      <circle cx="54" cy="36" r="15" /><path d="M28 80c0-32 52-32 52 0" />
      <circle cx="286" cy="36" r="15" /><path d="M260 80c0-32 52-32 52 0" />
      <image href="/resources/universe/chains/bitcoin.svg" x="146" y="14" width="48" height="48" />
      <path class="hot" d="M92 92h150M232 83l10 9-10 9" />
      <g class="hot"><circle class="fill" cx="156" cy="92" r="11" /><path class="fill" d="M167 92h24v9M181 92v7" /></g>
    </svg>
    <svg *ngIf="kind === 'coinswap'" viewBox="0 0 340 120" role="img" aria-label="You and a stranger trade coins of the same size." i18n-aria-label="@@mempool.off-tab.you-and-a-stranger-trade-coins-of">
      <circle cx="40" cy="42" r="15" /><path d="M14 86c0-32 52-32 52 0" />
      <circle cx="300" cy="42" r="15" /><path d="M274 86c0-32 52-32 52 0" />
      <path class="hot" d="M82 36h176M248 27l10 9-10 9M258 86H82M92 77l-10 9 10 9" />
      <image href="/resources/universe/chains/bitcoin.svg" x="110" y="16" width="40" height="40" /><image href="/resources/universe/chains/bitcoin.svg" x="190" y="66" width="40" height="40" />
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: clamp(440px, 41.9048vw, 616px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .fill { fill: var(--u-surface-raised); }
  `],
})
export class OffchainPictureComponent { @Input() kind: 'statechain' | 'coinswap' = 'statechain'; }

export const OFFCHAIN_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .u-sample-badge { align-self: center; }
  form { display: grid; gap: 12px; text-align: left; width: 100%; }
  label { font-weight: 700; margin: 0 0 -6px; }
  .form-control { min-height: 48px; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  details { width: 100%; }
  .people { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
  .people li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); padding: 20px 16px; }
  .people a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
  .people p { overflow-wrap: anywhere; }
  .lock { align-items: center; display: flex; font-weight: 600; gap: 8px; }
  .picture { fill: none; height: 88px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.500; width: 88px; }
`;
