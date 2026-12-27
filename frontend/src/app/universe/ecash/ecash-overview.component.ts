import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { EcashApiService, EcashOverview } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ECASH_STYLES, EcashHeadComponent } from './ecash-look';

@Component({
  selector: 'app-ecash-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, EcashHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-ecash-head heading="Cash on your phone, backed by bitcoin" i18n-heading="@@mempool.ecash-home.cash-on-your-phone-backed-by-bitco"></app-ecash-head>
      <section class="panel">
        <svg class="picture" viewBox="0 0 340 128" role="img" aria-label="A mint keeps the bitcoin and gives you ecash. You hand the ecash to a friend." i18n-aria-label="@@mempool.ecash-home.a-mint-keeps-the-bitcoin-and-gives">
          <path d="M12 52h64L44 26zM18 52v44h52V52M32 60v28M44 60v28M56 60v28M10 104h68" /><image href="/resources/universe/chains/bitcoin.svg" x="32" y="104" width="24" height="24" />
          <path class="hot" d="M90 70h32M114 62l8 8-8 8" />
          <rect class="hot tint" x="134" y="42" width="76" height="52" rx="8" /><circle class="hot" cx="172" cy="68" r="13" /><path class="hot" d="M146 54h4M194 82h4" />
          <path class="hot" d="M222 70h32M246 62l8 8-8 8" />
          <circle cx="294" cy="46" r="15" /><path d="M268 96c0-34 52-34 52 0" />
        </svg>
        <h2 i18n="@@mempool.ecash-home.how-much-is-my-ecash-worth">How much is my ecash worth?</h2>
        <a class="btn btn-primary" [routerLink]="'/ecash/inspect' | relativeUrl" i18n="@@mempool.ecash-check.check-my-ecash">Check my ecash</a>
        <p class="quiet" i18n="@@mempool.ecash-home.the-mint-keeps-the-bitcoin-if-it-d">The mint keeps the bitcoin. If it disappears, your ecash is worth nothing.</p>
      </section>
      <h2 class="mid" i18n="@@mempool.ecash-home.who-keeps-the-bitcoin">Who keeps the bitcoin?</h2>
      <div class="cards">
        <section><div class="who"><img src="/resources/universe/brands/cashu.png" width="52" height="52" alt=""><span><b>Cashu</b><small>{{ count(overview?.total_cashu_mints, 'mint', 'mints') }}</small></span></div><p i18n="@@mempool.ecash-home.one-operator-keeps-it">One operator keeps it.</p><a class="btn btn-outline-primary" [routerLink]="'/ecash/cashu' | relativeUrl" i18n="@@mempool.ecash-home.see-cashu-mints">See Cashu mints</a></section>
        <section><div class="who"><img src="/resources/universe/brands/fedimint.png" width="52" height="52" alt=""><span><b>Fedimint</b><small>{{ count(overview?.total_fedimint_federations, 'group', 'groups') }}</small></span></div><p i18n="@@mempool.ecash-home.a-group-keeps-it-together">A group keeps it together.</p><a class="btn btn-outline-primary" [routerLink]="'/ecash/fedimint' | relativeUrl" i18n="@@mempool.ecash-home.see-fedimint-groups">See Fedimint groups</a></section>
      </div>
    </div>
  `,
  styles: [ECASH_STYLES, `
    .picture { color: var(--u-text-secondary); fill: none; max-width: 440px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .tint { fill: var(--u-brand-subtle); }
  `],
})
export class EcashOverviewComponent implements OnInit, OnDestroy {
  overview: EcashOverview | null = null;
  loading = true;
  error: string | null = null;
  /** Nothing instead of a zero when nobody counted. */
  count(n: number | null | undefined, one: string, many: string): string { return Number.isInteger(n) ? n!.toLocaleString('en-US') + ' ' + (n === 1 ? one : many) : ''; }
  private sub = new Subscription();

  constructor(
    private api: EcashApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getOverview$().subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = err?.error?.error || err?.message || 'Failed to load ecash overview';
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
