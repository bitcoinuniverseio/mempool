import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, forkJoin, of, catchError, map, startWith, switchMap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ReservesApiService, ReserveSnapshot } from './reserves.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RESERVES_STYLES, ReserveBarsComponent, ReservesHeadComponent } from './reserves-look';

@Component({
  selector: 'app-reserves-snapshot-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, ReservesHeadComponent, ReserveBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-reserves-head heading="One proof" i18n-heading="@@mempool.reserves.s-title"></app-reserves-head>
      <app-page-state [loading]="loading" [error]="error"></app-page-state>
      <section *ngIf="!loading && snapshot" class="panel">
        <h2>{{ snapshot.timestamp_utc | date:'longDate' }}</h2>
        <app-reserve-bars [held]="snapshot.total_reserve_sats" [owed]="snapshot.total_liability_sats ?? snapshot.attested_liability_sats" [proven]="snapshot.verified_onchain === true && snapshot.authenticated_root === true"></app-reserve-bars>
        <ul class="checks">
          <li [class.good]="snapshot.verified_onchain">{{ snapshot.verified_onchain ? words.found : words.unchecked }}</li>
          <li [class.good]="snapshot.authenticated_root">{{ snapshot.authenticated_root ? words.signed : words.unsigned }}</li>
        </ul>
        <a class="btn btn-primary" [routerLink]="'/intelligence/reserves/verify' | relativeUrl" i18n="@@mempool.reserves.check-mine">Check my balance</a>
        <a class="btn btn-outline-primary" [routerLink]="['/intelligence/reserves/provider' | relativeUrl, snapshot.provider_id]" i18n="@@mempool.reserves.all-proofs">All its proofs</a>
        <details>
          <summary i18n="@@mempool.common.details">Details</summary>
          <dl>
            <ng-container *ngIf="snapshot.block_height != null"><dt i18n="@@mempool.reserves.block">Block</dt><dd>{{ snapshot.block_height | number }}</dd></ng-container>
            <ng-container *ngIf="snapshot.utxo_count != null"><dt i18n="@@mempool.reserves.coins">Coins</dt><dd>{{ snapshot.utxo_count | number }}</dd></ng-container>
            <dt i18n="@@mempool.reserves.signatures">Signatures</dt><dd>{{ snapshot.signature_count | number }}</dd>
            <dt i18n="@@mempool.reserves.fingerprint">List fingerprint</dt><dd><code>{{ snapshot.merkle_root }}</code></dd>
          </dl>
        </details>
      </section>
    </div>
  `,
  styles: [RESERVES_STYLES, `
    .panel { padding: 24px 20px; }
    app-reserve-bars { text-align: left; }
    dl { display: grid; gap: 4px 16px; grid-template-columns: auto 1fr; margin: 8px 0 0; text-align: left; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { font-weight: 600; margin: 0; min-width: 0; overflow-wrap: anywhere; }
  `],
})
export class ReservesSnapshotDetailComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    found: $localize`:@@mempool.reserves.found:Coins found on Bitcoin`,
    unchecked: $localize`:@@mempool.reserves.unchecked:Coins not checked on Bitcoin`,
    signed: $localize`:@@mempool.reserves.signed:Signed by the company`,
    unsigned: $localize`:@@mempool.reserves.unsigned:Company signature not confirmed`,
  };
  public snapshot: ReserveSnapshot | null = null;
  public loading = true;
  public error = '';

  private sub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private reservesApi: ReservesApiService,
    private cd: ChangeDetectorRef,
    private state: StateService,
  ) {}

  public ngOnInit(): void {
    this.sub = combineLatest([this.route.paramMap, this.state.networkChanged$.pipe(startWith(this.state.network))]).pipe(
      switchMap(([params]) => {
        this.snapshot = null; this.error = ''; this.loading = true; this.cd.markForCheck();
        const id = params.get('snapshotId');
        if (!id || id.length > 256) { this.error = $localize`:@@mempool.reserves.no-snapshot:Snapshot not found.`; return of(null); }
        return this.reservesApi.getSnapshotById(id).pipe(
          map(value => { if (value?.snapshot_id !== id) throw new Error('Mismatched snapshot'); return value; }),
          catchError(() => { this.error = $localize`:@@mempool.common.off:Not available right now.`; return of(null); }),
        );
      }),
    ).subscribe(value => { this.snapshot = value; this.loading = false; this.cd.markForCheck(); });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
