import { observeStaking, slashingLabel, reconciliationLabel } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-staking-reconciliation',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Staking cross-check</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Match locked bitcoin with Babylon voting power.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/delegations' | relativeUrl">Delegations</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/finality-providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/parameters' | relativeUrl">Settings</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/evidence' | relativeUrl">Penalties</a>
          <a class="nav-link active" [routerLink]="'/protocols/bitcoin-staking/reconciliation' | relativeUrl">Cross-check</a>
        </nav>
      </header>

      <div *ngIf="error" class="alert alert-warning" role="alert">
        {{ error }}
      </div>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="!loading && result" class="row g-4">
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Chain</div>
            <div class="fs-4 fw-bold mt-1 font-monospace">{{ result.chain_name }}</div>
            <div class="small text-muted mt-1">Height #{{ result.consumer_app_height }}</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Bitcoin height</div>
            <div class="fs-4 fw-bold mt-1 font-monospace">#{{ result.btc_tip_height }}</div>
            <div class="small text-success mt-1">As reported</div>
          </div>
        </div>
        <div class="col-12 col-md-4">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Totals</div>
            <div class="fs-4 fw-bold text-success mt-1">{{ reconciliationLabel(result) }}</div>
            <div class="small text-muted mt-1">Equal totals do not prove a full match.</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Balances</h2>
            <div class="row g-3 mb-3">
              <div class="col-6">
                <div class="p-3 border rounded bg-body">
                  <div class="text-muted small">Bitcoin locked</div>
                  <div class="fs-4 fw-bold font-monospace">{{ result.total_btc_stake_sat ?? 'Unknown' }} sats</div>
                </div>
              </div>
              <div class="col-6">
                <div class="p-3 border rounded bg-body">
                  <div class="text-muted small">Voting power</div>
                  <div class="fs-4 fw-bold font-monospace">{{ result.total_consumer_voting_power_sat ?? 'Unknown' }} sats</div>
                </div>
              </div>
            </div>

            <div class="p-3 border rounded bg-body">
              <div class="d-flex justify-content-between">
                <span class="fw-bold">Unstaking in sync</span>
                <span class="badge bg-success font-monospace">{{ result.unbonding_sync_status | uppercase }}</span>
              </div>
              <p class="small text-muted mb-0 mt-1">
                As reported. Not checked here.
              </p>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Notes</h2>
            <div class="alert alert-success py-2 px-3 small mb-2">
              No mismatch check was run.
            </div>
            <p class="small text-muted mb-0">
              One snapshot from the source.
            </p>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: #fff; }
  `],
})
export class StakingReconciliationComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  result: any = null;
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  readonly slashingLabel = slashingLabel;
  readonly reconciliationLabel = reconciliationLabel;
  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.result = null;this.loading=true;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.reconcile$('babylon-pos-hub-1'), data => {this.result=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.result=null;this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
