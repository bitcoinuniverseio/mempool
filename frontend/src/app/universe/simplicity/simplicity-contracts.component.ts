import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { SimplicityApiService, SimplicityProgram } from './simplicity.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { SimplicityHeadComponent, SimplicityPictureComponent, SimplicityProgramsComponent, SIMPLICITY_STYLES } from './simplicity-look';

@Component({
  selector: 'app-simplicity-contracts',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, SimplicityHeadComponent, SimplicityPictureComponent, SimplicityProgramsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl page">
      <app-simplicity-head heading="All contracts on Liquid" i18n-heading="@@mempool.sc-all.all-contracts-on-liquid"></app-simplicity-head>
      <p class="panel" *ngIf="loading" role="status" i18n="@@mempool.common.loading">Loading…</p>
      <section class="panel" *ngIf="error">
        <app-simplicity-picture kind="key"></app-simplicity-picture>
        <h2 i18n="@@mempool.sc-all.the-list-is-not-here-yet">The list is not here yet</h2>
        <a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-all.build-one">Build one</a>
      </section>
      <section class="panel" *ngIf="!loading && !error && !programs.length">
        <app-simplicity-picture kind="key"></app-simplicity-picture>
        <h2 i18n="@@mempool.sc-all.none-seen-yet">None seen yet</h2>
        <a class="btn btn-primary" [routerLink]="'/tools/simplicity' | relativeUrl" i18n="@@mempool.sc-all.build-one">Build one</a>
      </section>
      <app-simplicity-programs *ngIf="!loading && programs.length" [programs]="programs"></app-simplicity-programs>
    </div>
  `,
  styles: [SIMPLICITY_STYLES],
})
export class SimplicityContractsComponent implements OnInit, OnDestroy {
  loading = true;
  error: string | null = null;
  programs: SimplicityProgram[] = [];
  private sub?: Subscription;

  constructor(
    private simplicityApi: SimplicityApiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.sub = this.simplicityApi.getPrograms$().subscribe({
      next: (data) => {
        this.programs = data;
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
