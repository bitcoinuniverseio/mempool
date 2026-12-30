import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, FinalityProvider } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, btc } from './staking-look';
import { penalty } from './staking-view';

@Component({
  selector: 'app-staking-finality-providers',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, StakingHeadComponent, StakingOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="Who votes for me?" i18n-heading="@@mempool.stake-who.who-votes-for-me"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot list providers yet"></app-staking-off>
      <p *ngIf="!loading && !error && !providers.length" class="mid quiet" i18n="@@mempool.stake-who.no-providers-yet">No providers yet.</p>
      <ul class="cards">
        <li *ngFor="let p of providers"><a [routerLink]="['/protocols/bitcoin-staking/finality-provider' | relativeUrl, p.provider_id]">
          <span class="who"><span class="face" aria-hidden="true">{{ (p.moniker || '?').slice(0, 1) }}</span><b>{{ p.moniker || say.noName }}</b></span>
          <dl class="lines"><dt i18n="@@mempool.stake-who.trusted-with">Trusted with</dt><dd>{{ btc(p.active_tvl_sat) }}</dd><dt i18n="@@mempool.payjoin-check.fee">Fee</dt><dd>{{ p.commission_rate_percent == null ? say.notKnown : p.commission_rate_percent + '%' }}</dd><dt i18n="@@mempool.connect.online">Online</dt><dd>{{ p.uptime_percent == null ? say.notKnown : p.uptime_percent + '%' }}</dd><dt i18n="@@mempool.stake-who.penalty">Penalty</dt><dd [class.bad]="p.is_slashed === true">{{ penalty(p.is_slashed) }}</dd></dl>
        </a></li>
      </ul>
    </div>
  `,
  styles: [STAKING_STYLES, `
    .cards { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto; max-width: 960px; padding: 0; }
    .cards a { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 16px; height: 100%; padding: 20px 16px; text-decoration: none; }
    .cards a:hover { border-color: var(--u-brand); }
    .who { align-items: center; display: flex; font-size: 1.15rem; gap: 12px; min-width: 0; overflow-wrap: anywhere; }
    .face { background: var(--u-brand-subtle); border-radius: 14px; color: var(--u-brand); display: grid; flex: none; font-size: 1.4rem; font-weight: 700; height: 48px; place-items: center; width: 48px; }
  `],
})
export class StakingFinalityProvidersComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    noName: $localize`:@@mempool.stake-who.no-name:No name`,
    notKnown: $localize`:@@mempool.absp.not-known:Not known`,
  };
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  providers: FinalityProvider[] = [];
  readonly btc = btc;
  readonly penalty = penalty;
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.providers = [];this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getFinalityProviders$(), data => {this.providers=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.providers=[];this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
