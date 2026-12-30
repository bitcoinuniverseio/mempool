import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { PayjoinApiService, PayjoinOverview } from './payjoin.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface Coin { who: string; btc: string; y: number }
interface Way { name: string; alt: string; ins: Coin[]; outs: Coin[]; seen: string; hidden: boolean }

/**
 * The same payment made twice: 0.01 from a coin of 0.05, without the fee.
 * In a Payjoin the shop adds a coin of 0.02, so 0.01 is not among the outputs.
 */
const SHOP = $localize`:@@mempool.pj-home.shop:Shop`;
export const WAYS: Way[] = [
  {
    name: $localize`:@@mempool.pj-home.normal:Normal payment`, alt: $localize`:@@mempool.pj-home.alt-normal:You put in 0.05. The shop gets 0.01 and you get 0.04 back.`, hidden: false,
    ins: [{ who: $localize`:@@mempool.pj-home.you:You`, btc: '0.05', y: 62 }], outs: [{ who: SHOP, btc: '0.01', y: 28 }, { who: $localize`:@@mempool.pj-home.you:You`, btc: '0.04', y: 96 }],
    seen: $localize`:@@mempool.pj-home.seen-normal:Others can guess you paid 0.01`,
  },
  {
    name: 'Payjoin', alt: $localize`:@@mempool.pj-home.alt-pj:You put in 0.05 and the shop puts in 0.02. The shop gets 0.03 and you get 0.04 back.`, hidden: true,
    ins: [{ who: $localize`:@@mempool.pj-home.you:You`, btc: '0.05', y: 28 }, { who: SHOP, btc: '0.02', y: 96 }], outs: [{ who: SHOP, btc: '0.03', y: 28 }, { who: $localize`:@@mempool.pj-home.you:You`, btc: '0.04', y: 96 }],
    seen: $localize`:@@mempool.pj-home.seen-pj:The 0.01 shows up nowhere`,
  },
];

