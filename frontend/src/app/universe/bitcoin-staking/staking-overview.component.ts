import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, BitcoinStakingOverview } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, StakingFindComponent, StakingPictureComponent, btc, phases } from './staking-look';

@Component({
  selector: 'app-staking-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, StakingHeadComponent, StakingOffComponent, StakingFindComponent, StakingPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="Lock bitcoin, help another chain" i18n-heading="@@mempool.stake-home.lock-bitcoin-help-another-chain"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="Your bitcoin stays on Bitcoin" [risk]="true"></app-staking-off>
      <ng-container *ngIf="!loading && overview">
        <section class="panel">
          <app-staking-picture></app-staking-picture>
          <p class="big">{{ btc(overview.total_staked_sat) }}</p>
          <p class="quiet" i18n="@@mempool.stake-home.locked-right-now">locked right now</p>
          <div class="split" *ngIf="parts.length" aria-hidden="true"><i *ngFor="let p of parts" [ngClass]="p.phase" [style.flex-grow]="p.count"></i></div>
          <ul class="rows"><li *ngFor="let p of parts"><div><span class="key"><i [ngClass]="p.phase" aria-hidden="true"></i>{{ p.name }}</span><span>{{ p.count | number }}</span></div></li></ul>
        </section>
        <section class="panel"><app-staking-find></app-staking-find></section>
        <section class="panel">
          <h2>{{ overview.slashed_providers_count > 0 ? penalised(overview.slashed_providers_count) : say.noPenaltyReported }}</h2>
          <p i18n="@@mempool.stake-home.n-providers-vote-for-you-if-yours">{{ overview.total_finality_providers | number }} providers vote for you. If yours cheats, you can lose part of your bitcoin.</p>
          <a class="btn btn-primary" [routerLink]="'/protocols/bitcoin-staking/finality-providers' | relativeUrl" i18n="@@mempool.stake-home.see-the-providers">See the providers</a>
          <a class="btn btn-outline-primary" [routerLink]="'/protocols/bitcoin-staking/reconciliation' | relativeUrl" i18n="@@mempool.stake-home.compare-both-chains">Compare both chains</a>
        </section>
      </ng-container>
    </div>
  `,
  styles: [STAKING_STYLES],
})
export class StakingOverviewComponent implements OnInit, OnDestroy {
  penalised(count: number): string { return $localize`:@@mempool.stake-home.penalised:${count.toLocaleString('en-US')}:n: penalised`; }
  /** Words the page switches between. */
  readonly say = {
    noPenaltyReported: $localize`:@@mempool.stake-home.no-penalty-reported:No penalty reported`,
  };
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  overview: BitcoinStakingOverview | null = null;
  readonly btc = btc;
  get parts(): ReturnType<typeof phases> { return phases(this.overview?.delegation_states_summary); }
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.overview = null;this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getOverview$(), data => {this.overview=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.overview=null;this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
