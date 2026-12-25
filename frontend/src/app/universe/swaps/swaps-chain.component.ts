import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from '@app/shared/shared.module';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-swaps-chain',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SharedModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: ['.text-muted { color: var(--u-text-muted) !important; }'],
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <h1>Cross-chain swaps</h1>
        <p class="text-muted">Which networks can swap with Bitcoin.</p>
        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/swaps' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/swaps/submarine' | relativeUrl">Submarine</a>
          <a class="nav-link" [routerLink]="'/swaps/reverse' | relativeUrl">Reverse</a>
          <a class="nav-link active" [routerLink]="'/swaps/chain' | relativeUrl">Chain</a>
          <a class="nav-link" [routerLink]="'/swaps/providers' | relativeUrl">Providers</a>
          <a class="nav-link" [routerLink]="'/swaps/inspect' | relativeUrl">Check</a>
          <a class="nav-link" [routerLink]="'/swaps/recover' | relativeUrl">Recover</a>
          <a class="nav-link" [routerLink]="'/swaps/simulate' | relativeUrl">Refund time</a>
        </nav>
      </header>

      <div class="card p-4 bg-body-tertiary border">
        <h5 class="mb-3">How each swap locks coins</h5>
        <div class="table-responsive" tabindex="0" role="region" aria-label="How each swap locks coins, scroll horizontally" i18n-aria-label>
          <table class="table table-hover align-middle mb-0">
            <thead>
              <tr>
                <th>From</th>
                <th>To</th>
                <th>Method</th>
                <th>Refund wait</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Bitcoin Mainnet</td>
                <td>Liquid L-BTC</td>
                <td>Taproot HTLC / Elements PSET</td>
                <td>Unknown</td>
                <td><span class="badge bg-secondary">Not available</span></td>
              </tr>
              <tr>
                <td>Bitcoin Mainnet</td>
                <td>Ark VTXO</td>
                <td>VHTLC Covenant Tree</td>
                <td>Unknown</td>
                <td><span class="badge bg-secondary">Not available</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class SwapsChainComponent {}
