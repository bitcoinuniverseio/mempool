import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { MIX_STYLES, healthOf, wayToMix } from './mix-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-coordinators',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl mix">
      <h1>Who runs the mixes</h1>
      <p class="lead-in">They bring people together. They never hold your coins.</p>
      <app-page-state [loading]="loading" [error]="!off && loadError && 'Not available right now.'" (retry)="load()"></app-page-state>
      <p class="lead-in" role="status" *ngIf="!loading && (off || !loadError) && !coordinators.length">Nobody to show right now.</p>
      <ul class="cards" *ngIf="coordinators.length">
        <li *ngFor="let c of coordinators"><h2>{{ c.name || 'No name given' }}</h2><dl>
          <dt>Way to mix</dt><dd>{{ way(c.protocol) }}</dd>
          <dt>Fee</dt><dd>{{ c.fee_policy_description || 'Not known' }}</dd>
          <dt>Now</dt><dd>{{ health(c.health_status) }}</dd>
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
  /** Nobody watches this for us yet, which is not a failed read. */
  off = false;
  readonly way = wayToMix;
  readonly health = healthOf;

  constructor(private api: CollaborativePrivacyApiService) {}

  public ngOnInit(): void { this.networkSub=this.api.networkChanged$.subscribe(()=>this.load()); }
  load(): void {
    this.request?.unsubscribe(); this.coordinators=[]; this.loadError=null; this.off=false; this.loading=true;
    this.request=this.api.getCoordinators$().subscribe({
      next: res => {
        this.loading = false;
        this.coordinators = res;
        this.loadError = null;
      },
      error: err => {
        this.loading = false;
        this.coordinators = [];
        this.off = sourceOff(err);
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }
}
