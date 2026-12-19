import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { EcashApiService, EcashOverview } from './ecash.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-ecash-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Ecash</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Private digital cash backed by bitcoin.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/ecash' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/ecash/cashu' | relativeUrl">Cashu</a>
          <a class="nav-link" [routerLink]="'/ecash/fedimint' | relativeUrl">Fedimint</a>
          <a class="nav-link" [routerLink]="'/ecash/inspect' | relativeUrl">Check</a>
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
        <!-- Top Metrics Cards -->
        <section class="row g-3 mb-4">
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Cashu mints</div>
              <div class="h4 my-1 text-primary">{{ overview.total_cashu_mints }}</div>
              <div class="small text-muted">Mints we track</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Fedimint groups</div>
              <div class="h4 my-1 text-success">{{ overview.total_fedimint_federations ?? 'n/a' }}</div>
              <div class="small text-muted">{{ overview.total_fedimint_federations === null ? 'Not counted yet' : 'Run by several people' }}</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Guardians</div>
              <div class="h4 my-1 text-info">{{ overview.total_verified_guardians ?? 'n/a' }}</div>
              <div class="small text-muted">{{ overview.total_verified_guardians === null ? 'Not counted yet' : 'People running groups' }}</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="card p-3 h-100 bg-body-tertiary border">
              <div class="text-muted small">Signed claims</div>
              <div class="h4 my-1 text-warning">{{ overview.active_claims_count ?? 'n/a' }}</div>
              <div class="small text-muted">{{ overview.active_claims_count === null ? 'Checked when you ask' : 'Signed by the operator' }}</div>
            </div>
          </div>
        </section>

        <!-- Cashu Mints Preview -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h2 class="h5 m-0">Cashu mints</h2>
            <a [routerLink]="'/ecash/cashu' | relativeUrl" class="btn btn-sm btn-outline-primary">All mints</a>
          </div>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Cashu mints, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Mint</th>
                  <th>Address</th>
                  <th>Features</th>
                  <th>Keysets</th>
                  <th class="text-end"><span class="visually-hidden">Open</span></th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let m of overview.mints">
                  <td class="fw-bold">{{ m.name }}</td>
                  <td><code>{{ m.mint_url }}</code></td>
                  <td>
                    <span *ngIf="m.nuts_supported === null">Unknown</span><span *ngFor="let nut of m.nuts_supported" class="badge bg-secondary me-1">NUT-{{ nut }}</span>
                  </td>
                  <td>{{ m.active_keysets_count ?? 'Unknown' }} active</td>
                  <td class="text-end">
                    <a [routerLink]="['/ecash/cashu' | relativeUrl, m.mint_id]" class="btn btn-sm btn-outline-primary">
                      Open
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Fedimint Federations Preview -->
        <section class="card p-4 bg-body-tertiary border mb-4">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h2 class="h5 m-0">Fedimint groups</h2>
            <a [routerLink]="'/ecash/fedimint' | relativeUrl" class="btn btn-sm btn-outline-primary">All groups</a>
          </div>
          <div class="table-responsive" tabindex="0" role="region" aria-label="Fedimint groups, scroll horizontally" i18n-aria-label>
            <table class="table table-hover align-middle mb-0">
              <thead>
                <tr>
                  <th>Group</th>
                  <th>Signers needed</th>
                  <th>Modules</th>
                  <th>Epoch</th>
                  <th class="text-end"><span class="visually-hidden">Open</span></th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let f of overview.federations">
                  <td class="fw-bold">{{ f.name }}</td>
                  <td><span class="badge bg-info">{{ f.threshold }} of {{ f.guardians_count }}</span></td>
                  <td>
                    <span *ngFor="let mod of f.modules" class="badge bg-secondary me-1">{{ mod }}</span>
                  </td>
                  <td>Epoch {{ f.current_epoch | number }}</td>
                  <td class="text-end">
                    <a [routerLink]="['/ecash/fedimint' | relativeUrl, f.federation_id]" class="btn btn-sm btn-outline-primary">
                      Open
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
export class EcashOverviewComponent implements OnInit, OnDestroy {
  overview: EcashOverview | null = null;
  loading = true;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: EcashApiService,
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
          this.error = err?.error?.error || err?.message || 'Failed to load ecash overview';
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