@Component({
  selector: 'app-payjoin-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl payjoin">
      <h1 i18n="@@mempool.pj-home.hide-what-you-paid">Hide what you paid</h1>
      <p class="lead-in" i18n="@@mempool.pj-home.with-payjoin-the-shop-adds-a-coin">With Payjoin, the shop adds a coin to your payment.</p>

      <div class="ways">
        <figure *ngFor="let way of ways" [class.good]="way.hidden">
          <h2>{{ way.name }}</h2>
          <svg class="flow" viewBox="0 0 320 152" role="img" [attr.aria-label]="way.alt">
            <path *ngFor="let coin of way.ins" class="way" [attr.d]="'M122 ' + (coin.y + 14) + 'C146 ' + (coin.y + 14) + ' 140 76 160 76'" />
            <path *ngFor="let coin of way.outs" class="way" [attr.d]="'M160 76C180 76 174 ' + (coin.y + 14) + ' 198 ' + (coin.y + 14)" />
            <g *ngFor="let coin of way.ins" [class.shop]="coin.who === shop"><rect x="2" [attr.y]="coin.y - 12" width="120" height="52" rx="10" /><image href="/resources/universe/chains/bitcoin.svg" x="12" [attr.y]="coin.y - 2" width="32" height="32" /><text x="52" [attr.y]="coin.y + 11">{{ coin.who }}</text><text class="much" x="52" [attr.y]="coin.y + 30">{{ coin.btc }}</text></g>
            <g *ngFor="let coin of way.outs" [class.shop]="coin.who === shop"><rect x="198" [attr.y]="coin.y - 12" width="120" height="52" rx="10" /><image href="/resources/universe/chains/bitcoin.svg" x="208" [attr.y]="coin.y - 2" width="32" height="32" /><text x="248" [attr.y]="coin.y + 11">{{ coin.who }}</text><text class="much" x="248" [attr.y]="coin.y + 30">{{ coin.btc }}</text></g>
          </svg>
          <figcaption><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" /><path *ngIf="way.hidden" d="M4 3l16 18" /></svg>{{ way.seen }}</figcaption>
        </figure>
      </div>
      <p class="example" i18n="@@mempool.pj-home.example-in-btc-without-the-fee">Example in BTC, without the fee.</p>

      <nav aria-label="Payjoin tools" i18n-aria-label="@@mempool.pj-home.payjoin-tools">
        <a [routerLink]="'/payments/payjoin/compatibility' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h16v13H3zM3 7l12-4v4M15 13.500h4" /></svg><strong i18n="@@mempool.pj-home.find-a-wallet">Find a wallet</strong><span i18n="@@mempool.pj-home.which-ones-can-do-this">Which ones can do this.</span></a>
        <a [routerLink]="'/payments/payjoin/playground' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l12 8-12 8z" /></svg><strong i18n="@@mempool.pj-home.practice">Practice</strong><span i18n="@@mempool.pj-home.no-real-money">No real money.</span></a>
        <a [routerLink]="'/payments/payjoin/analyze' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.500 3 8 7 10 4-2 7-5.500 7-10V6zM9 12l2 2 4-4.500" /></svg><strong i18n="@@mempool.pj-home.check-a-payjoin">Check a Payjoin</strong><span i18n="@@mempool.pj-home.before-you-sign">Before you sign.</span></a>
      </nav>
      <p class="relays" *ngIf="overview?.active_directories_count > 0"><a [routerLink]="'/payments/payjoin/directory' | relativeUrl">{{ online(overview.active_directories_count) }}</a></p>
    </div>
  `,
  styles: [`
    .payjoin { max-width: 960px; padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0; text-align: center; }
    .lead-in { font-size: 1.125rem; margin: .5rem 0 1.5rem; text-align: center; }
    .ways { display: grid; gap: 1rem; }
    figure { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); margin: 0; padding: 1.25rem 1rem; }
    .good { border: 2px solid var(--u-brand); }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0 0 .5rem; text-align: center; }
    .flow { display: block; margin: 0 auto; max-width: 420px; width: 100%; }
    .flow rect { fill: var(--u-brand-subtle); stroke: var(--u-brand); stroke-width: 2; }
    .flow .shop rect { fill: var(--u-surface-inset); stroke: var(--u-text-secondary); }
    .way { fill: none; stroke: var(--u-text-secondary); stroke-width: 2; }
    text { fill: var(--u-text-primary); font-size: 14px; }
    .much { font-size: 17px; font-weight: 700; }
    figcaption { align-items: center; display: flex; font-size: 1.125rem; font-weight: 600; gap: .5rem; justify-content: center; margin-top: .75rem; }
    figcaption svg { fill: none; flex: none; height: 28px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 28px; }
    .example { color: var(--u-text-secondary); margin: .75rem 0 0; text-align: center; }
    nav { display: grid; gap: 1rem; margin: 2rem 0 1rem; }
    nav a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); column-gap: 1rem; display: grid; grid-template-columns: 48px 1fr; padding: 1.25rem; text-decoration: none; }
    nav a:hover { border-color: var(--u-brand); }
    nav svg { fill: none; grid-row: span 2; height: 48px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 48px; }
    nav strong { font-size: 1.25rem; }
    @media (min-width: 768px) { .ways { grid-template-columns: 1fr 1fr; } }
    @media (min-width: 992px) { nav { grid-template-columns: repeat(3, 1fr); } nav a { align-content: start; grid-template-columns: 1fr; justify-items: center; row-gap: .5rem; text-align: center; } nav svg { grid-row: auto; } }
    .relays { margin: 0; text-align: center; }
    .relays a { align-items: center; color: var(--u-text-primary); display: inline-flex; min-height: 44px; text-decoration: underline; }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  `],
})
export class PayjoinOverviewComponent implements OnInit, OnDestroy {
  online(count: number): string { return count === 1 ? $localize`:@@mempool.pj-home.relay:1 relay online` : $localize`:@@mempool.pj-home.relays:${count.toLocaleString('en-US')}:n: relays online`; }
  readonly ways = WAYS;
  readonly shop = SHOP;
  /** Only adds the relay count. The page is complete without it. */
  overview: PayjoinOverview | null = null;
  private sub?: Subscription;

  constructor(private api: PayjoinApiService, private cd: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.sub = this.api.getOverview$().subscribe({ next: data => { this.overview = data; this.cd.markForCheck(); }, error: () => undefined });
  }
  ngOnDestroy(): void { this.sub?.unsubscribe(); }
}
