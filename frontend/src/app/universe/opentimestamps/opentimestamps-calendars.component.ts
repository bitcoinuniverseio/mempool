import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { OpenTimestampsApiService, TimestampCalendar } from './opentimestamps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { TIMESTAMP_STYLES, TimestampHeadComponent } from './timestamp-look';

/**
 * The allowlisted calendars, as this deployment last observed them. A
 * calendar's own queue is not visible through its protocol, so the page shows
 * what was observed: reachability, and the proofs stamped here it anchored.
 */
@Component({
  selector: 'app-opentimestamps-calendars',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, TimestampHeadComponent],
  template: `
    <div class="container-xl py-4">
      <app-timestamp-head heading="Who puts it in Bitcoin?"></app-timestamp-head>
      <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
      <ng-container *ngIf="!loading && !loadError">
        <section *ngIf="!calendars.length" class="panel"><img src="/resources/universe/brands/opentimestamps.png" alt="OpenTimestamps" width="64" height="64"><div role="status"><h2>No helper is connected here yet</h2></div><p>You can stamp for free at OpenTimestamps.</p>
          <a class="btn btn-primary" href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer">Open OpenTimestamps<span class="visually-hidden"> (opens a new tab)</span></a><a class="btn btn-outline-primary" [routerLink]="'/tools/timestamp/verify' | relativeUrl">Check a stamp</a></section>
        <p *ngIf="calendars.length" class="mid">Helpers collect many stamps and put them in one block.</p>
        <ul *ngIf="calendars.length"><li *ngFor="let c of calendars"><h2>{{ c.name }}</h2>
          <span class="state" [class.good]="c.health_status === 'online'">{{ c.health_status === 'online' ? 'Answers now' : c.health_status === 'degraded' ? 'Answers slowly' : 'Does not answer' }}</span>
          <span>{{ c.anchored_coverage?.complete === false ? 'At least ' : '' }}{{ c.anchored_proofs_count | number }} of our stamps in Bitcoin</span>
          <span *ngIf="c.pending_attestations_count">{{ c.pending_coverage?.complete === false ? 'At least ' : '' }}{{ c.pending_attestations_count | number }} waiting</span>
          <span class="quiet">{{ c.health_observed_at ? 'Checked ' + (c.health_observed_at | date:'d MMM, HH:mm') : 'Not checked yet' }}</span></li></ul>
      </ng-container>
    </div>
  `,
  styles: [TIMESTAMP_STYLES, `
    img { border-radius: 14px; }
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); list-style: none; margin: 0; padding: 0; }
    li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 6px; overflow-wrap: anywhere; padding: 16px; }
    .state { font-weight: 700; }
    .good { color: var(--u-state-proven); }
  `],
})
export class OpenTimestampsCalendarsComponent implements OnInit, OnDestroy {
  private subscription?: Subscription;
  public ngOnDestroy(): void { this.subscription?.unsubscribe(); }
  public calendars: TimestampCalendar[] = [];
  public loadError: string | null = null;
  public loading = true;

  constructor(private api: OpenTimestampsApiService) {}

  public ngOnInit(): void {
    this.subscription = this.api.watch(() => this.api.getCalendars$()).subscribe(state => {
      this.loading = state.loading;
      this.loadError = state.error ? loadFailureMessage(classifyLoadFailure(state.error)) : null;
      this.calendars = state.value ?? [];

    });
  }
}
