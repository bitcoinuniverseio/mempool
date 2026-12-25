import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { JoinmarketWarningComponent } from './joinmarket-warning.component';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { MIX_STYLES } from './mix-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-fidelity-bonds',
  standalone: true,
  imports: [PageStateComponent, JoinmarketWarningComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl mix">
      <h1>Locked coins</h1>
      <p class="lead-in">JoinMarket sellers lock coins to show they are real.</p>
      <app-joinmarket-warning></app-joinmarket-warning>
      <app-page-state [loading]="loading" [error]="loadError && 'Not available right now.'" (retry)="load()"></app-page-state>
      <p class="lead-in" role="status" *ngIf="!loading && !loadError && !bonds.length">No locked coins to show right now.</p>
      <ul class="cards" *ngIf="bonds.length">
        <li *ngFor="let b of bonds"><h2>{{ b.amount_btc === null || b.amount_btc === undefined ? 'Amount not known' : b.amount_btc + ' BTC' }}</h2><dl>
          <dt>Locked until block</dt><dd>{{ (b.lock_expiry_block | number) || 'Not known' }}</dd>
          <dt>Score</dt><dd>{{ (b.fidelity_score | number) || 'Not known' }}</dd>
          <dt>Now</dt><dd>{{ b.status || 'Not known' }}</dd>
          <dt>Seller</dt><dd>{{ b.maker_pubkey || 'Not known' }}</dd>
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
