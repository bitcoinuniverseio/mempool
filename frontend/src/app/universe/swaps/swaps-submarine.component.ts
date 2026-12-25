import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-swaps-submarine',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SharedModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ['.text-muted { color: var(--u-text-muted) !important; }'],
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <h1>Submarine swaps</h1>
        <p class="text-muted">Pay a Lightning invoice with on-chain bitcoin.</p>
        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/swaps' | relativeUrl">Overview</a>
          <a class="nav-link active" [routerLink]="'/swaps/submarine' | relativeUrl">Submarine</a>
          <a class="nav-link" [routerLink]="'/swaps/reverse' | relativeUrl">Reverse</a>
          <a class="nav-link" [routerLink]="'/swaps/chain' | relativeUrl">Chain</a>
          <a class="nav-link" [routerLink]="'/swaps/providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/swaps/inspect' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/swaps/recover' | relativeUrl">Recover</a>
          <a class="nav-link" [routerLink]="'/swaps/simulate' | relativeUrl">Refund time</a>
        </nav>
      </header>

      <div class="card p-4 bg-body-tertiary border">
        <h5 class="mb-3">How it works</h5>
        <div class="row g-3">
          <div class="col-md-4">
            <div class="p-3 border rounded bg-body">
              <span class="badge bg-primary mb-2">Stage 1</span>
              <h6>Invoice locked in</h6>
              <p class="small text-muted mb-0">The invoice is tied to a Bitcoin script.</p>
            </div>
          </div>
          <div class="col-md-4">
            <div class="p-3 border rounded bg-body">
              <span class="badge bg-primary mb-2">Stage 2</span>
              <h6>You send coins</h6>
              <p class="small text-muted mb-0">The service claims them once it pays the invoice.</p>
            </div>
          </div>
          <div class="col-md-4">
            <div class="p-3 border rounded bg-body">
              <span class="badge bg-primary mb-2">Stage 3</span>
              <h6>Paid or refunded</h6>
              <p class="small text-muted mb-0">If the invoice is not paid, you get a refund after a wait.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class SwapsSubmarineComponent {}
