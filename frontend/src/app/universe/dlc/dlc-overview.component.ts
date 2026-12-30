import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DlcApiService, DlcOverview } from './dlc.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { DLC_STYLES, DlcHeadComponent, DlcTryComponent, count, questionOf, signedSays } from './dlc-look';

@Component({
  selector: 'app-dlc-overview',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, DlcHeadComponent, DlcTryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head heading="A bet that pays itself" i18n-heading="@@mempool.dlc.a-bet-that-pays-itself"></app-dlc-head>
      <section class="panel">
        <app-dlc-try></app-dlc-try>
        <a class="btn btn-primary" [routerLink]="'/contracts/dlc/inspect' | relativeUrl" i18n="@@mempool.dlc.check-my-contract">Check my contract</a>
        <p class="quiet" i18n="@@mempool.dlc.the-judge-oracle-signs-the-result">The judge (oracle) signs the result. Bitcoin pays the winner.</p>
      </section>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <ng-container *ngIf="!loading && overview as o">
        <p *ngIf="o.verified_conflicts > 0" class="panel alarm" role="alert"><b>{{ cheats(o.verified_conflicts) }}</b></p>
        <h2 class="mid" i18n="@@mempool.dlc.judges-and-their-questions">Judges and their questions</h2>
        <p class="mid" i18n="@@mempool.dlc.n-of-n-judges-answer-now">{{ count(o.healthy_oracles) }} of {{ count(o.total_oracles) }} judges answer now</p>
        <ul class="cards"><li *ngFor="let ev of o.recent_events" class="question"><a [routerLink]="['/contracts/dlc/event' | relativeUrl, ev.event_id]"><span>{{ questionOf(ev) }}</span></a><span class="code">{{ ev.event_id }}</span><span *ngIf="ev.maturity_formatted" class="quiet">{{ ev.maturity_formatted }}</span><span class="signed" [class.good]="ev.verified === true">{{ signedSays(ev.verified) }}</span></li></ul>
        <p class="mid"><a class="btn btn-outline-primary" [routerLink]="'/contracts/dlc/oracles' | relativeUrl" i18n="@@mempool.dlc.see-all-judges">See all judges</a></p>
      </ng-container>
    </div>
  `,
  styles: [DLC_STYLES, `
    .panel.alarm { border: 2px solid var(--u-state-unavailable); }
  `],
})
export class DlcOverviewComponent implements OnInit, OnDestroy {
  cheats(count: number): string { return count === 1 ? $localize`:@@mempool.dlc.cheat:Watch out: 1 judge gave two answers to the same question.` : $localize`:@@mempool.dlc.cheats:Watch out: ${count.toLocaleString('en-US')}:n: judges gave two answers to the same question.`; }
  readonly count = count;
  readonly questionOf = questionOf;
  readonly signedSays = signedSays;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  overview: DlcOverview | null = null;
  private sub?: Subscription;

  constructor(private dlcApi: DlcApiService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.sub = this.dlcApi.getOverview$().subscribe({
      next: (data) => {
        this.overview = data;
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
