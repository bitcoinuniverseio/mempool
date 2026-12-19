import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { PayjoinApiService, PayjoinOverview } from './payjoin.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payjoin-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Payjoin</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Both sides add coins, so no one can tell who paid.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/payments/payjoin' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/analyze' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/directory' | relativeUrl">Relays</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/compatibility' | relativeUrl">Wallets</a>
          <a class="nav-link" [routerLink]="'/payments/payjoin/playground' | relativeUrl">Try it</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        Not available right now.
      </div>

      <div *ngIf="!loading && overview" class="content-body">
        <!-- Metric Cards -->
        <section class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-lg-4">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Relays</div>
              <div class="h4 my-1 text-primary">{{ overview.active_directories_count }}</div>
              <div class="small text-muted">Online now</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-4">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Payjoins (24h)</div>
              <div class="h4 my-1 text-success">{{ overview.total_payjoins_detected_24h ?? 'n/a' }}</div>
              <div class="small text-muted">Seen on chain</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-4">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Tracking broken (24h)</div>
              <div class="h4 my-1 text-info">{{ overview.common_input_heuristic_breaks_24h ?? 'n/a' }}</div>
              <div class="small text-muted">Guesses spoiled for trackers</div>
            </div>
          </div>
        </section>

        <!-- Quick Explanation -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <h2 class="h5 mb-3">How it works</h2>
          <div class="row g-3">
            <div class="col-12 col-md-4">
              <div class="p-3 border rounded bg-body h-100">
                <div class="fw-bold mb-1">1. The usual guess</div>
                <div class="small text-muted">
                  Trackers assume every input in a payment is the sender's.
                </div>
              </div>
            </div>
            <div class="col-12 col-md-4">
              <div class="p-3 border rounded bg-body h-100">
                <div class="fw-bold mb-1">2. The receiver adds a coin</div>
                <div class="small text-muted">
                  The receiver adds one of their coins before you sign.
                </div>
              </div>
            </div>
            <div class="col-12 col-md-4">
              <div class="p-3 border rounded bg-body h-100">
                <div class="fw-bold mb-1">3. The guess breaks</div>
                <div class="small text-muted">
                  Outsiders cannot tell who paid or how much.
                </div>
              </div>
            </div>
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
export class PayjoinOverviewComponent implements OnInit, OnDestroy {
  overview: PayjoinOverview | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: PayjoinApiService,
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
