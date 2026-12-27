import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OffchainApiService, OffchainOperator } from './offchain.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OFFCHAIN_STYLES, OffchainHeadComponent, OffchainPictureComponent } from './offchain-look';

@Component({
  selector: 'app-coinswap-overview',
  standalone: true,
  imports: [PageStateComponent, OffchainHeadComponent, OffchainPictureComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-offchain-head heading="CoinSwap"></app-offchain-head>
      <section class="panel"><app-offchain-picture kind="coinswap"></app-offchain-picture><h2 i18n="@@mempool.swap-home.your-coin-s-past-goes-to-a-strange">Your coin's past goes to a stranger</h2><p i18n="@@mempool.swap-home.you-get-a-coin-with-a-different-pa">You get a coin with a different past.</p><a class="btn btn-primary" [routerLink]="'/offchain/coinswap/inspect' | relativeUrl" i18n="@@mempool.swap.i-title">Check a swap</a></section>
      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <p *ngIf="!loading && (error || !makers.length)" class="none" role="status" i18n="@@mempool.sc-start.we-do-not-list-any-service-yet">We do not list any service yet.</p>
      <ul class="people" *ngIf="makers.length">
        <li *ngFor="let op of makers"><h2>{{ op.display_name }}</h2><p>{{ op.endpoint }}</p></li>
      </ul>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    .none { margin: 8px 0 24px; text-align: center; }
  `],
})
export class CoinswapOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  makers: OffchainOperator[] = [];
  private sub?: Subscription;

  constructor(
    private offchainApi: OffchainApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void { this.load(); }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.sub = this.offchainApi.getOperators$('teleport_coinswap').subscribe({
      next: (data) => {
        this.makers = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = $localize`:@@mempool.common.off:Not available right now.`;
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
