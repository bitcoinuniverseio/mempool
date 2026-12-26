import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { ReservesApiService, ReserveProvider } from './reserves.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RESERVES_STYLES, ReserveCompaniesComponent, ReservesHeadComponent } from './reserves-look';

@Component({
  selector: 'app-reserves-providers',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, ReservesHeadComponent, ReserveCompaniesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-reserves-head heading="Companies" i18n-heading="@@mempool.reserves.companies"></app-reserves-head>
      <app-page-state *ngIf="loading" [loading]="true"></app-page-state>
      <app-reserve-companies *ngIf="providers.length" [companies]="providers"></app-reserve-companies>
      <section *ngIf="!loading && !providers.length" class="panel">
        <div role="status"><h2>{{ error && !unpublished ? words.noLoad : words.none }}</h2></div>
        <button *ngIf="error && !unpublished" type="button" class="btn btn-outline-primary" (click)="load()" i18n="@@mempool.common.try-again">Try again</button>
        <a class="btn btn-primary" [routerLink]="'/intelligence/reserves/verify' | relativeUrl" i18n="@@mempool.reserves.check-mine">Check my balance</a>
      </section>
    </div>
  `,
  styles: [RESERVES_STYLES],
})
export class ReservesProvidersComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    noLoad: $localize`:@@mempool.reserves.no-load:We could not load the companies.`,
    none: $localize`:@@mempool.reserves.none-yet:No company has published a proof here yet.`,
  };
  public providers: ReserveProvider[] = [];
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
    this.sub = this.reservesApi.getProviders().subscribe({
      next: (data) => {
        this.providers = data;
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
