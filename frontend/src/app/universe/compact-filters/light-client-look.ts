import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';
import { CompactFilterProvider } from './compact-filters.service';

/** The name the filter server uses for the network this page is on. */
export const filterNetwork = (network: string | undefined): string => !network || network === 'mainnet' ? 'main' : network === 'testnet' ? 'test' : network;
/** What someone typed as a block: a height with or without separators, or a hash. */
export function blockOf(input: unknown): string | null {
  const text = String(input ?? '').trim().toLowerCase();
  if (/^[0-9a-f]{64}$/.test(text)) { return text; }
  const number = text.replace(/[\s,.]/g, '');
  return /^(0|[1-9][0-9]{0,8})$/.test(number) ? number : null;
}
export const sizeOf = (bytes: number): string => bytes < 1000 ? `${bytes} bytes` : `${(bytes / 1000).toFixed(bytes < 100_000 ? 1 : 0)} KB`;
export const serverGood = (p: CompactFilterProvider): boolean => p.supports_compact_filters === true && p.has_conflicting_headers === false;
export const serverSays = (p: CompactFilterProvider): string => p.has_conflicting_headers ? $localize`:@@mempool.light.other:Gave a different answer` : serverGood(p) ? $localize`:@@mempool.light.match:Answers match` : p.supports_compact_filters === false ? $localize`:@@mempool.light.no-filter:Sends no filters` : $localize`:@@mempool.light.unchecked:Not checked yet`;

/** The heading and tabs of the light wallet pages. */
@Component({
  selector: 'app-light-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Light wallet pages" i18n-aria-label="@@mempool.light-tab.light-wallet-pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/network/light-client' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 10px; }
  `],
})
export class LightHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.snap-say.t-start:Start`, path: '' }, { name: $localize`:@@mempool.light.t-find:Find`, path: '/scan' }, { name: $localize`:@@mempool.light.t-filters:Filters`, path: '/filters' }, { name: $localize`:@@mempool.common.check:Check`, path: '/verify' }, { name: $localize`:@@mempool.light.t-servers:Servers`, path: '/providers', also: ['/network/light-client/provider'] }, { name: $localize`:@@mempool.zpriv.privacy:Privacy`, path: '/privacy' }];
}

/** What the server pages show while nobody watches filter servers for us. */
@Component({
  selector: 'app-light-off', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <svg viewBox="0 0 200 90" aria-hidden="true"><path class="wire" d="M66 45h68" /><rect x="22" y="8" width="44" height="74" rx="9" /><path d="M38 72h12" /><rect x="134" y="12" width="48" height="28" rx="6" /><rect x="134" y="50" width="48" height="28" rx="6" /><path d="M144 26h14M144 64h14" /></svg>
      <div role="status"><h2 i18n="@@mempool.light-tab.we-do-not-list-servers-yet">We do not list servers yet</h2></div>
      <p i18n="@@mempool.light-tab.you-can-still-look-for-your-paymen">You can still look for your payments with ours.</p>
      <a class="btn btn-primary" [routerLink]="'/network/light-client/scan' | relativeUrl" i18n="@@mempool.light-tab.check-an-address-privately">Check an address privately</a>
    </section>
  `,
  styles: [`
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 32px 16px; text-align: center; }
    svg { color: var(--u-text-muted); fill: none; max-width: clamp(240px, 22.8571vw, 336px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; width: 100%; }
    .wire { stroke: var(--u-brand); stroke-dasharray: 3 8; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; text-decoration: none; }
  `],
})
export class LightOffComponent {}

export const LIGHT_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .picture { color: var(--u-text-muted); width: 100%; }
  .picture .mine { fill: #f7931a; stroke: #f7931a; }
  .picture .wire { stroke: var(--u-brand); }
  .picture .funnel { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .wide { width: 100%; }
  .quiet { color: var(--u-text-secondary); }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .big { font-size: clamp(2rem, 9vw, 3rem); font-weight: 700; line-height: 1.1; }
  .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; width: 100%; }
  .field { display: grid; gap: 8px; text-align: left; width: 100%; }
  .field label { font-size: 1.1rem; font-weight: 700; margin: 0; }
  .field input { min-height: 52px; }
  .two { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; width: 100%; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 10px; justify-content: center; list-style: none; min-height: 44px; }
  summary::-webkit-details-marker { display: none; }
  summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; flex: none; height: 9px; margin-top: -5px; transform: rotate(45deg); width: 9px; }
  details[open] > summary::after { margin-top: 5px; transform: rotate(225deg); }
  .more { margin: 8px 0 0; text-align: left; width: 100%; }
  .more dt { color: var(--u-text-secondary); font-weight: 400; }
  .more dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
