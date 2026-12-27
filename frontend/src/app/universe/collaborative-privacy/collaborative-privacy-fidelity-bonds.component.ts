import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { JoinmarketWarningComponent } from './joinmarket-warning.component';
import { CollaborativePrivacyApiService } from './collaborative-privacy.service';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { MIX_STYLES, btcOf } from './mix-look';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-collaborative-privacy-fidelity-bonds',
  standalone: true,
  imports: [PageStateComponent, JoinmarketWarningComponent, RelativeUrlPipe, CommonModule, RouterModule],
  template: `
    <div class="container-xl mix">
      <h1 i18n="@@mempool.mix-lock.locked-coins">Locked coins</h1>
      <p class="lead-in" i18n="@@mempool.mix-lock.joinmarket-sellers-lock-coins-to-s">JoinMarket sellers lock coins to show they are real.</p>
      <app-joinmarket-warning></app-joinmarket-warning>
      <app-page-state [loading]="loading" [error]="!off && loadError && say.off" (retry)="load()"></app-page-state>
      <p class="lead-in" role="status" *ngIf="!loading && (off || !loadError) && !bonds.length" i18n="@@mempool.mix-lock.no-locked-coins-to-show-right-now">No locked coins to show right now.</p>
      <ul class="cards" *ngIf="bonds.length">
        <li *ngFor="let b of bonds"><h2>{{ btc(b.locked_sats) }}</h2><dl>
          <dt i18n="@@mempool.mix-lock.locked-until-block">Locked until block</dt><dd>{{ (b.locktime_height | number) || say.notKnown }}</dd>
          <dt i18n="@@mempool.ms-lock.now">Now</dt><dd>{{ b.is_active === true ? say.locked : b.is_active === false ? say.openAgain : say.notKnown }}</dd>
          <dt i18n="@@mempool.mix-lock.seller">Seller</dt><dd>{{ b.maker_pubkey || say.notKnown }}</dd>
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
export class CollaborativePrivacyFidelityBondsComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly say = {
    off: $localize`:@@mempool.common.off:Not available right now.`,
    notKnown: $localize`:@@mempool.absp.not-known:Not known`,
    locked: $localize`:@@mempool.vault-path.locked:Locked`,
    openAgain: $localize`:@@mempool.mix-lock.open-again:Open again`,
  };
  private networkSub?: Subscription; private request?: Subscription;
  ngOnDestroy(): void { this.networkSub?.unsubscribe(); this.request?.unsubscribe(); }
  public bonds: any[] = [];

  public loadError: string | null = null;
  public loading = false;
  /** Nobody watches this for us yet, which is not a failed read. */
  off = false;
  readonly btc = btcOf;

  constructor(private api: CollaborativePrivacyApiService) {}

  public ngOnInit(): void { this.networkSub=this.api.networkChanged$.subscribe(()=>this.load()); }
  load(): void {
    this.request?.unsubscribe(); this.bonds=[]; this.loadError=null; this.off=false; this.loading=true;
    this.request=this.api.getFidelityBonds$().subscribe({
      next: res => {
        this.loading = false;
        this.bonds = res;
        this.loadError = null;
      },
      error: err => {
        this.loading = false;
        this.bonds = [];
        this.off = sourceOff(err);
        this.loadError = loadFailureMessage(classifyLoadFailure(err));
      },
    });
  }
}
