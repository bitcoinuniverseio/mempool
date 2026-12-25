import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-coordinators',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl py-4">
      <div class="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
        <div>
          <h1 class="h2 mb-1">CoinJoin coordinators</h1>
          <p class="text-muted mb-0">Coordinators we know about.</p>
        </div>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" class="btn btn-outline-secondary btn-sm">Back</a>
      </div>
      <app-page-state [loading]="loading" [error]="loadError && 'Not available right now.'" (retry)="load()"></app-page-state>
      <p class="text-center py-4" role="status" *ngIf="!loading && !loadError && !coordinators.length">No coordinators right now.</p>

      <div class="card bg-dark border-secondary mb-4" *ngIf="coordinators.length">
        <div class="table-responsive" tabindex="0" role="region" aria-label="Coordinators, scroll horizontally" i18n-aria-label>
          <table class="table table-dark table-hover mb-0">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Protocol</th>
                <th>Fee</th>
                <th>Endpoint</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let c of coordinators">
                <td class="font-monospace text-info">{{ c.coordinator_id }}</td>
                <td class="fw-bold">{{ c.name }}</td>
                <td><span class="badge bg-secondary">{{ c.protocol }}</span></td>
                <td class="text-warning">{{ c.fee_rate_pct }}%</td>
                <td class="font-monospace text-muted small">{{ c.onion_endpoint }}</td>
                <td><span class="badge bg-secondary">{{ c.status | uppercase }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `
})
export class CollaborativePrivacyCoordinatorsComponent implements OnInit, OnDestroy {
  private networkSub?: Subscription; private request?: Subscription;
  ngOnDestroy(): void { this.networkSub?.unsubscribe(); this.request?.unsubscribe(); }
  public coordinators: any[] = [];

  public loadError: string | null = null;
  public loading = false;

  constructor(private api: CollaborativePrivacyApiService) {}

  public ngOnInit(): void { this.networkSub=this.api.networkChanged$.subscribe(()=>this.load()); }
  load(): void {
    this.request?.unsubscribe(); this.coordinators=[]; this.loadError=null; this.loading=true;
    this.request=this.api.getCoordinators$().subscribe({
      next: res => {
        this.loading = false;
        this.coordinators = res;
        this.loadError = null;
      },
      error: err => {
        this.loading = false;
        this.coordinators = [];
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }
}
