import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DlcApiService, DlcEvent } from './dlc.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { DLC_STYLES, DlcHeadComponent, DlcOffComponent, questionOf, signedSays } from './dlc-look';

@Component({
  selector: 'app-dlc-events',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, DlcHeadComponent, DlcOffComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head heading="What judges will answer" i18n-heading="@@mempool.dlc-asks.what-judges-will-answer"></app-dlc-head>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <app-dlc-off *ngIf="off"></app-dlc-off>
      <p *ngIf="!loading && !error && !events.length" class="mid quiet" role="status" i18n="@@mempool.dlc-asks.no-question-yet">No question yet.</p>
      <ul *ngIf="!loading && events.length" class="cards">
        <li *ngFor="let ev of events"><a [routerLink]="['/contracts/dlc/event' | relativeUrl, ev.event_id]"><span>{{ questionOf(ev) }}</span></a><span class="code">{{ ev.event_id }}</span><span class="quiet">{{ ev.event_maturity_epoch ? (ev.event_maturity_epoch * 1000 | date:'d MMM y, HH:mm') : ev.maturity_formatted }}</span><span [class.good]="ev.verified === true">{{ signedSays(ev.verified) }}</span></li>
      </ul>
    </div>
  `,
  styles: [DLC_STYLES],
})
export class DlcEventsComponent implements OnInit, OnDestroy {
  readonly questionOf = questionOf;
  readonly signedSays = signedSays;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  events: DlcEvent[] = [];
  private sub?: Subscription;

  constructor(private dlcApi: DlcApiService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.sub = this.dlcApi.getEvents$().subscribe({
      next: (data) => {
        this.events = data;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: err => { this.off = sourceOff(err);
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
