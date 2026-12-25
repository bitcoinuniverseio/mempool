import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { MIX_STYLES } from './mix-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-coordinators',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl mix">
      <h1>Who runs the mixes</h1>
      <p class="lead-in">They bring people together. They never hold your coins.</p>
      <app-page-state [loading]="loading" [error]="loadError && 'Not available right now.'" (retry)="load()"></app-page-state>
      <p class="lead-in" role="status" *ngIf="!loading && !loadError && !coordinators.length">Nobody to show right now.</p>
      <ul class="cards" *ngIf="coordinators.length">
        <li *ngFor="let c of coordinators"><h2>{{ c.name || 'No name given' }}</h2><dl>
          <dt>Way to mix</dt><dd>{{ c.protocol || 'Not known' }}</dd>
          <dt>Fee</dt><dd>{{ c.fee_rate_pct === null || c.fee_rate_pct === undefined ? 'Not known' : c.fee_rate_pct + '%' }}</dd>
          <dt>Now</dt><dd>{{ c.status || 'Not known' }}</dd>
          <ng-container *ngIf="c.onion_endpoint"><dt>Address</dt><dd>{{ c.onion_endpoint }}</dd></ng-container>
        </dl></li>
      </ul>
      <nav aria-label="Next">
        <a class="main" [routerLink]="'/privacy/collaborative/inspect' | relativeUrl">Was my payment mixed?</a>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl">Back to CoinJoin</a>
      </nav>
    </div>
  `,
  styles: [MIX_STYLES],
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
