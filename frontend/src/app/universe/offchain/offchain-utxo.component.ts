import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OffchainApiService, OffchainOverview } from './offchain.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OFFCHAIN_STYLES, OffchainHeadComponent, OffchainPictureComponent } from './offchain-look';

@Component({
  selector: 'app-offchain-utxo',
  standalone: true,
  imports: [OffchainHeadComponent, OffchainPictureComponent, RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-offchain-head heading="Pass on bitcoin off the chain" i18n-heading="@@mempool.off-home.pass-on-bitcoin-off-the-chain"></app-offchain-head>
      <div class="ways">
        <section class="panel"><app-offchain-picture kind="statechain"></app-offchain-picture><h2>Statechain</h2><p i18n="@@mempool.off-home.hand-over-a-whole-coin">Hand over a whole coin.</p><a class="btn btn-primary" [routerLink]="'/offchain/statechains/verify' | relativeUrl" i18n="@@mempool.off-home.check-a-transfer">Check a transfer</a></section>
        <section class="panel"><app-offchain-picture kind="coinswap"></app-offchain-picture><h2>CoinSwap</h2><p i18n="@@mempool.off-home.trade-coins-hide-the-trail">Trade coins, hide the trail.</p><a class="btn btn-primary" [routerLink]="'/offchain/coinswap/inspect' | relativeUrl" i18n="@@mempool.swap.i-title">Check a swap</a></section>
      </div>
      <section class="panel"><h2 i18n="@@mempool.off-home.other-side-gone-quiet">Other side gone quiet?</h2><p i18n="@@mempool.off-home.your-backup-file-brings-your-coins">Your backup file brings your coins back.</p><a class="btn btn-outline-primary" [routerLink]="'/offchain/recovery' | relativeUrl" i18n="@@mempool.off-home.get-coins-back">Get coins back</a></section>
      <ng-container *ngIf="overview?.featured_operators?.length">
        <h2 class="mid" i18n="@@mempool.off-home.services">Services</h2>
        <ul class="people"><li *ngFor="let op of overview.featured_operators"><h2>{{ op.display_name }}</h2><p>{{ op.protocol === 'teleport_coinswap' ? 'CoinSwap' : 'Statechain' }}</p><a [routerLink]="['/offchain/statechains/operator' | relativeUrl, op.operator_id]"><ng-container i18n="@@mempool.common.details">Details</ng-container><span class="visually-hidden"> of {{ op.display_name }}</span></a></li></ul>
      </ng-container>
    </div>
  `,
  styles: [OFFCHAIN_STYLES, `
    .panel { max-width: 960px; }
    .ways { display: grid; gap: 0 16px; margin: 0 auto; max-width: 960px; }
    .ways .panel { margin: 0 0 16px; }
    .mid { margin: 8px 0 16px; text-align: center; }
    @media (min-width: 768px) { .ways { grid-template-columns: 1fr 1fr; } }
  `],
})
export class OffchainUtxoComponent implements OnInit, OnDestroy {
  /** Only adds the list of services. The page is complete without it. */
  overview: OffchainOverview | null = null;
  private sub?: Subscription;

  constructor(
    private offchainApi: OffchainApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.offchainApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.cdr.markForCheck();
      },
      error: () => undefined,
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
