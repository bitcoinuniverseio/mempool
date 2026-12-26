import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ReservesApiService, ReservesOverview } from './reserves.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RESERVES_STYLES, ReserveCompaniesComponent, ReservesHeadComponent } from './reserves-look';

@Component({
  selector: 'app-reserves-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, ReservesHeadComponent, ReserveCompaniesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-reserves-head heading="Is your bitcoin really there?" i18n-heading="@@mempool.reserves.o-title"></app-reserves-head>
      <section class="panel">
        <svg class="picture" viewBox="0 0 340 130" role="img" aria-label="You hand your bitcoin to a company. It should hold as much as it owes." i18n-aria-label="@@mempool.reserves.o-pic">
          <circle cx="46" cy="42" r="16" /><path d="M18 90c0-34 56-34 56 0" />
          <path class="hot" d="M92 62h54M136 53l10 9-10 9" /><image href="/resources/universe/chains/bitcoin.svg" x="100" y="16" width="34" height="34" />
          <rect x="170" y="14" width="140" height="92" rx="14" /><path d="M188 106v12M292 106v12" /><circle cx="240" cy="60" r="28" /><path class="hot" d="m227 60 9 10 18-20" />
        </svg>
        <h2 i18n="@@mempool.reserves.o-keeps">A company keeps your bitcoin?</h2>
        <p i18n="@@mempool.reserves.o-list">Check that your balance is on its list.</p>
        <a class="btn btn-primary" [routerLink]="'/intelligence/reserves/verify' | relativeUrl" i18n="@@mempool.reserves.check-mine">Check my balance</a>
      </section>
      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <app-reserve-companies *ngIf="overview?.providers?.length" [companies]="overview.providers"></app-reserve-companies>
      <p *ngIf="!loading && !overview?.providers?.length && (unpublished || !error)" class="none" role="status" i18n="@@mempool.reserves.none-yet">No company has published a proof here yet.</p>
      <div *ngIf="!loading && error && !unpublished" class="none" role="status"><p i18n="@@mempool.reserves.no-load">We could not load the companies.</p><button type="button" class="btn btn-outline-primary" (click)="load()" i18n="@@mempool.common.try-again">Try again</button></div>
    </div>
  `,
  styles: [RESERVES_STYLES, `
    .picture { color: var(--u-text-secondary); fill: none; max-width: 440px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    div.none { display: grid; gap: 12px; justify-items: center; }
  `],
})
export class ReservesOverviewComponent implements OnInit, OnDestroy {
  public overview: ReservesOverview | null = null;
  public loading = true;
  public error = '';

  private sub?: Subscription;

  constructor(
    private reservesApi: ReservesApiService,
    private cd: ChangeDetectorRef,
  ) {}

  /** The server answered that no company has published here, which is not a failed read. */
  public unpublished = false;

  public ngOnInit(): void { this.load(); }

  public load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = '';
    this.unpublished = false;
    this.sub = this.reservesApi.getOverview().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cd.markForCheck();
      },
      error: (err) => {
        this.unpublished = err?.error?.stage === 'unavailable-attestation-ingest';
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cd.markForCheck();
      },
    });
  }

  public ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
