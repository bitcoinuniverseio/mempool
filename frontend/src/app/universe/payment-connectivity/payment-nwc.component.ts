import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { PaymentConnectivityApiService, NwcRelay } from './payment-connectivity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-payment-nwc',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Nostr Wallet Connect</h1>
          <span class="badge bg-secondary" *ngIf="relays.length > 0">
            {{ relays.length }} Monitored Relays
          </span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Let apps ask your wallet to pay, with limits.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/payments' | relativeUrl">Overview</a>
          <a class="nav-link active" [routerLink]="'/payments/nwc' | relativeUrl">Wallets</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/inspect' | relativeUrl">Check link</a>
          <a class="nav-link" [routerLink]="'/payments/nwc/compatibility' | relativeUrl">Standards</a>
          <a class="nav-link" [routerLink]="'/payments/lnurl' | relativeUrl">LNURL</a>
          <a class="nav-link" [routerLink]="'/payments/lightning-address' | relativeUrl">Address</a>
          <a class="nav-link" [routerLink]="'/payments/zaps' | relativeUrl">Zaps</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading…</div>
      </div>

      <div *ngIf="error" class="text-muted my-3" role="status">
        {{ error }}
      </div>

      <div *ngIf="!loading && relays.length > 0" class="card p-4 bg-body-tertiary border">
        <div class="table-responsive" tabindex="0">
          <table class="table table-hover align-middle">
            <thead>
              <tr>
                <th>Relay</th>
                <th>Version</th>
                <th>Info page</th>
                <th>Speed</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of relays">
                <td class="font-monospace fw-bold">{{ r.url }}</td>
                <td class="font-monospace small">{{ r.software_version }}</td>
                <td>
                  <span class="badge" [ngClass]="r.nip11_supported ? 'bg-success' : 'bg-secondary'">
                    {{ r.nip11_supported ? 'Yes' : 'No' }}
                  </span>
                </td>
                <td class="font-monospace">{{ r.latency_ms }} ms</td>
                <td>
                  <span class="badge" [ngClass]="r.is_reachable ? 'bg-success' : 'bg-danger'">
                    {{ r.is_reachable ? 'Online' : 'Not reached' }}
                  </span>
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
    .nav-link.active { background-color: var(--bs-primary); color: #fff; }
  `],
})
export class PaymentNwcComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  relays: NwcRelay[] = [];
  private sub?: Subscription;

  constructor(
    private paymentApi: PaymentConnectivityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.paymentApi.getRelays$().subscribe({
      next: (data) => {
        this.relays = data;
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
