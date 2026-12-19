import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { RouterModule } from '@angular/router';
import { Subscription, catchError, of, switchMap } from 'rxjs';
import { SwapsApiService, SwapsOverview } from './swaps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-swaps-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SharedModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ['.text-muted { color: var(--u-text-muted) !important; }'],
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Swaps</h1>
          <span class="badge bg-secondary" *ngIf="overview && overview.active_providers_count != null">
            {{ overview.active_providers_count }} providers
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Swap between Bitcoin, Lightning and Liquid.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/swaps' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/swaps/submarine' | relativeUrl">Submarine</a>
          <a class="nav-link" [routerLink]="'/swaps/reverse' | relativeUrl">Reverse</a>
          <a class="nav-link" [routerLink]="'/swaps/chain' | relativeUrl">Chain</a>
          <a class="nav-link" [routerLink]="'/swaps/providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/swaps/inspect' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/swaps/recover' | relativeUrl">Recover</a>
          <a class="nav-link" [routerLink]="'/swaps/simulate' | relativeUrl">Try it</a>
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
        <div class="col-12 col-md-3" *ngIf="overview.total_swaps_observed != null">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Swaps</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_swaps_observed }}</div>
            
          </div>
        </div>
        <div class="col-12 col-md-3" *ngIf="overview.active_providers_count != null">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Providers</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.active_providers_count }}</div>
            
          </div>
        </div>
        <div class="col-12 col-md-3" *ngIf="overview.total_volume_sats != null">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Volume</div>
            <div class="fs-4 fw-bold mt-1">{{ (overview.total_volume_sats / 100000000).toFixed(2) + ' BTC' }}</div>
            
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Swap types</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.protocols.length }}</div>
            
          </div>
        </div>

        <div class="col-12" *ngIf="overview.recent_observations?.length">
          <div class="card bg-body-tertiary border p-3">
            <h2 class="h5">Past lockup checks</h2>
            <p class="small text-muted">Snapshots, not current status.</p>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Past lockup checks, scroll horizontally" i18n-aria-label><table class="table table-hover small">
              <thead><tr><th>Output</th><th>Value (sats)</th><th>Stage</th><th>Block</th><th>Checked</th></tr></thead>
              <tbody><tr *ngFor="let observation of overview.recent_observations">
                <td class="text-break font-monospace">{{ observation.txid }}:{{ observation.vout }}</td>
                <td>{{ observation.value_sats | number }}</td><td>{{ observation.stage }}</td>
                <td class="text-break font-monospace">{{ observation.block_height }} / {{ observation.block_hash }}</td><td>{{ observation.observed_at }}</td>
              </tr></tbody>
            </table></div>
          </div>
        </div>
        <div class="col-12">
          <div class="card bg-body-tertiary border p-3">
            <h5 class="card-title mb-3">Recent swaps</h5>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Recent swaps, scroll horizontally" i18n-aria-label>
              <table class="table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th>Swap ID</th>
                    <th>Type</th>
                    <th>Network</th>
                    <th>Provider</th>
                    <th>Amount (sats)</th>
                    <th>Refund after</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody><tr *ngIf="overview.recent_swaps.length === 0"><td colspan="7" class="text-muted">No swaps to show yet.</td></tr>
                  <tr *ngFor="let s of overview.recent_swaps">
                    <td class="text-truncate font-monospace" style="max-width: 180px;">{{ s.swap_id }}</td>
                    <td><span class="badge bg-dark">{{ s.swap_type | uppercase }}</span></td>
                    <td>{{ s.network }} <span *ngIf="s.secondary_network">→ {{ s.secondary_network }}</span></td>
                    <td>{{ s.provider_id }}</td>
                    <td>{{ s.expected_amount_sats | number }}</td>
                    <td class="font-monospace">{{ s.timeout_height }}</td>
                    <td>
                      <span class="badge" [ngClass]="s.status === 'claimed' ? 'bg-success' : 'bg-warning text-dark'">
                        {{ s.status }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class SwapsOverviewComponent implements OnInit, OnDestroy {
  public overview: SwapsOverview | null = null;
  public loading = true;
  public error = '';
  private sub?: Subscription;

  constructor(private api: SwapsApiService, private cdr: ChangeDetectorRef) {}

  public ngOnInit(): void {
    this.sub = this.api.network$.pipe(switchMap(network => {
      this.overview = null; this.error = ''; this.loading = true; this.cdr.markForCheck();
      return this.api.getOverview$(network).pipe(catchError(err => {
        this.error = 'Not available right now.';
        return of(null);
      }));
    })).subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
