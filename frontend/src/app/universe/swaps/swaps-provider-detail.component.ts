import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { combineLatest, of, Subscription } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { SwapsApiService, SwapProvider } from './swaps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-swaps-provider-detail',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SharedModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ['.text-muted { color: var(--u-text-muted) !important; }'],
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="d-flex align-items-center gap-2 mb-2">
          <a [routerLink]="'/swaps/providers' | relativeUrl" class="btn btn-sm btn-outline-secondary">← Providers</a>
        </div>
        <h1>{{ provider?.name || 'Swap provider' }}</h1>
        <p class="text-muted font-monospace" *ngIf="provider">{{ provider.identity_key }}</p>
      </header>

      <p *ngIf="loading" role="status">Loading…</p>
      <p *ngIf="error" class="text-muted" role="status">Not available right now.</p><div *ngIf="provider" class="card p-4 bg-body-tertiary border">
        <h5 class="mb-3">Details</h5>
        <div class="row g-3">
          <div class="col-md-4">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Refund wait</div>
              <div class="fs-5 fw-bold">{{ provider.timeout_policy_blocks }} blocks</div>
            </div>
          </div>
          <div class="col-md-4">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Cooperative claims</div>
              <div class="fs-5 fw-bold">{{ provider.cooperative_claim_support ? 'Yes' : 'No' }}</div>
            </div>
          </div>
          <div class="col-md-4">
            <div class="p-3 border rounded bg-body">
              <div class="text-muted small">Signature</div>
              <div class="fs-5 fw-bold text-muted">Not checked</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class SwapsProviderDetailComponent implements OnInit, OnDestroy {
  public provider?: SwapProvider; public error = '';
  public loading = true;
  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private api: SwapsApiService,
    private cdr: ChangeDetectorRef
  ) {}

  public ngOnInit(): void {
    this.sub = combineLatest([this.route.paramMap, this.api.network$]).pipe(switchMap(([params, network]) => {
      this.provider = undefined; this.error = ''; this.loading = true;
      this.cdr.markForCheck();
      const id = params.get('providerId');
      if (!id) { this.error = 'No provider in this link.'; return of(null); }
      return this.api.getProviderById$(id, network).pipe(catchError(err => {
        this.error = err?.status === 404 ? 'Provider not found.' : 'Not available right now.';
        return of(null);
      }));
    })).subscribe(p => {
      this.provider = p || undefined; this.loading = false;
      this.cdr.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
