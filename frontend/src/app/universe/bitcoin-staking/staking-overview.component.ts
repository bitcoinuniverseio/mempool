import { observeStaking, slashingLabel, reconciliationLabel } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, BitcoinStakingOverview } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-staking-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Bitcoin staking</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.current_protocol_parameter_version }}
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Bitcoin staked with Babylon, its providers and penalties.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/protocols/bitcoin-staking' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/delegations' | relativeUrl">Delegations</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/finality-providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/parameters' | relativeUrl">Settings</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/evidence' | relativeUrl">Penalties</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/reconciliation' | relativeUrl">Cross-check</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        {{ error }}
      </div>

      <div *ngIf="!loading && overview" class="row g-4">
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Staked</div>
            <div class="fs-4 fw-bold mt-1 text-success">{{ overview.total_staked_sat ?? 'Unknown' }} sats</div>
            <div class="small text-muted mt-1">{{ overview.total_active_delegations }} active stakes</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Providers</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_finality_providers }}</div>
            <div class="small text-muted mt-1">Validators</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Penalized</div>
            <div class="fs-4 fw-bold mt-1" [ngClass]="overview.slashed_providers_count > 0 ? 'text-danger' : 'text-success'">
              {{ overview.slashed_providers_count }}
            </div>
            <div class="small text-muted mt-1">As reported</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Penalty proofs</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.recent_slashing_evidences_count }}</div>
            <div class="small text-muted mt-1">Records</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 m-0">Stakes by status</h2>
              <a [routerLink]="'/protocols/bitcoin-staking/delegations' | relativeUrl" class="small text-decoration-none">View stakes &rarr;</a>
            </div>
            <div class="row g-2">
              <div *ngFor="let state of delegationStates" class="col-6 col-md-4">
                <div class="p-2 border rounded bg-body">
                  <div class="text-muted small font-monospace">{{ state }}</div>
                  <div class="fs-5 fw-bold font-monospace">{{ overview.delegation_states_summary[state] ?? 'Unknown' }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">How it works</h2>
            <p class="small text-muted mb-0">
              Bitcoin stays locked in your own Bitcoin script. It is not bridged.
            </p>
            <div class="mt-3">
              <a [routerLink]="'/protocols/bitcoin-staking/evidence' | relativeUrl" class="btn btn-outline-danger btn-sm w-100">
                Check a penalty proof &rarr;
              </a>
            </div>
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
export class StakingOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: BitcoinStakingOverview | null = null;
  delegationStates = [
    'active',
    'unbonding_requested',
    'unbonding_active',
    'unbonded',
    'withdrawn',
    'expired',
    'slashed_pending',
    'slashed',
    'overflow_rejected',
    'under_min_stake',
    'over_max_stake',
    'invalid_script',
    'invalid_covenant_sigs',
    'reorg_rolled_back',
    'conflicting_eots',
    'unknown_orphan',
    'registered',
    'submitted',
  ];
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  readonly slashingLabel = slashingLabel;
  readonly reconciliationLabel = reconciliationLabel;
  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.overview = null;this.loading=true;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getOverview$(), data => {this.overview=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.overview=null;this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
