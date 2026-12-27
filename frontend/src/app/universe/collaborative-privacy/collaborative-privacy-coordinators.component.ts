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
      <h1 i18n="@@mempool.mix.who-runs-the-mixes">Who runs the mixes</h1>
      <p class="lead-in" i18n="@@mempool.mix-who.they-bring-people-together-they-ne">They bring people together. They never hold your coins.</p>
      <app-page-state [loading]="loading" [error]="!off && loadError && say.off" (retry)="load()"></app-page-state>
      <p class="lead-in" role="status" *ngIf="!loading && (off || !loadError) && !coordinators.length" i18n="@@mempool.mix-who.nobody-to-show-right-now">Nobody to show right now.</p>
      <ul class="cards" *ngIf="coordinators.length">
        <li *ngFor="let c of coordinators"><h2>{{ c.name || say.noNameGiven }}</h2><dl>
          <dt i18n="@@mempool.mix-one.way-to-mix">Way to mix</dt><dd>{{ way(c.protocol) }}</dd>
          <dt i18n="@@mempool.payjoin-check.fee">Fee</dt><dd>{{ c.fee_policy_description || say.notKnown }}</dd>
          <dt i18n="@@mempool.ms-lock.now">Now</dt><dd>{{ health(c.health_status) }}</dd>
        </dl></li>
      </ul>
      <nav aria-label="Next" i18n-aria-label="@@mempool.mix-wabi.next">
        <a class="main" [routerLink]="'/privacy/collaborative/inspect' | relativeUrl" i18n="@@mempool.mix.was-my-payment-mixed">Was my payment mixed?</a>
        <a [routerLink]="'/privacy/collaborative' | relativeUrl" i18n="@@mempool.mix-wabi.back-to-coinjoin">Back to CoinJoin</a>
      </nav>
    </div>
  `,
  styles: [MIX_STYLES],
})
export class CollaborativePrivacyCoordinatorsComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    off: $localize`:@@mempool.common.off:Not available right now.`,
    noNameGiven: $localize`:@@mempool.mix-who.no-name-given:No name given`,
    notKnown: $localize`:@@mempool.absp.not-known:Not known`,
  };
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
