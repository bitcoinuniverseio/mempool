import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { observeStaking } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, StakingProtocolParameters } from './bitcoin-staking.service';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, lasts } from './staking-look';

@Component({
  selector: 'app-staking-parameters',
  standalone: true,
  imports: [PageStateComponent, CommonModule, StakingHeadComponent, StakingOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="What are the rules?" i18n-heading="@@mempool.stake-rules.what-are-the-rules"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot read the rules yet"></app-staking-off>
      <p *ngIf="!loading && !error && !parameters.length" class="mid quiet" i18n="@@mempool.stake-rules.no-rules-yet">No rules yet.</p>
      <section *ngFor="let p of parameters" class="panel">
        <h2>{{ p.is_active ? txt.rulesNow : txt.notInUse }}</h2>
        <dl class="lines"><dt i18n="@@mempool.stake-rules.you-can-lock">You can lock</dt><dd i18n="@@mempool.stake-rules.n-to-n-btc">{{ btc(p.min_staking_amount_sat) }} to {{ btc(p.max_staking_amount_sat) }} BTC</dd><dt i18n="@@mempool.stake-rules.for">For</dt><dd>{{ p.min_staking_time_blocks === p.max_staking_time_blocks ? lasts(p.max_staking_time_blocks) : lasts(p.min_staking_time_blocks) + ' to ' + lasts(p.max_staking_time_blocks) }}</dd><dt i18n="@@mempool.stake-rules.leave-early-wait">Leave early, wait</dt><dd>{{ lasts(p.unbonding_time_blocks) }}</dd><dt i18n="@@mempool.stake-rules.counts-after">Counts after</dt><dd i18n="@@mempool.stake-rules.n-blocks">{{ p.confirmation_depth | number }} blocks</dd></dl>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="keys"><dt i18n="@@mempool.stake-rules.version">Version</dt><dd>{{ p.version_id }}</dd><dt i18n="@@mempool.light-scan.from-block">From block</dt><dd>{{ p.activation_height | number }}</dd><dt i18n="@@mempool.stake-rules.committee">Committee</dt><dd i18n="@@mempool.stake-rules.n-of-n-must-sign">{{ p.covenant_quorum?.required }} of {{ p.covenant_quorum?.total }} must sign</dd><dt i18n="@@mempool.stake-rules.penalties-go-to">Penalties go to</dt><dd>{{ p.slashing_burn_script }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [STAKING_STYLES],
})
export class StakingParametersComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    rulesNow: $localize`:@@mempool.stake-rules.rules-now:Rules now`,
    notInUse: $localize`:@@mempool.stake-rules.not-in-use:Not in use`,
  };
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  parameters: StakingProtocolParameters[] = [];
  readonly lasts = lasts;
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  /** Exact, with no trailing zeros. */
  btc(sats: number | null | undefined): string {
    return Number.isSafeInteger(sats) ? (sats / 1e8).toLocaleString('en-US', { maximumFractionDigits: 8 }) : 'Not known';
  }

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.parameters = [];this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getParameters$(), data => {this.parameters=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.parameters=[];this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
