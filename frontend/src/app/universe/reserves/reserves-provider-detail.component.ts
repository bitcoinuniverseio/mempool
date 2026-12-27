import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, combineLatest, forkJoin, of, catchError, map, startWith, switchMap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ReservesApiService, ReserveProvider, ReserveSnapshot } from './reserves.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { Cover, RESERVES_STYLES, ReserveBarsComponent, ReservesHeadComponent, coverOf } from './reserves-look';

@Component({
  selector: 'app-reserves-provider-detail',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, ReservesHeadComponent, ReserveBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-reserves-head [heading]="provider?.name ?? company"></app-reserves-head>
      <app-page-state [loading]="loading" [error]="error"></app-page-state>
      <ng-container *ngIf="!loading && provider">
        <section class="panel"><app-reserve-bars [held]="provider.total_reserve_sats" [owed]="provider.total_liability_sats"></app-reserve-bars></section>
        <h2 class="mid" i18n="@@mempool.reserves.proofs">Proofs</h2>
        <p *ngIf="!snapshots.length" class="none" i18n="@@mempool.reserves.none">None yet.</p>
        <ul class="proofs">
          <li *ngFor="let s of snapshots"><a [routerLink]="['/intelligence/reserves/snapshot' | relativeUrl, s.snapshot_id]">
            <span><b>{{ s.timestamp_utc | date:'mediumDate' }}</b><small *ngIf="s.block_height != null" i18n="@@mempool.reserves.block-n">Block {{ s.block_height | number }}</small></span>
            <span class="says" [class.good]="cover(s).state === 'covered'" [class.bad]="cover(s).state === 'short'">{{ cover(s).says }}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
          </a></li>
        </ul>
      </ng-container>
    </div>
  `,
  styles: [RESERVES_STYLES, `
    .panel { padding: 24px 20px; text-align: left; }
    .mid { margin: 8px 0 16px; text-align: center; }
    .proofs { display: grid; gap: 12px; list-style: none; margin: 0 auto; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
    .proofs a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 12px; min-height: 72px; padding: 12px 16px; text-decoration: none; }
    .proofs a:hover { border-color: var(--u-brand); }
    .proofs span { display: grid; min-width: 0; }
    .proofs small { color: var(--u-text-secondary); font-size: 1rem; white-space: nowrap; }
    .says { font-weight: 600; margin-left: auto; text-align: right; }
    svg { fill: none; flex: none; height: 20px; stroke: currentColor; stroke-linecap: round; stroke-width: 2; width: 20px; }
  `],
})
export class ReservesProviderDetailComponent implements OnInit, OnDestroy {
  readonly company = $localize`:@@mempool.reserves.k-co:Company`;
  public provider: ReserveProvider | null = null;
  public snapshots: ReserveSnapshot[] = [];
  cover(s: ReserveSnapshot): Cover { return coverOf(s.total_reserve_sats, s.total_liability_sats, s.verified_onchain === true && s.authenticated_root === true); }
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
        this.provider = null; this.snapshots = []; this.error = ''; this.loading = true; this.cd.markForCheck();
        const id = params.get('providerId');
        if (!id || id.length > 256) { this.error = $localize`:@@mempool.reserves.no-provider:Provider not found.`; return of(null); }
        return forkJoin({ provider: this.reservesApi.getProviderById(id), snapshots: this.reservesApi.getSnapshots(id) }).pipe(
          map(value => {
            if (value.provider?.provider_id !== id || !Array.isArray(value.snapshots) || value.snapshots.some(snapshot => snapshot.provider_id !== id)) throw new Error('Mismatched provider evidence');
            return value;
          }),
          catchError(() => { this.error = $localize`:@@mempool.common.off:Not available right now.`; return of(null); }),
        );
      }),
    ).subscribe(value => {
      this.provider = value?.provider ?? null; this.snapshots = value?.snapshots ?? [];
      this.loading = false; this.cd.markForCheck();
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
