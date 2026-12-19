import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CompactFiltersApiService, CompactFilterProvider } from './compact-filters.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-light-client-providers',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Filter servers</h1>
          <span class="badge bg-secondary" *ngIf="providers.length > 0">
            {{ providers.length }} servers
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Nodes that serve block filters.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle" aria-label="Light wallet pages">
          <a class="nav-link" [routerLink]="'/network/light-client' | relativeUrl">Overview</a>
          <a class="nav-link active" [routerLink]="'/network/light-client/providers' | relativeUrl">Servers</a>
          <a class="nav-link" [routerLink]="'/network/light-client/filters' | relativeUrl">Filters</a>
          <a class="nav-link" [routerLink]="'/network/light-client/verify' | relativeUrl">Headers</a>
          <a class="nav-link" [routerLink]="'/network/light-client/scan' | relativeUrl">Scan</a>
          <a class="nav-link" [routerLink]="'/network/light-client/privacy' | relativeUrl">Privacy</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3">
        {{ error }}
      </div>

      <div *ngIf="!loading && providers.length > 0" class="card p-4 bg-body-tertiary border">
        <div class="table-responsive" tabindex="0" role="region" aria-label="Servers, scroll sideways">
          <table class="table table-hover align-middle">
            <thead>
              <tr>
                <th>Address</th>
                <th>Software</th>
                <th>Services</th>
                <th>Checked</th>
                <th>Latest block</th>
                <th>Latency</th>
                <th><span class="visually-hidden">Details</span></th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let p of providers">
                <td class="font-monospace fw-bold">{{ p.address }}:{{ p.port }}</td>
                <td class="font-monospace small">{{ p.subversion }}</td>
                <td><span class="badge bg-secondary font-monospace">{{ p.services_bitmask }}</span></td>
                <td>
                  <span class="badge" [ngClass]="p.actual_filter_serving_verified ? 'bg-success' : 'bg-warning text-dark'">
                    {{ p.actual_filter_serving_verified ? 'Yes' : 'No' }}
                  </span>
                </td>
                <td class="font-monospace">#{{ p.filter_tip_height }}</td>
                <td>{{ p.latency_ms }} ms</td>
                <td>
                  <a [routerLink]="['/network/light-client/provider' | relativeUrl, p.provider_id]" class="btn btn-sm btn-outline-primary">
                    View
                  </a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: var(--u-brand-contrast); }
  `],
})
export class LightClientProvidersComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  providers: CompactFilterProvider[] = [];
  private sub?: Subscription;

  constructor(
    private cfApi: CompactFiltersApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.cfApi.getProviders$().subscribe({
      next: (data) => {
        this.providers = data;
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
