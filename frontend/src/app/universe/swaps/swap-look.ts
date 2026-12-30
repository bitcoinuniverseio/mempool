import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';

const B = '/resources/universe/brands/';
export interface Kind { name: string; logo: string; }
export const BITCOIN: Kind = { name: 'Bitcoin', logo: '/resources/universe/chains/bitcoin.svg' };
export const LIGHTNING: Kind = { name: 'Lightning', logo: B + 'lightning.png' };
export const LIQUID: Kind = { name: 'Liquid', logo: '/resources/liquid-bitcoin.png' };

export interface Service { name: string; logo: string; does: string; url: string; /** Dark marks need a white tile. */ tile?: boolean; }
export const BOLTZ: Service = { name: 'Boltz', logo: B + 'boltz.png', does: $localize`:@@mempool.swap.does-boltz:Bitcoin, Lightning and Liquid`, url: 'https://boltz.exchange/' };
export const LOOP: Service = { name: 'Lightning Loop', logo: B + 'lightninglabs-mark.png', does: $localize`:@@mempool.swap.does-loop:For your own Lightning node`, url: 'https://lightning.engineering/loop/', tile: true };

/** The heading and tabs of every swap page. */
@Component({
  selector: 'app-swap-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Swap pages" i18n-aria-label="@@mempool.swap.pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/swaps' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class SwapHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.swap.t-swap:Swap`, path: '', also: ['/swaps/submarine', '/swaps/reverse', '/swaps/chain'] }, { name: $localize`:@@mempool.swap.t-services:Services`, path: '/providers', also: ['/swaps/provider'] }, { name: $localize`:@@mempool.swap.t-check:Check`, path: '/inspect' }, { name: $localize`:@@mempool.swap.t-refund:Refund`, path: '/recover' }, { name: $localize`:@@mempool.swap.t-time:Refund time`, path: '/simulate' }];
}

/** Real services, opened on their own sites. */
@Component({
  selector: 'app-swap-services', standalone: true, imports: [CommonModule], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a *ngFor="let service of services" [href]="service.url" target="_blank" rel="noopener noreferrer"><span class="mark" [class.tile]="service.tile"><img [src]="service.logo" alt="" width="56" height="56"></span><span><b>{{ service.name }}</b>{{ service.does }}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" /></svg></a>
  `,
  styles: [`
    :host { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); }
    a { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 16px; min-height: 92px; padding: 16px; text-decoration: none; }
    a:hover { border-color: var(--u-brand); }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    span { flex: 1; min-width: 0; }
    .mark { border-radius: 14px; flex: none; height: 56px; overflow: hidden; width: 56px; }
    .tile { background: #fff; }
    img { display: block; object-fit: contain; }
    b { display: block; font-size: 1.15rem; }
    svg { fill: none; flex: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 24px; }
  `],
})
export class SwapServicesComponent { @Input() services: readonly Service[] = []; }

/** Where Boltz lets people take back a failed swap. */
export const BOLTZ_RESCUE: Service = { name: $localize`:@@mempool.swap.rescue:Refund at Boltz`, logo: BOLTZ.logo, does: $localize`:@@mempool.swap.rescue-key:Bring your rescue key`, url: 'https://boltz.exchange/rescue' };

export interface Way { heading: string; from: Kind; to: Kind; steps: readonly string[]; fails: string; services: readonly Service[]; }

/** One kind of swap: what goes in, what comes out, and what happens when it fails. */
@Component({
  selector: 'app-swap-way', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, SwapHeadComponent, SwapServicesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-swap-head [heading]="way.heading"></app-swap-head>
      <ol>
        <li><img [src]="way.from.logo" alt="" width="72" height="72"><b>{{ way.steps[0] }}</b></li>
        <li><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 21v-6a10 10 0 0 1 20 0v6" /><rect x="8" y="21" width="32" height="22" rx="5" /><path d="M24 29v6" /></svg><b>{{ way.steps[1] }}</b></li>
        <li><img [src]="way.to.logo" alt="" width="72" height="72"><b>{{ way.steps[2] }}</b></li>
      </ol>
      <p class="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 3-6.200M4 4v5h5" /></svg><span>{{ way.fails }}</span></p>
      <h2 i18n="@@mempool.swap.now">Swap now</h2>
      <app-swap-services [services]="way.services"></app-swap-services>
      <a class="stuck" [routerLink]="'/swaps/recover' | relativeUrl" i18n="@@mempool.swap.stuck">My swap is stuck</a>
    </div>
  `,
  styles: [`
    ol { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; gap: 0 8px; grid-template-columns: repeat(3, 1fr); list-style: none; margin: 0; padding: 28px 8px 24px; text-align: center; }
    li { align-items: center; display: flex; flex-direction: column; gap: 12px; position: relative; }
    li + li::before { border-top: 3px dashed var(--u-brand); content: ''; left: calc(-50% + 44px); position: absolute; right: calc(50% + 44px); top: 35px; }
    li img { background: #fff; border-radius: 50%; object-fit: contain; }
    li svg { background: var(--u-brand-subtle); border-radius: 50%; color: var(--u-brand); height: 72px; padding: 16px; width: 72px; }
    svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; }
    .back { align-items: center; display: flex; font-size: 1.15rem; font-weight: 600; gap: 12px; justify-content: center; margin: 20px 0; }
    .back svg { color: var(--u-state-proven); flex: none; height: 32px; stroke-width: 2; width: 32px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 28px 0 12px; }
    .stuck { align-items: center; color: var(--u-text-primary); display: flex; justify-content: center; margin-top: 16px; min-height: 48px; text-decoration: underline; }
  `],
})
export class SwapWayComponent { @Input({ required: true }) way!: Way; }
