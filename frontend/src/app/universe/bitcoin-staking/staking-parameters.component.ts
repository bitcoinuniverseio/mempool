import { observeStaking, slashingLabel, reconciliationLabel } from './staking-view';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { BitcoinStakingApiService, StakingProtocolParameters } from './bitcoin-staking.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-staking-parameters',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Staking settings</h1>
          <span class="badge bg-secondary" *ngIf="parameters.length > 0">
            {{ parameters.length }} versions
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Babylon staking rules by version: limits, lock times and keys.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/delegations' | relativeUrl">Delegations</a>
          <a class="nav-link" [routerLink]="'/protocols/bitcoin-staking/finality-providers' | relativeUrl">Providers</a>
          <a class="nav-link active" [routerLink]="'/protocols/bitcoin-staking/parameters' | relativeUrl">Settings</a>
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

      <div *ngIf="!loading && parameters.length > 0" class="row g-4">
        <div *ngFor="let p of parameters" class="col-12 col-lg-6">
          <div class="card p-4 h-100 bg-body-tertiary border">
            <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
              <div>
                <h2 class="h5 mt-1 mb-1 font-monospace">{{ p.version_id }}</h2>
                <div class="small text-muted font-monospace">Starts at block #{{ p.activation_height }}</div>
              </div>
              <span class="badge" [ngClass]="p.is_active ? 'bg-success' : 'bg-secondary'">
                {{ p.is_active ? 'Active' : 'Upcoming' }}
              </span>
            </div>

            <dl class="row mb-0 my-3 small">
              <dt class="col-sm-6 text-muted">Lock time</dt>
              <dd class="col-sm-6 font-monospace">{{ p.min_staking_time_blocks }} to {{ p.max_staking_time_blocks }} blocks</dd>

              <dt class="col-sm-6 text-muted">Unstake wait</dt>
              <dd class="col-sm-6 font-monospace">{{ p.unbonding_time_blocks }} blocks</dd>

              <dt class="col-sm-6 text-muted">Stake size</dt>
              <dd class="col-sm-6 font-monospace">{{ btc(p.min_staking_amount_sat) }} to {{ btc(p.max_staking_amount_sat) }} BTC</dd>

              <dt class="col-sm-6 text-muted">Confirmations</dt>
              <dd class="col-sm-6 font-monospace">{{ p.confirmation_depth }} blocks</dd>

              <dt class="col-sm-6 text-muted">Committee</dt>
              <dd class="col-sm-6 font-monospace">{{ p.covenant_quorum.required }} of {{ p.covenant_quorum.total }} keys</dd>
            </dl>

            <div class="mt-auto pt-3 border-top">
              <div class="text-muted small mb-1">Penalty script (not checked)</div>
              <div class="font-monospace small p-2 border rounded bg-body text-break">
                {{ p.slashing_burn_script }}
              </div>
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
export class StakingParametersComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  parameters: StakingProtocolParameters[] = [];
  private sub?: Subscription;

  constructor(
    private stakingApi: BitcoinStakingApiService,
    private cdr: ChangeDetectorRef
  ) {}

  /** Exact, with no trailing zeros. */
  btc(sats: number | null | undefined): string {
    return Number.isSafeInteger(sats) ? (sats / 1e8).toLocaleString('en-US', { maximumFractionDigits: 8 }) : 'Not known';
  }

  readonly slashingLabel = slashingLabel;
  readonly reconciliationLabel = reconciliationLabel;
  ngOnInit(): void {
    this.sub = observeStaking(this.stakingApi.networkChanges$, () => {this.parameters = [];this.loading=true;this.error=null;this.cdr.markForCheck();},
      () => this.stakingApi.getParameters$(), data => {this.parameters=data;this.loading=false;this.cdr.markForCheck();},
      err => {this.parameters=[];this.error=loadFailureMessage(classifyLoadFailure(err));this.loading=false;this.cdr.markForCheck();});
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
