import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription, combineLatest } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, StakingDelegation } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, StakingPictureComponent, btc, lasts, phaseOf, phaseSays } from './staking-look';

@Component({
  selector: 'app-staking-delegation-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, StakingHeadComponent, StakingOffComponent, StakingPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="One stake"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot read this stake yet"></app-staking-off>
      <section *ngIf="!loading && delegation" class="panel">
        <app-staking-picture></app-staking-picture>
        <p class="big">{{ btc(delegation.staking_amount_sat) }}</p>
        <h2 [class.bad]="phase(delegation.state) === 'lost' || phase(delegation.state) === 'bad'" [class.good]="phase(delegation.state) === 'free'">{{ says(delegation.state) }}</h2>
        <dl class="lines"><dt>From block</dt><dd>{{ delegation.start_height | number }}</dd><dt>Until block</dt><dd>{{ delegation.end_height | number }}</dd><dt>Locked for</dt><dd>{{ lasts(delegation.staking_timelock_blocks) }}</dd></dl>
        <a class="btn btn-primary" [routerLink]="['/tx' | relativeUrl, delegation.staking_txid]">See the locking payment</a>
        <a *ngIf="delegation.unbonding_txid" class="btn btn-outline-primary" [routerLink]="['/tx' | relativeUrl, delegation.unbonding_txid]">See the return</a>
        <a *ngIf="delegation.slashing_txid" class="btn btn-outline-primary" [routerLink]="['/tx' | relativeUrl, delegation.slashing_txid]">See the penalty</a>
        <details><summary>Details</summary><dl class="keys"><dt>Staker</dt><dd>{{ delegation.staker_pk }}</dd><dt>Providers</dt><dd *ngFor="let fp of delegation.finality_provider_pks">{{ fp }}</dd><dt>Committee signatures</dt><dd>{{ delegation.covenant_signatures_count }} of {{ delegation.covenant_signatures_required }}</dd></dl><p class="quiet">As reported. We did not check the script.</p></details>
      </section>
    </div>
  `,
  styles: [STAKING_STYLES],
})
export class StakingDelegationDetailComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  delegation: StakingDelegation | null = null;
  readonly btc = btc;
  readonly lasts = lasts;
  readonly phase = phaseOf;
  readonly says = phaseSays;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(combineLatest([this.stakingApi.networkChanges$, this.route.paramMap]), () => {this.delegation = null;this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getDelegationById$(this.route.snapshot.paramMap.get('delegationId') || ''), data => {this.delegation=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.delegation=null;this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
