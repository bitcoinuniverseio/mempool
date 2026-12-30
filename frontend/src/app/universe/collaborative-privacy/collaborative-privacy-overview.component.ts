import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { CollaborativePrivacyApiService, CollaborativeOverview } from './collaborative-privacy.service';
import { btcOf, wayToMix } from './mix-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl mixing">
      <h1 i18n="@@mempool.mix.hide-in-a-crowd">Hide in a crowd</h1>
      <p class="lead-in" i18n="@@mempool.mix.people-mix-equal-coins-in-one-paym">People mix equal coins in one payment. That is a CoinJoin.</p>

      <figure>
        <svg viewBox="0 0 320 236" role="img" aria-label="You, Ana and Ben each put in 0.05 BTC. Three equal coins of 0.05 come out, and nobody can see whose is whose." i18n-aria-label="@@mempool.mix.you-ana-and-ben-each-put-in-0-05-b">
          <ng-container *ngFor="let person of people; let i = index">
            <path class="way" [attr.d]="'M108 ' + (38 + i * 80) + 'C140 ' + (38 + i * 80) + ' 132 118 160 118C188 118 180 ' + (38 + i * 80) + ' 212 ' + (38 + i * 80)" />
            <g [class.you]="i === 0"><rect x="2" [attr.y]="10 + i * 80" width="106" height="56" rx="10" /><text x="12" [attr.y]="33 + i * 80">{{ person }}</text><text class="much" x="12" [attr.y]="54 + i * 80">0.05</text><image href="/resources/universe/chains/bitcoin.svg" x="70" [attr.y]="24 + i * 80" width="28" height="28" /></g>
            <g><rect x="212" [attr.y]="10 + i * 80" width="106" height="56" rx="10" /><text class="who" x="222" [attr.y]="35 + i * 80">?</text><text class="much" x="222" [attr.y]="56 + i * 80">0.05</text><image href="/resources/universe/chains/bitcoin.svg" x="284" [attr.y]="24 + i * 80" width="28" height="28" /></g>
          </ng-container>
          <circle cx="160" cy="118" r="20" /><path class="swap" d="M151 113h18l-5-5M169 123h-18l5 5" />
        </svg>
        <figcaption i18n="@@mempool.mix.which-one-is-yours-nobody-can-tell">Which one is yours? Nobody can tell.</figcaption>
      </figure>
      <p class="example" i18n="@@mempool.mix.example-in-btc-without-the-fee-lef">Example in BTC, without the fee. Leftover change can still give you away.</p>

      <a class="main" [routerLink]="'/privacy/collaborative/inspect' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500 21 21" /></svg><ng-container i18n="@@mempool.mix.was-my-payment-mixed">Was my payment mixed?</ng-container></a>

      <h2 i18n="@@mempool.mix.ways-to-mix">Ways to mix</h2>
      <nav aria-label="Ways to mix" i18n-aria-label="@@mempool.mix.ways-to-mix">
        <a [routerLink]="'/privacy/collaborative/wabisabi' | relativeUrl"><strong>WabiSabi</strong><span i18n="@@mempool.paylink.any-amount">Any amount</span></a>
        <a [routerLink]="'/privacy/collaborative/whirlpool' | relativeUrl"><strong>Whirlpool</strong><span i18n="@@mempool.mix.first-one-closed">First one closed</span></a>
        <a class="danger" [routerLink]="'/privacy/collaborative/joinmarket' | relativeUrl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20.500h20zM12 10v5M12 17.900v.100" /></svg><strong>JoinMarket</strong><span i18n="@@mempool.mix.unsafe">Unsafe</span></a>
      </nav>

      <ng-container *ngIf="overview?.recent_rounds?.length">
        <h2 i18n="@@mempool.mix.latest-mixes">Latest mixes</h2>
        <ul><li *ngFor="let r of overview.recent_rounds"><a [routerLink]="['/privacy/collaborative/round' | relativeUrl, r.round_id]"><strong>{{ btc(r.registered_amount_sats) }}</strong><span i18n="@@mempool.mix.n-crowd-of-n">{{ way(r.protocol) }}, crowd of {{ r.effective_anonymity_set_min | number }}</span></a></li></ul>
      </ng-container>
      <p class="more"><a [routerLink]="'/privacy/collaborative/coordinators' | relativeUrl" i18n="@@mempool.mix.who-runs-the-mixes">Who runs the mixes</a></p>
    </div>
  `,
  styles: [`
    .mixing { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin: 0; text-align: center; }
    .lead-in { font-size: 1.125rem; margin: .5rem 0 1.5rem; text-align: center; }
    figure { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); margin: 0; padding: 1rem; }
    figure svg { display: block; margin: 0 auto; max-width: clamp(480px, 45.7143vw, 672px); width: 100%; }
    rect { fill: var(--u-surface-inset); stroke: var(--u-text-secondary); stroke-width: 2; }
    .you rect { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    .way { fill: none; stroke: var(--u-text-secondary); stroke-width: 2; }
    circle { fill: var(--u-brand); }
    .swap { fill: none; stroke: var(--u-brand-contrast); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.4; }
    text { fill: var(--u-text-primary); font-size: 14px; }
    .much { font-size: 17px; font-weight: 700; }
    .who { fill: var(--u-brand); font-size: 21px; font-weight: 800; }
    figcaption { font-size: 1.25rem; font-weight: 700; margin-top: .75rem; text-align: center; }
    .example { color: var(--u-text-secondary); margin: .75rem 0 1.5rem; text-align: center; }
    a { color: var(--u-text-primary); }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    a.main { align-items: center; background: var(--u-brand); border-radius: var(--u-radius-md); color: var(--u-brand-contrast); display: flex; font-size: 1.125rem; font-weight: 700; gap: .625rem; justify-content: center; min-height: 56px; padding: .5rem 1rem; text-decoration: none; }
    a svg { fill: none; flex: none; height: 26px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 26px; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 2rem 0 .75rem; }
    nav { display: grid; gap: .75rem; }
    nav a, ul a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: flex; gap: .625rem; min-height: 60px; padding: .75rem 1rem; text-decoration: none; }
    nav a:hover, ul a:hover { border-color: var(--u-brand); }
    nav strong, ul strong { flex: 1; font-size: 1.125rem; }
    nav .danger { border-color: var(--u-state-unavailable); }
    .danger svg, .danger span { color: var(--u-state-unavailable); font-weight: 700; }
    ul { display: grid; gap: .75rem; list-style: none; margin: 0; padding: 0; }
    .more { margin: 1rem 0 0; text-align: center; }
    .more a { align-items: center; display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
  `],
})
export class CollaborativePrivacyOverviewComponent implements OnInit, OnDestroy {
  readonly btc = btcOf;
  readonly way = wayToMix;
  readonly people = ['You', 'Ana', 'Ben'];
  /** Only adds the latest mixes. The page is complete without them. */
  overview: CollaborativeOverview | null = null;
  private request?: Subscription;

  constructor(private api: CollaborativePrivacyApiService, private cd: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.request = this.api.getOverview$().subscribe({ next: overview => { this.overview = overview; this.cd.markForCheck(); }, error: () => undefined });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
