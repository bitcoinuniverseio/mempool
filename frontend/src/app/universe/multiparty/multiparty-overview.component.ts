import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { MultipartyApiService, MultipartyOverview } from './multiparty.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-multiparty-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Shared wallets</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.supported_protocols.length }} standards
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Wallets that need more than one key.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/tools/multiparty' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/musig2' | relativeUrl">MuSig2</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/bsms' | relativeUrl">Setup</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/policies' | relativeUrl">Policies</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/labels' | relativeUrl">Labels</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/compatibility' | relativeUrl">Devices</a>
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
            <div class="text-muted small">MuSig2</div>
            <div class="fs-4 fw-bold mt-1 text-success">Active</div>
            <div class="small text-muted mt-1">Many signers, one signature</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Setup</div>
            <div class="fs-4 fw-bold mt-1 text-primary">Supported</div>
            <div class="small text-muted mt-1">Set up across devices</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Policies</div>
            <div class="fs-4 fw-bold mt-1">Compatible</div>
            <div class="small text-muted mt-1">Save a wallet on a device</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Labels</div>
            <div class="fs-4 fw-bold mt-1">Standardized</div>
            <div class="small text-muted mt-1">Move labels between apps</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Standards</h2>
            <div class="row g-3">
              <div *ngFor="let p of overview.featured_products" class="col-12 col-md-6">
                <div class="p-3 border rounded bg-body h-100 d-flex flex-column">
                  <div class="d-flex justify-content-between align-items-center mb-1">
                    <span class="fw-bold">{{ p.name }}</span>
                    <span class="badge bg-secondary font-monospace">{{ p.protocol }}</span>
                  </div>
                  <p class="small text-muted mb-3 flex-grow-1">{{ p.summary }}</p>
                  <div class="small text-muted font-monospace mb-2">
                    {{ p.bip_standards.join(', ') }}
                  </div>
                  <div class="d-flex flex-wrap gap-1">
                    <span class="badge bg-info text-dark small" *ngIf="p.hardware_compatibility.coldcard">Coldcard</span>
                    <span class="badge bg-info text-dark small" *ngIf="p.hardware_compatibility.bitbox02">BitBox02</span>
                    <span class="badge bg-info text-dark small" *ngIf="p.hardware_compatibility.ledger">Ledger</span>
                    <span class="badge bg-info text-dark small" *ngIf="p.hardware_compatibility.trezor">Trezor</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">MuSig2 safety</h2>
            <div class="alert alert-danger py-2 px-3 small mb-3">
              Important
            </div>
            <p class="small text-muted mb-3">
              Never reuse a nonce. Reusing one can leak your private key.
            </p>
            <a [routerLink]="'/tools/multiparty/musig2' | relativeUrl" class="btn btn-outline-primary btn-sm w-100">
              Open MuSig2 Coordinator &rarr;
            </a>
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
export class MultipartyOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: MultipartyOverview | null = null;
  private sub?: Subscription;

  constructor(
    private multipartyApi: MultipartyApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.multipartyApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = 'Not available right now.';
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
