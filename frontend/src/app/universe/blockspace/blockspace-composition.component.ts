import { blockspaceValue, blockspaceShare, blockspaceBtc } from './blockspace-format';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { BlockspaceApiService, BlockspaceCompositionPoint } from './blockspace.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-blockspace-composition',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">What fills blocks</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          How block space splits between payments, layer 2 and data.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/intelligence/blockspace' | relativeUrl">Overview</a>
          <a class="nav-link active" [routerLink]="'/intelligence/blockspace/composition' | relativeUrl">Blocks</a>
          <a class="nav-link" [routerLink]="'/intelligence/blockspace/regimes' | relativeUrl">Trends</a>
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

      <div *ngIf="!loading && composition.length > 0" class="content-body">
        <section class="card p-3 p-md-4 bg-body-tertiary border mb-4">
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
            <h2 class="h5 m-0">Past blocks</h2>
            <ul class="mix-legend list-unstyled m-0 small">
              <li><span class="dot pay"></span>Payments</li>
              <li><span class="dot data"></span>Data</li>
              <li><span class="dot cons"></span>Consolidations</li>
              <li *ngIf="hasLayer2"><span class="dot l2"></span>Layer 2</li>
            </ul>
          </div>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Past blocks, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Block</th>
                  <th class="col-time">Time</th>
                  <th class="w-100">Mix</th>
                  <th class="text-end col-wide">Size</th>
                  <th class="text-end">Fees</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let point of composition; trackBy: trackHeight">
                  <td class="fw-bold"><a [routerLink]="('/block/' + point.block_height) | relativeUrl">{{ point.block_height }}</a></td>
                  <td class="text-muted small col-time text-nowrap" [title]="point.timestamp_utc | date:'medium':'UTC'">{{ point.timestamp_utc | date:'HH:mm':'UTC' }}</td>
                  <td class="mix-cell">
                    <div class="mix-bar" role="img" [attr.aria-label]="mixLabel(point)" [title]="mixLabel(point)">
                      <span class="pay" [style.width]="pct(point.monetary_weight, point.total_weight)"></span>
                      <span class="data" [style.width]="pct(point.arbitrary_data_weight, point.total_weight)"></span>
                      <span class="cons" [style.width]="pct(point.consolidation_weight, point.total_weight)"></span>
                      <span class="l2" [style.width]="pct(point.layer2_weight, point.total_weight)"></span>
                    </div>
                    <div class="mix-nums small text-muted">
                      <span><span class="dot pay" aria-hidden="true"></span>{{ share(point.monetary_weight, point.total_weight) }}</span>
                      <span><span class="dot data" aria-hidden="true"></span>{{ share(point.arbitrary_data_weight, point.total_weight) }}</span>
                    </div>
                  </td>
                  <td class="text-end col-wide text-nowrap">{{ mwu(point.total_weight) }}</td>
                  <td class="text-end fw-semibold text-nowrap">{{ shortBtc(point.total_fee_sats) }}</td>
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
    .mix-legend { display: flex; flex-wrap: wrap; gap: .35rem 1rem; }
    .mix-legend li { display: inline-flex; align-items: center; gap: .4rem; color: var(--u-text-secondary); }
    .dot { width: .7rem; height: .7rem; border-radius: 50%; display: inline-block; }
    .pay { background: var(--u-chart-1); }
    .data { background: var(--u-chart-3); }
    .cons { background: var(--u-chart-5); }
    .l2 { background: var(--u-chart-2); }
    .mix-cell { min-width: 9rem; }
    .mix-bar { display: flex; height: .75rem; border-radius: 999px; overflow: hidden; background: var(--u-surface-inset); }
    .mix-bar span { display: block; height: 100%; transition: width .4s ease; }
    .mix-nums .dot { width: .5rem; height: .5rem; margin-right: .3rem; }
    .mix-nums > span { display: inline-flex; align-items: center; }
    .mix-nums { display: flex; justify-content: space-between; margin-top: .25rem; font-variant-numeric: tabular-nums; }
    td { font-variant-numeric: tabular-nums; }
    @media (max-width: 575.98px) {
      .col-wide, .col-time { display: none; }
      .mix-legend { width: 100%; }
      .intelligence-page { padding: 1rem .5rem 2rem; }
    }
    @media (prefers-reduced-motion: reduce) { .mix-bar span { transition: none; } }
  `]
})
export class BlockspaceCompositionComponent implements OnInit, OnDestroy {
  public composition: BlockspaceCompositionPoint[] = [];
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

  public get hasLayer2(): boolean {
    return this.composition.some(p => typeof p.layer2_weight === 'number' && p.layer2_weight > 0);
  }

  public trackHeight(_: number, p: BlockspaceCompositionPoint): number {
    return p.block_height;
  }

  public pct(part: unknown, total: unknown): string {
    return typeof part === 'number' && part > 0 && typeof total === 'number' && total > 0 ? Math.min(100, part / total * 100) + '%' : '0%';
  }

  public mwu(value: unknown): string {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? (value / 1e6).toFixed(2) + ' MWU' : 'Unknown';
  }

  public shortBtc(value: unknown): string {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? (value / 1e8).toFixed(4) + ' BTC' : 'Unknown';
  }

  public mixLabel(p: BlockspaceCompositionPoint): string {
    const parts = [
      'Payments ' + this.share(p.monetary_weight, p.total_weight),
      'Data ' + this.share(p.arbitrary_data_weight, p.total_weight),
      'Consolidations ' + this.share(p.consolidation_weight, p.total_weight),
    ];
    if (typeof p.layer2_weight === 'number') {
      parts.push('Layer 2 ' + this.share(p.layer2_weight, p.total_weight));
    }
    return parts.join(', ');
  }

  public ngOnInit(): void {
    this.sub?.unsubscribe();
    this.sub = this.blockspaceApi.watch(() => this.blockspaceApi.getComposition(48)).subscribe(state => {
      this.composition = state.kind === 'ready' ? state.data : [];
      this.loading = state.kind === 'loading';
      this.error = state.kind === 'error' ? state.error : '';
      this.cd.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
