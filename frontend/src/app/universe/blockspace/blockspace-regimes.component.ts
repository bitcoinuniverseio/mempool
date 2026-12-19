import { blockspaceValue, blockspaceShare, blockspaceBtc } from './blockspace-format';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { BlockspaceApiService, BlockspaceRegimeEvent } from './blockspace.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-blockspace-regimes',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Fee trends</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Past periods of high, low and changing fees.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/intelligence/blockspace' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/intelligence/blockspace/composition' | relativeUrl">Blocks</a>
          <a class="nav-link active" [routerLink]="'/intelligence/blockspace/regimes' | relativeUrl">Trends</a>
          <a class="nav-link" [routerLink]="'/intelligence/blockspace/compare' | relativeUrl">Compare</a>
          <a class="nav-link" [routerLink]="'/intelligence/blockspace/taxonomy' | relativeUrl">Types</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        {{ error }}
      </div>

      <div *ngIf="!loading && regimes.length > 0" class="content-body">
        <section class="card p-4 bg-body-tertiary border mb-4">
          <h2 class="h5 mb-3">Past trends</h2>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Past trends, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Trend</th>
                  <th>Blocks</th>
                  <th class="text-end">Typical fee</th>
                  <th>Fee level</th>
                  <th>Seen</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let r of regimes">
                  <td>
                    <span class="badge" [ngClass]="{
                      'bg-success': r.regime_type === 'consolidation_friendly',
                      'bg-primary': r.regime_type === 'monetary_standard',
                      'bg-warning text-dark': r.regime_type === 'data_minting_spike',
                      'bg-danger': r.regime_type === 'extreme_congestion'
                    }">
                      {{ r.regime_type.replace('_', ' ') }}
                    </span>
                  </td>
                  <td>
                    <span class="fw-semibold">{{ r.start_height }}</span>
                    <span class="text-muted"> to </span>
                    <span class="fw-semibold">{{ r.end_height !== undefined ? r.end_height : 'Present' }}</span>
                  </td>
                  <td class="text-end fw-bold">{{ r.median_feerate | number:'1.0-1' }} sat/vB</td>
                  <td>{{ r.primary_demand_driver }}</td>
                  <td class="text-muted small">{{ r.detected_at | date:'medium' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .intelligence-page {
      padding: 1.5rem 1rem 3rem;
    }
  `]
})
export class BlockspaceRegimesComponent implements OnInit, OnDestroy {
  public regimes: BlockspaceRegimeEvent[] = [];
  public loading = true;
  public error = '';

  private sub?: Subscription;

  constructor(
    private blockspaceApi: BlockspaceApiService,
    private cd: ChangeDetectorRef,
  ) {}

  readonly value = blockspaceValue;
  readonly share = blockspaceShare;
  readonly btc = blockspaceBtc;

  public ngOnInit(): void {
    this.sub?.unsubscribe();
    this.sub = this.blockspaceApi.watch(() => this.blockspaceApi.getRegimes()).subscribe(state => {
      this.regimes = state.kind === 'ready' ? state.data : [];
      this.loading = state.kind === 'loading';
      this.error = state.kind === 'error' ? state.error : '';
      this.cd.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
