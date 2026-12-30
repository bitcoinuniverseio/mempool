import { observeStaking, reconciliationLabel } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService } from './bitcoin-staking.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { STAKING_STYLES, StakingHeadComponent, StakingOffComponent, btc } from './staking-look';

@Component({
  selector: 'app-staking-reconciliation',
  standalone: true,
  imports: [PageStateComponent, CommonModule, StakingHeadComponent, StakingOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-staking-head heading="Do both chains agree?" i18n-heading="@@mempool.stake-both.do-both-chains-agree"></app-staking-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-staking-off *ngIf="off" says="We cannot compare the chains yet"></app-staking-off>
      <section *ngIf="!loading && result" class="panel">
        <h2>{{ says }}</h2>
        <dl class="bars">
          <div><dt i18n="@@mempool.stake-both.locked-on-bitcoin">Locked on Bitcoin</dt><dd>{{ btc(result.total_btc_stake_sat) }}</dd><span class="track" aria-hidden="true"><i [style.width.%]="part(result.total_btc_stake_sat)"></i></span></div>
          <div><dt i18n="@@mempool.stake-both.counted-by-the-other-chain">Counted by the other chain</dt><dd>{{ btc(result.total_consumer_voting_power_sat) }}</dd><span class="track" aria-hidden="true"><i class="other" [style.width.%]="part(result.total_consumer_voting_power_sat)"></i></span></div>
        </dl>
        <p class="quiet" i18n="@@mempool.stake-both.as-reported-the-same-total-does-no">As reported. The same total does not prove every stake matches.</p>
      </section>
    </div>
  `,
  styles: [STAKING_STYLES, `
    .bars { display: grid; gap: 18px; margin: 0; width: 100%; }
    .bars div { display: grid; gap: 6px; grid-template-columns: 1fr auto; text-align: left; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-weight: 700; margin: 0; }
    .track { background: var(--u-surface-inset); border-radius: 8px; grid-column: 1 / -1; height: 24px; overflow: hidden; }
    .track i { background: var(--u-brand); display: block; height: 100%; }
    .track .other { background: var(--u-border-strong); }
  `],
})
export class StakingReconciliationComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  /** The server has no staking source, which is not a failed read. */
  off = false;
  result: any = null;
  readonly btc = btc;
  get says(): string { return ({ 'Reported totals equal': $localize`:@@mempool.stake-both.both-report-the-same-total:Both report the same total`, 'Reported totals differ': $localize`:@@mempool.stake-both.the-totals-differ:The totals differ` } as Record<string, string>)[reconciliationLabel(this.result)] ?? $localize`:@@mempool.absp.not-known:Not known`; }
  part(sats: number): number {
    const both = [this.result?.total_btc_stake_sat, this.result?.total_consumer_voting_power_sat].filter(n => Number.isSafeInteger(n) && n >= 0);
    return Number.isSafeInteger(sats) && sats >= 0 ? sats / Math.max(1, ...both) * 100 : 0;
  }
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.result = null;this.loading=true;this.off=false;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.reconcile$('babylon-pos-hub-1'), data => {this.result=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.result=null;this.off=sourceOff(err);this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
