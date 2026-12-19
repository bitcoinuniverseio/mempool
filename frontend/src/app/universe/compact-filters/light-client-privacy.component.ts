import { Component, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-light-client-privacy',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Light wallet privacy</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Ways a light wallet can hide what it is looking for.
        </p>

        <nav class="nav nav-pills gap-2 pt-2 border-top border-secondary-subtle" aria-label="Light wallet pages">
          <a class="nav-link" [routerLink]="'/network/light-client' | relativeUrl">Overview</a>
          <a class="nav-link" [routerLink]="'/network/light-client/providers' | relativeUrl">Servers</a>
          <a class="nav-link" [routerLink]="'/network/light-client/filters' | relativeUrl">Filters</a>
          <a class="nav-link" [routerLink]="'/network/light-client/verify' | relativeUrl">Headers</a>
          <a class="nav-link" [routerLink]="'/network/light-client/scan' | relativeUrl">Scan</a>
          <a class="nav-link active" [routerLink]="'/network/light-client/privacy' | relativeUrl">Privacy</a>
        </nav>
      </header>

      <div class="row g-4">
        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Privacy settings</h2><p role="status" class="text-muted">Not available right now.</p>
            <div class="mb-3">
              <div class="form-check form-switch mb-2">
                <input class="form-check-input" type="checkbox" role="switch" disabled id="torRoute" [(ngModel)]="torOnly" />
                <label class="form-check-label fw-bold" for="torRoute">Use Tor</label>
              </div>
              <p class="small text-muted mb-3">
                Hides which blocks you fetch from your IP address.
              </p>

              <div class="form-check form-switch mb-2">
                <input class="form-check-input" type="checkbox" role="switch" disabled id="decoyReqs" [(ngModel)]="decoyRequests" />
                <label class="form-check-label fw-bold" for="decoyReqs">Add decoy requests</label>
              </div>
              <p class="small text-muted mb-3">
                Fetches extra random blocks to hide the real matches.
              </p>

              <div class="form-check form-switch mb-2">
                <input class="form-check-input" type="checkbox" role="switch" disabled id="splitProviders" [(ngModel)]="splitPeers" />
                <label class="form-check-label fw-bold" for="splitProviders">Use separate servers</label>
              </div>
              <p class="small text-muted mb-0">
                Fetches blocks and filters from different peers.
              </p>
            </div>
          </div>
        </div>

        <div class="col-12 col-lg-6">
          <div class="card p-4 bg-body-tertiary border h-100">
            <h2 class="h5 mb-3">Old vs new light wallets</h2>
            <div class="table-responsive" tabindex="0" role="region" aria-label="Old vs new light wallets, scroll sideways" i18n-aria-label>
              <table class="table table-sm table-bordered">
                <thead class="table-light">
                  <tr>
                    <th>Feature</th>
                    <th>Old (Bloom)</th>
                    <th>New (block filters)</th>
                  </tr>
                </thead>
                <tbody class="small">
                  <tr>
                    <td>Who builds the filter</td>
                    <td class="text-danger">Wallet sends it to the server</td>
                    <td class="text-success">Server builds the same one for all</td>
                  </tr>
                  <tr>
                    <td>Leaks your addresses</td>
                    <td class="text-danger">Yes, often</td>
                    <td class="text-success">No, but which blocks you fetch is visible</td>
                  </tr>
                  <tr>
                    <td>Bandwidth</td>
                    <td>Minimal</td>
                    <td>About 4 KB per block</td>
                  </tr>
                  <tr>
                    <td>Load on servers</td>
                    <td class="text-danger">Heavy</td>
                    <td class="text-success">Light</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .nav-link { color: inherit; padding: 0.4rem 0.8rem; border-radius: 0.375rem; }
    .nav-link.active { background-color: var(--bs-primary); color: var(--u-brand-contrast); }
  `],
})
export class LightClientPrivacyComponent {
  torOnly = false;
  decoyRequests = false;
  splitPeers = false;
}
