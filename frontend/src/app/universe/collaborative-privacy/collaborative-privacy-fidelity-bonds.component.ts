import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { JoinmarketWarningComponent } from './joinmarket-warning.component';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-fidelity-bonds',
  standalone: true,
  imports: [PageStateComponent, JoinmarketWarningComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl py-4">
      <div class="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
        <div>
          <h1 class="h2 mb-1">JoinMarket bonds</h1>
          <p class="text-muted mb-0">Coins makers lock up to show they are real.</p>
        </div>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" class="btn btn-outline-secondary btn-sm">Back</a>
      </div>
      <app-joinmarket-warning class="d-block mb-4"></app-joinmarket-warning>
      <app-page-state [loading]="loading" [error]="loadError && 'Not available right now.'" (retry)="load()"></app-page-state>
      <p class="text-center py-4" role="status" *ngIf="!loading && !loadError && !bonds.length">No bonds right now.</p>

      <div class="card bg-dark border-secondary mb-4" *ngIf="bonds.length">
        <div class="table-responsive" tabindex="0" role="region" aria-label="Bonds, scroll horizontally" i18n-aria-label>
          <table class="table table-dark table-hover mb-0">
            <thead>
              <tr>
                <th>Bond</th>
                <th>Maker</th>
                <th>Amount</th>
                <th>Unlocks at block</th>
                <th>Score</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let b of bonds">
                <td class="font-monospace text-info">{{ b.bond_id }}</td>
                <td class="font-monospace text-muted">{{ b.maker_pubkey }}</td>
                <td class="fw-bold text-success">{{ b.amount_btc ?? 'Unknown' }} BTC</td>
                <td class="fw-semibold">{{ b.lock_expiry_block }}</td>
                <td class="text-warning font-monospace">{{ b.fidelity_score | number }}</td>
                <td><span class="badge bg-secondary">{{ b.status | uppercase }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `
})
export class CollaborativePrivacyFidelityBondsComponent implements OnInit, OnDestroy {
  private networkSub?: Subscription; private request?: Subscription;
  ngOnDestroy(): void { this.networkSub?.unsubscribe(); this.request?.unsubscribe(); }
  public bonds: any[] = [];

  public loadError: string | null = null;
  public loading = false;

  constructor(private api: CollaborativePrivacyApiService) {}

  public ngOnInit(): void { this.networkSub=this.api.networkChanged$.subscribe(()=>this.load()); }
  load(): void {
    this.request?.unsubscribe(); this.bonds=[]; this.loadError=null; this.loading=true;
    this.request=this.api.getFidelityBonds$().subscribe({
      next: res => {
        this.loading = false;
        this.bonds = res;
        this.loadError = null;
      },
      error: err => {
        this.loading = false;
        this.bonds = [];
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }
}
