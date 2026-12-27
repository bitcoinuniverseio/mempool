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
      <app-timestamp-head heading="Who puts it in Bitcoin?" i18n-heading="@@mempool.stamp.c-title"></app-timestamp-head>
      <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
      <ng-container *ngIf="!loading && !loadError">
        <section *ngIf="!calendars.length" class="panel"><img src="/resources/universe/brands/opentimestamps.png" alt="OpenTimestamps" width="64" height="64"><div role="status"><h2 i18n="@@mempool.stamp.c-none">No helper is connected here yet</h2></div><p i18n="@@mempool.stamp.free">You can stamp for free at OpenTimestamps.</p>
          <a class="btn btn-primary" href="https://opentimestamps.org" target="_blank" rel="noopener noreferrer"><span i18n="@@mempool.stamp.open-ots">Open OpenTimestamps</span><span class="visually-hidden" i18n="@@mempool.stamp.new-tab"> (opens a new tab)</span></a><a class="btn btn-outline-primary" [routerLink]="'/tools/timestamp/verify' | relativeUrl" i18n="@@mempool.stamp.check-stamp">Check a stamp</a></section>
        <p *ngIf="calendars.length" class="mid" i18n="@@mempool.stamp.c-how">Helpers collect many stamps and put them in one block.</p>
        <ul *ngIf="calendars.length"><li *ngFor="let c of calendars"><h2>{{ c.name }}</h2>
          <span class="state" [class.good]="c.health_status === 'online'">{{ c.health_status === 'online' ? words.now : c.health_status === 'degraded' ? words.slow : words.silent }}</span>
          <span>{{ c.anchored_coverage?.complete === false ? words.least + ' ' : '' }}{{ c.anchored_proofs_count | number }} {{ words.ours }}</span>
          <span *ngIf="c.pending_attestations_count">{{ c.pending_coverage?.complete === false ? words.least + ' ' : '' }}{{ c.pending_attestations_count | number }} {{ words.waiting }}</span>
          <span class="quiet">{{ c.health_observed_at ? words.checked + ' ' + (c.health_observed_at | date:'d MMM, HH:mm') : words.unchecked }}</span></li></ul>
      </ng-container>
    </div>
  `,
  styles: [TIMESTAMP_STYLES, `
    img { border-radius: 14px; }
    ul { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; flex: 0 1 calc((100% - 24px) / 3); gap: 6px; min-width: min(100%, 290px); overflow-wrap: anywhere; padding: 16px; }
    @media (max-width: 700px) { li { flex-basis: 100%; } }
    .state { font-weight: 700; }
    .good { color: var(--u-state-proven); }
  `],
})
export class OpenTimestampsCalendarsComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    now: $localize`:@@mempool.stamp.now:Answers now`,
    slow: $localize`:@@mempool.stamp.slow:Answers slowly`,
    silent: $localize`:@@mempool.stamp.silent:Does not answer`,
    least: $localize`:@@mempool.stamp.least:At least`,
    ours: $localize`:@@mempool.stamp.ours:of our stamps in Bitcoin`,
    waiting: $localize`:@@mempool.stamp.w-waiting:waiting`,
    checked: $localize`:@@mempool.stamp.checked:Checked`,
    unchecked: $localize`:@@mempool.stamp.unchecked:Not checked yet`,
  };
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
