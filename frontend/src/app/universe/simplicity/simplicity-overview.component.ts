import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SimplicityApiService, SimplicityOverview } from './simplicity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-simplicity-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Simplicity contracts</h1>
          <span class="badge bg-secondary" *ngIf="overview">
            {{ overview.total_programs }} programs
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Smart contracts you can check before they run.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link active" [routerLink]="'/liquid/simplicity' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/liquid/simplicity/contracts' | relativeUrl">Programs</a>
          <a class="nav-link" [routerLink]="'/tools/simplicity' | relativeUrl">Compiler</a>
          <a class="nav-link" [routerLink]="'/tools/simplicity/verify' | relativeUrl">Verify</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        Not available right now.
      </div>

      <div *ngIf="!loading && overview" class="row g-4">
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Programs</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_programs }}</div>
            <div class="small text-muted mt-1">Unique programs</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Times used</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.total_occurrences }}</div>
            <div class="small text-muted mt-1">On Liquid</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Checked</div>
            <div class="fs-4 fw-bold text-success mt-1">{{ overview.verified_proofs_count }}</div>
            <div class="small text-muted mt-1">Proofs checked</div>
          </div>
        </div>
        <div class="col-12 col-md-3">
          <div class="card p-3 bg-body-tertiary border h-100">
            <div class="text-muted small">Jets</div>
            <div class="fs-4 fw-bold mt-1">{{ overview.active_toolchain?.supported_jets_count ?? 0 }}</div>
            <div class="small text-muted mt-1">Built-in fast functions</div>
          </div>
        </div>

        <div class="col-12 col-lg-8">
          <div class="card p-4 bg-body-tertiary border h-100">
            <div class="d-flex justify-content-between align-items-center mb-3">
              <h2 class="h5 m-0">Programs</h2>
              <a [routerLink]="'/liquid/simplicity/contracts' | relativeUrl" class="small text-decoration-none">All programs &rarr;</a>
            </div>
            <div class="table-responsive" tabindex="0">
              <table class="table table-sm table-hover align-middle">
                <thead>
                  <tr>
                    <th>Program</th>
                    <th>Type</th>
                    <th>Jets</th>
                    <th>Cost</th>
                    <th>Verified</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let p of overview.recent_programs">
                    <td>
                      <a [routerLink]="['/liquid/simplicity/program' | relativeUrl, p.program_id]" class="fw-bold text-decoration-none">
                        {{ p.program_name || p.program_id }}
                      </a>
                      <div class="font-monospace text-muted small text-truncate" style="max-width: 220px;">
                        CMR: {{ p.cmr }}
                      </div>
                    </td>
                    <td><span class="badge bg-secondary">{{ p.program_type }}</span></td>
                    <td>
                      <span *ngFor="let jet of p.jets" class="badge bg-body border text-body me-1 small">
                        {{ jet }}
                      </span>
                    </td>
                    <td class="font-monospace small">{{ p.resource_bounds?.max_cost_weight !== undefined && p.resource_bounds?.max_cost_weight !== null ? (p.resource_bounds.max_cost_weight + ' WU') : 'Unknown' }}</td>
                    <td>
                      <span class="badge" [ngClass]="(p.formal_verification_state === 'proof_checked') ? 'bg-success' : 'bg-secondary'">
                        {{ (p.formal_verification_state === 'proof_checked') ? 'Checked' : 'Not checked' }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-4">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Versions</h2>
            <div *ngFor="let tc of [overview.active_toolchain]" class="p-3 border rounded bg-body mb-2">
              <div class="d-flex justify-content-between align-items-center">
                <div class="fw-bold">{{ tc.version }}</div>
                <span class="badge bg-info text-dark">{{ (tc.is_active ? 'Current' : 'Old') }}</span>
              </div>
              <div class="text-muted small font-monospace mt-1">libSimplicity: {{ tc.libsimplicity_rev }}</div>
              <div class="text-muted small font-monospace">SimplicityHL: {{ tc.simplicity_hl_rev }}</div>
            </div>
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
export class SimplicityOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: SimplicityOverview | null = null;
  private sub?: Subscription;

  constructor(
    private simplicityApi: SimplicityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.simplicityApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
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
