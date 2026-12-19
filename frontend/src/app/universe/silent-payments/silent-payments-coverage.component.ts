import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { EMPTY, Subscription } from 'rxjs';
import { catchError, distinctUntilChanged, startWith, switchMap } from 'rxjs/operators';
import { SilentPaymentsApiService, SilentPaymentCoverageOverview } from './silent-payments.service';

@Component({
  selector: 'app-silent-payments-coverage',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Coverage</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Which blocks are ready for scanning in your browser.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="api.path('/payments/silent')">Overview</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/scan')">Scan</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/address')">Check</a>
          <a class="nav-link" [routerLink]="api.path('/payments/silent/psbt')">PSBT</a>
          <a class="nav-link active" [routerLink]="api.path('/payments/silent/coverage')">Coverage</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        {{ error }}
      </div>

      <div *ngIf="!loading && overview" class="content-body">
        <div class="card p-4 bg-body-tertiary border mb-4">
          <h2 class="h5 mb-3">Recent blocks</h2><p *ngIf="!overview.recent_manifests.length">No blocks ready yet.</p>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Recent blocks, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Block</th>
                  <th>Possible payments</th>
                  <th>Inputs</th>
                  <th>Hash</th>
                  <th class="text-end">Status</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let manifest of overview.recent_manifests">
                  <td class="fw-bold">{{ manifest.height }}</td>
                  <td><span class="badge bg-info">{{ manifest.candidate_output_count }} outputs</span></td>
                  <td>{{ manifest.num_inputs }} inputs</td>
                  <td><code class="small">{{ manifest.bundle_hash }}</code></td>
                  <td class="text-end"><span class="badge bg-success">Ready</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host .text-muted, :host .form-control::placeholder {
      color: var(--u-text-muted, #a99cb5) !important;
      opacity: 1;
    }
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
export class SilentPaymentsCoverageComponent implements OnInit, OnDestroy {
  overview: SilentPaymentCoverageOverview | null = null;
  loading = true;
  error: string | null = null;

  private sub = new Subscription();

  constructor(
    public api: SilentPaymentsApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub.add(
      this.api.networkChanges$.pipe(startWith(this.api.network), distinctUntilChanged(), switchMap(() => {
        this.loading = true; this.overview = null; this.error = null;
        return this.api.getCoverage$().pipe(catchError(err => {
          this.error = 'Not available right now.';
          this.loading = false; this.cd.markForCheck(); return EMPTY;
        }));
      })).subscribe({
        next: data => {
          this.overview = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = 'Not available right now.';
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
