import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { LightningReliabilityApiService, LightningReliabilityOverview } from './lightning-reliability.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-lightning-reliability-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Lightning reliability</h1>
          <span class="badge bg-success" *ngIf="overview">
            {{ overview.fleet_average_uptime_percentage }}% uptime
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          How often Lightning nodes stay reachable.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/lightning/reliability' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/lightning/liquidity' | relativeUrl">Routing</a>
          <a class="nav-link" [routerLink]="'/lightning/lsp' | relativeUrl">Providers</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        Not available right now.
      </div>

      <div *ngIf="!loading && overview" class="content-body">
        <!-- Metric Cards -->
        <section class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Nodes checked</div>
              <div class="h4 my-1 text-primary">{{ overview.total_probed_nodes | number }}</div>
              <div class="small text-muted">Public nodes</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Average uptime (30 days)</div>
              <div class="h4 my-1 text-success">{{ overview.fleet_average_uptime_percentage }}%</div>
              <div class="small text-muted">Checked from several places</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Providers</div>
              <div class="h4 my-1 text-info">{{ overview.active_lsp_providers_count }}</div>
              <div class="small text-muted">Channel sellers</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Closed in 24h</div>
              <div class="h4 my-1 text-warning">
                {{ overview.recent_closures_24h.cooperative + overview.recent_closures_24h.unilateral + overview.recent_closures_24h.penalty }}
              </div>
              <div class="small text-muted">
                {{ overview.recent_closures_24h.cooperative }} coop / {{ overview.recent_closures_24h.unilateral }} forced
              </div>
            </div>
          </div>
        </section>

        <!-- Top Reliable Routing Nodes -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h2 class="h5 m-0">Most reliable nodes</h2>
            <span class="text-muted small">By reachability</span>
          </div>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Most reliable nodes, scroll sideways" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Public key</th>
                  <th class="text-end">Reachable</th>
                  <th class="text-end">Uptime (30 days)</th>
                  <th class="text-end"><span class="visually-hidden">Details</span></th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let node of overview.top_reliable_nodes">
                  <td class="fw-bold">{{ node.alias }}</td>
                  <td>
                    <code class="small">{{ node.pubkey.slice(0, 16) }}...{{ node.pubkey.slice(-8) }}</code>
                  </td>
                  <td class="text-end fw-semibold text-success">{{ node.score.toFixed(1) }}%</td>
                  <td class="text-end">{{ node.uptime.toFixed(2) }}%</td>
                  <td class="text-end">
                    <a [routerLink]="['/lightning/node' | relativeUrl, node.pubkey, 'reliability']" class="btn btn-sm btn-outline-primary">
                      View
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .nav-link {
      color: inherit;
      padding: 0.4rem 0.8rem;
      border-radius: 0.375rem;
    }
    .nav-link.active {
      background-color: var(--bs-primary, #f7931a);
      color: #fff;
    }
  `],
})
export class LightningReliabilityOverviewComponent implements OnInit, OnDestroy {
  overview: LightningReliabilityOverview | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: LightningReliabilityApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.getOverview$().subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
