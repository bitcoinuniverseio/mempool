import { blockspaceValue, blockspaceShare, blockspaceBtc } from './blockspace-format';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { BlockspaceApiService, BlockspaceRegimeEvent } from './blockspace.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-blockspace-compare',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Compare fee periods</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Compare typical fees between two periods.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/intelligence/blockspace' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/intelligence/blockspace/composition' | relativeUrl">Blocks</a>
          <a class="nav-link" [routerLink]="'/intelligence/blockspace/regimes' | relativeUrl">Trends</a>
          <a class="nav-link active" [routerLink]="'/intelligence/blockspace/compare' | relativeUrl">Compare</a>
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

      <div *ngIf="!loading && regimes.length >= 2" class="content-body">
        <div class="row g-4 mb-4">
          <!-- Regime A -->
          <div class="col-12 col-md-6">
            <div class="card p-4 bg-body-tertiary border h-100">
              <span class="badge bg-secondary mb-2 align-self-start">Period A</span>
              <h2 class="h5">{{ regimes[0].regime_type.replace('_', ' ') | uppercase }}</h2>
              <div class="text-muted small mb-3">Blocks {{ regimes[0].start_height }} to {{ regimes[0].end_height ?? 'now' }}</div>

              <div class="d-flex justify-content-between py-2 border-bottom">
                <span class="text-muted">Typical fee</span>
                <span class="fw-bold">{{ regimes[0].median_feerate | number:'1.0-1' }} sat/vB</span>
              </div>
              <div class="d-flex justify-content-between py-2 border-bottom">
                <span class="text-muted">Fee level</span>
                <span class="fw-semibold text-end">{{ regimes[0].primary_demand_driver }}</span>
              </div>
              <div class="d-flex justify-content-between py-2">
                <span class="text-muted">Network</span>
                <span class="fw-semibold text-capitalize">{{ regimes[0].network }}</span>
              </div>
            </div>
          </div>

          <!-- Regime B -->
          <div class="col-12 col-md-6">
            <div class="card p-4 bg-body-tertiary border h-100">
              <span class="badge bg-secondary mb-2 align-self-start">Period B</span>
              <h2 class="h5">{{ regimes[1].regime_type.replace('_', ' ') | uppercase }}</h2>
              <div class="text-muted small mb-3">Blocks {{ regimes[1].start_height }} to {{ regimes[1].end_height ?? 'now' }}</div>

              <div class="d-flex justify-content-between py-2 border-bottom">
                <span class="text-muted">Typical fee</span>
                <span class="fw-bold">{{ regimes[1].median_feerate | number:'1.0-1' }} sat/vB</span>
              </div>
              <div class="d-flex justify-content-between py-2 border-bottom">
                <span class="text-muted">Fee level</span>
                <span class="fw-semibold text-end">{{ regimes[1].primary_demand_driver }}</span>
              </div>
              <div class="d-flex justify-content-between py-2">
                <span class="text-muted">Network</span>
                <span class="fw-semibold text-capitalize">{{ regimes[1].network }}</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  `,
  styles: [`
    .intelligence-page {
      padding: 1.5rem 1rem 3rem;
    }
  `]
})
export class BlockspaceCompareComponent implements OnInit, OnDestroy {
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
