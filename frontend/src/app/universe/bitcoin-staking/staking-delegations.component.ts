import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, StakingDelegation } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, btc, lasts, phaseOf, phaseSays } from './staking-look';

@Component({
  selector: 'app-staking-delegations',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, StakingHeadComponent, StakingOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="Stakes" i18n-heading="@@mempool.stake-prov.stakes"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot list stakes yet"></app-staking-off>
      <p *ngIf="!loading && !error && !delegations.length" class="mid quiet" i18n="@@mempool.stakes.no-stakes-yet">No stakes yet.</p>
      <ul class="rows">
        <li *ngFor="let d of delegations"><a [routerLink]="['/protocols/bitcoin-staking/delegation' | relativeUrl, d.delegation_id]"><span><b>{{ btc(d.staking_amount_sat) }}</b><small i18n="@@mempool.stakes.lock-n">Lock: {{ lasts(d.staking_timelock_blocks) }}</small></span><span class="key"><i [ngClass]="phase(d.state)" aria-hidden="true"></i>{{ says(d.state) }}</span></a></li>
      </ul>
    </div>
  `,
  styles: [STAKING_STYLES],
})
export class StakingDelegationsComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  delegations: StakingDelegation[] = [];
  readonly btc = btc;
  readonly lasts = lasts;
  readonly phase = phaseOf;
  readonly says = phaseSays;
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.delegations = [];this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getDelegations$(), data => {this.delegations=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.delegations=[];this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
