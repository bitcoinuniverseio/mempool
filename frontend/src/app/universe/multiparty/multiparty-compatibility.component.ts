import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { MultipartyApiService } from './multiparty.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-multiparty-compatibility',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Hardware wallets</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Which hardware wallets support shared wallets.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/tools/multiparty' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/musig2' | relativeUrl">MuSig2</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/bsms' | relativeUrl">Setup</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/policies' | relativeUrl">Policies</a>
          <a class="nav-link" [routerLink]="'/tools/multiparty/labels' | relativeUrl">Labels</a>
          <a class="nav-link active" [routerLink]="'/tools/multiparty/compatibility' | relativeUrl">Devices</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        {{ error }}
      </div>

      <div *ngIf="!loading" class="card p-4 bg-body-tertiary border">
        <div class="table-responsive" tabindex="0" role="region" aria-label="Hardware wallets, scroll horizontally" i18n-aria-label>
          <table class="table table-hover align-middle">
            <thead>
              <tr>
                <th>Device</th>
                <th>MuSig2</th>
                <th>Setup</th>
                <th>Policies</th>
                <th>Labels</th>
                <th>QR</th>
              </tr>
            </thead>
            <tbody><tr><td colspan="6">No data yet.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: #fff; }
  `],
})
export class MultipartyCompatibilityComponent implements OnInit, OnDestroy {
  loading = false;
  error: string | null = null;

  private sub?: Subscription;

  constructor(
    private multipartyApi: MultipartyApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loading = true;
    this.error = null;
    this.sub = this.multipartyApi.getCompatibility$().subscribe({
      next: () => {
        this.error = 'Not available right now.';
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.error = loadFailureMessage(classifyLoadFailure(error));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
