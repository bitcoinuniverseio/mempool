import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DecentralizedMiningApiService } from './decentralized-mining.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-decentralized-mining-compare',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Compare mining pools</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          How miner-built blocks differ from pool blocks.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle" aria-label="Mining pages">
          <a class="nav-link" [routerLink]="'/mining/decentralized' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/datum' | relativeUrl">DATUM</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/p2pool' | relativeUrl">P2Pool</a>
          <a class="nav-link" [routerLink]="'/mining/decentralized/braidpool' | relativeUrl">Braidpool</a>
          <a class="nav-link active" [routerLink]="'/mining/decentralized/compare' | relativeUrl">Compare</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="alert">
        {{ error }}
      </div>

      <div *ngIf="!loading && !error" class="row g-4">
        <div class="col-12">
          <div class="card p-4 bg-body-tertiary border">
            <h2 class="h5 mb-3">Side by side</h2>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Pool comparison, scroll sideways" i18n-aria-label>
              <table class="table table-hover align-middle">
                <thead>
                  <tr>
                    <th>Pool</th>
                    <th>Who builds blocks</th>
                    <th>Payout</th>
                    <th>Late shares</th>
                    <th>Share time</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td class="fw-bold">Ocean DATUM</td>
                    <td>Miner local node</td>
                    <td>Pool negotiated PPLNS</td>
                    <td>Direct submission</td>
                    <td>Variable by miner hashrate</td>
                  </tr>
                  <tr>
                    <td class="fw-bold">P2Pool v2</td>
                    <td>Miner local node</td>
                    <td>Decentralized coinbase outputs</td>
                    <td>P2Pool share chain uncle rule</td>
                    <td>30 seconds target</td>
                  </tr>
                  <tr>
                    <td class="fw-bold">Braidpool</td>
                    <td>Miner local node</td>
                    <td>Deterministic DAG accounting</td>
                    <td>DAG multi-parent inclusion</td>
                    <td>5 seconds sub-shares</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: var(--u-brand-contrast); }
  `],
})
export class DecentralizedMiningCompareComponent implements OnInit, OnDestroy {
  loading = false;
  error: string | null = null;
  comparison: any = null;
  private sub?: Subscription;

  constructor(
    private miningApi: DecentralizedMiningApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.miningApi.getTemplateComparison$().subscribe({
      next: (data) => {
        this.comparison = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
