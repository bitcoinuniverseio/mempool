import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';

export const btc = (sats: number): string => (sats / 100_000_000).toLocaleString('en-US', { maximumFractionDigits: 4 }) + ' BTC';
export const sats = (n: number): string => n.toLocaleString('en-US') + ' sats';

/** The heading and tabs of the Lightning reliability pages. The mark in front comes with every page title: see page-brand. */
@Component({
  selector: 'app-lightning-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Lightning pages" i18n-aria-label="@@mempool.ln-tab.lightning-pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/lightning/' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; min-width: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class LightningHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.nodes.t-nodes:Nodes`, path: 'reliability', also: ['/lightning/node', '/lightning/channel', '/lightning/closure'] }, { name: $localize`:@@mempool.ln-word.will-it-arrive:Will it arrive?`, path: 'liquidity' }, { name: $localize`:@@mempool.ln-word.sellers:Sellers`, path: 'lsp' }];
}

/** One share of a hundred, as a ring. */
@Component({
  selector: 'app-share-ring', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" /><circle class="part" cx="50" cy="50" r="42" pathLength="100" [attr.stroke-dasharray]="part + ' 100'" transform="rotate(-90 50 50)" /></svg>
    <span><b>{{ shown }}%</b><small>{{ label }}</small></span>
  `,
  styles: [`
    :host { display: inline-grid; place-items: center; }
    :host > * { grid-area: 1 / 1; }
    svg { fill: none; height: 168px; stroke: var(--u-surface-inset); stroke-width: 10; width: 168px; }
    .part { stroke: var(--u-brand); }
    span { display: grid; max-width: 116px; text-align: center; }
    b { font-size: 1.7rem; font-variant-numeric: tabular-nums; line-height: 1.2; }
    small { color: var(--u-text-secondary); font-size: 1rem; line-height: 1.25; }
  `],
})
export class ShareRingComponent {
  @Input() value = 0;
  @Input() label = '';
  get part(): number { return Math.min(100, Math.max(0, Number(this.value) || 0)); }
  /** Cut, never rounded up, so 99.98 cannot read as always. */
  get shown(): string { return (Math.floor(this.part * 10) / 10).toLocaleString('en-US'); }
}

/** What the page says while its source is not connected, with the one check that always works. */
@Component({
  selector: 'app-lightning-off', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <svg viewBox="0 0 340 120" role="img" aria-label="A payment hops from you through other nodes to the shop." i18n-aria-label="@@mempool.ln-tab.a-payment-hops-from-you-through-ot">
        <circle cx="40" cy="42" r="15" /><path d="M14 86c0-32 52-32 52 0" />
        <path class="hot" d="M80 60h38M150 60h40M222 60h36M250 52l8 8-8 8" /><circle cx="134" cy="60" r="16" /><circle cx="206" cy="60" r="16" />
        <path class="hot fill" d="m137 50-9 12h6l-2 9 9-12h-6zM209 50l-9 12h6l-2 9 9-12h-6z" />
        <path d="M268 50h56l-6-20h-44zM274 50v40h44V50M288 90V70h16v20" />
      </svg>
      <div role="status"><h2>{{ says }}</h2></div>
      <a class="btn btn-primary" [routerLink]="'/tools/payment' | relativeUrl" i18n="@@mempool.ln-tab.check-a-lightning-bill">Check a Lightning bill</a>
    </section>
  `,
  styles: [`
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
    svg { color: var(--u-text-secondary); fill: none; max-width: clamp(440px, 41.9048vw, 616px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .fill { fill: var(--u-brand); stroke-width: 1; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; }
  `],
})
export class LightningOffComponent { @Input() says = $localize`:@@mempool.ln-word.not-connected-yet:Not connected yet`; }

export const LIGHTNING_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn, .btn:hover { text-decoration: none; }
  .btn + .btn { margin-left: 0; }
  .rows { display: grid; gap: 12px; list-style: none; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 0; text-align: left; width: 100%; }
  .rows > li, .rows > li > a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-wrap: wrap; gap: 4px 12px; justify-content: space-between; min-height: 60px; padding: 12px 16px; text-decoration: none; }
  .rows > li.link { background: none; border: 0; padding: 0; }
  .rows > li > a { flex: 1; }
  .rows > li > a:hover { border-color: var(--u-brand); }
  .rows b { overflow-wrap: anywhere; }
  .panel .rows > li { background: var(--u-surface-inset); border: 0; }
  .facts { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin: 0; width: 100%; }
  .facts div { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 14px; }
  .facts dt { color: var(--u-text-secondary); font-weight: 400; }
  .facts dd { font-size: 1.2rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  .quiet { color: var(--u-text-secondary); }
  .mid { margin: 24px 0 16px; text-align: center; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  details { width: 100%; }
  code { display: block; overflow-wrap: anywhere; text-align: left; }
`;
