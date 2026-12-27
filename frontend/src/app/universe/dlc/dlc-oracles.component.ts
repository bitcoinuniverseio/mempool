import { DlcOracleVerifyComponent } from './dlc-oracle-verify.component';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { DlcApiService, DlcOracle } from './dlc.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { sourceOff } from '@app/universe/page-state/source-off';
import { DLC_STYLES, DlcHeadComponent, count, healthSays } from './dlc-look';

@Component({
  selector: 'app-dlc-oracles',
  standalone: true,
  imports: [PageStateComponent, RelativeUrlPipe, CommonModule, RouterModule, DlcHeadComponent, DlcOracleVerifyComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-dlc-head heading="Can I trust the judge?" i18n-heading="@@mempool.dlc-judges.can-i-trust-the-judge"></app-dlc-head>
      <app-dlc-oracle-verify></app-dlc-oracle-verify>
      <app-page-state [loading]="loading" [error]="!off && error"></app-page-state>
      <p *ngIf="off" class="mid quiet" role="status" i18n="@@mempool.dlc-judges.we-do-not-watch-any-judge-yet">We do not watch any judge yet.</p>
      <p *ngIf="!loading && !error && !oracles.length" class="mid quiet" role="status" i18n="@@mempool.dlc-judges.no-judge-yet">No judge yet.</p>
      <ul *ngIf="!loading && oracles.length" class="cards">
        <li *ngFor="let o of oracles"><a [routerLink]="['/contracts/dlc/oracle' | relativeUrl, o.oracle_id]"><span>{{ o.display_name || o.oracle_id }}</span></a>
          <span [class.good]="o.health === 'healthy'" [class.bad]="o.health === 'inactive'">{{ healthSays(o.health) }}</span>
          <b *ngIf="o.coverage?.active_conflicts > 0" class="bad" i18n="@@mempool.dlc-judges.gave-two-answers-to-one-question">Gave two answers to one question</b>
          <span class="quiet" i18n="@@mempool.dlc-judges.n-answers-so-far">{{ count(o.coverage?.total_attestations) }} answers so far</span></li>
      </ul>
    </div>
  `,
  styles: [DLC_STYLES],
})
export class DlcOraclesComponent implements OnInit, OnDestroy {
  readonly count = count;
  readonly healthSays = healthSays;
  loading = true;
  error: string | null = null;
  /** The server has no source for this, which is not a failed read. */
  off = false;
  oracles: DlcOracle[] = [];
  private sub?: Subscription;

  constructor(private dlcApi: DlcApiService, private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    this.sub = this.dlcApi.getOracles$().subscribe({
      next: (data) => {
        this.oracles = data;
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
