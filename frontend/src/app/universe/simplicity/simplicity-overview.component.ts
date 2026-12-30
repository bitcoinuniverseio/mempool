import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SimplicityApiService, SimplicityOverview } from './simplicity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SimplicityHeadComponent, SimplicityPictureComponent, SimplicityProgramsComponent, SIMPLICITY_STYLES } from './simplicity-look';

@Component({
  selector: 'app-simplicity-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SimplicityHeadComponent, SimplicityPictureComponent, SimplicityProgramsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <app-simplicity-head heading="Smart contracts on Liquid" i18n-heading="@@mempool.sc-home.smart-contracts-on-liquid"></app-simplicity-head>
      <p class="panel" *ngIf="loading" role="status" i18n="@@mempool.common.loading">Loading…</p>
      <section class="panel" *ngIf="error">
        <app-simplicity-picture kind="key"></app-simplicity-picture>
        <h2 i18n="@@mempool.sc-all.the-list-is-not-here-yet">The list is not here yet</h2>
        <a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-all.build-one">Build one</a>
      </section>
      <section class="panel" *ngIf="!loading && overview && !overview.recent_programs?.length">
        <app-simplicity-picture kind="key"></app-simplicity-picture>
        <h2 i18n="@@mempool.sc-all.none-seen-yet">None seen yet</h2>
        <a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-all.build-one">Build one</a>
      </section>

      <ng-container *ngIf="!loading && overview?.recent_programs?.length">
        <section class="panel">
          <ul class="facts">
            <li><strong>{{ overview.total_programs | number }}</strong><span i18n="@@mempool.sc-home.contracts">Contracts</span></li>
            <li><strong>{{ overview.total_occurrences | number }}</strong><span i18n="@@mempool.sc-home.times-used">Times used</span></li>
            <li><strong>{{ overview.verified_proofs_count | number }}</strong><span i18n="@@mempool.sc-home.proofs-checked">Proofs checked</span></li>
          </ul>
        </section>
        <app-simplicity-programs [programs]="overview.recent_programs"></app-simplicity-programs>
        <div class="go"><a class="btn btn-outline-primary" [routerLink]="'/liquid/simplicity/contracts' | relativeUrl" i18n="@@mempool.sc-home.all-contracts">All contracts</a><a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-all.build-one">Build one</a></div>
      </ng-container>
    </div>
  `,
  styles: [SIMPLICITY_STYLES],
})
export class SimplicityOverviewComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  overview: SimplicityOverview | null = null;
  private sub?: Subscription;

  constructor(
    private simplicityApi: SimplicityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.simplicityApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.error = loadFailureMessage(classifyLoadFailure(err));
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
