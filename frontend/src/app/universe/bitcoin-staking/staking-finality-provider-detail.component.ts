import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, FinalityProvider } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, btc } from './staking-look';

@Component({
  selector: 'app-staking-finality-provider-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, StakingHeadComponent, StakingOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head [heading]="provider?.moniker || txt.provider"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot read this provider yet"></app-staking-off>
      <section *ngIf="!loading && provider" class="panel">
        <p class="big">{{ btc(provider.active_tvl_sat) }}</p>
        <p class="quiet" i18n="@@mempool.stake-prov.trusted-with-this-provider">trusted with this provider</p>
        <h2 [class.bad]="provider.is_slashed === true">{{ provider.is_slashed === false ? txt.noPenaltyReported : provider.is_slashed === true ? txt.reportedPenalised : txt.penaltiesNotKnown }}</h2>
        <dl class="lines"><dt i18n="@@mempool.send.fee">Fee</dt><dd>{{ provider.commission_rate_percent == null ? txt.notKnown : provider.commission_rate_percent + '%' }}</dd><dt i18n="@@mempool.stake-prov.online">Online</dt><dd>{{ provider.uptime_percent == null ? txt.notKnown : provider.uptime_percent + '%' }}</dd><dt i18n="@@mempool.stake-prov.stakes">Stakes</dt><dd>{{ provider.delegations_count == null ? txt.notKnown : (provider.delegations_count | number) }}</dd></dl>
        <p i18n="@@mempool.stake-prov.if-it-votes-twice-for-different-bl">If it votes twice for different blocks, you can lose part of your bitcoin.</p>
        <a class="btn btn-primary" [routerLink]="'/protocols/bitcoin-staking/finality-providers' | relativeUrl" i18n="@@mempool.stake-prov.compare-providers">Compare providers</a>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.stake-prov.bitcoin-key">Bitcoin key</dt><dd>{{ provider.btc_pk }}</dd><dt i18n="@@mempool.stake-prov.voting-key">Voting key</dt><dd>{{ provider.eots_public_key }}</dd><dt i18n="@@mempool.upgrade.since">Since</dt><dd>{{ provider.first_registered_at | date:'mediumDate' }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [STAKING_STYLES],
})
export class StakingFinalityProviderDetailComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    noPenaltyReported: $localize`:@@mempool.stake-who.no-penalty-reported:No penalty reported`,
    reportedPenalised: $localize`:@@mempool.stake-who.reported-penalised:Reported penalised`,
    penaltiesNotKnown: $localize`:@@mempool.stake-who.penalties-not-known:Penalties not known`,
    notKnown: $localize`:@@mempool.stuck.not-known:Not known`,
    provider: $localize`:@@mempool.receipt.provider:Provider`,
  };
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  provider: FinalityProvider | null = null;
  readonly btc = btc;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(combineLatest([this.stakingApi.networkChanges$, this.route.paramMap]), () => {this.provider = null;this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getFinalityProviderById$(this.route.snapshot.paramMap.get('providerId') || ''), data => {this.provider=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.provider=null;this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
