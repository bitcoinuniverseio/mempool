import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { OpenTimestampsApiService, TimestampsOverview } from './opentimestamps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { StampedBlock, StampedBlocksComponent, TIMESTAMP_STYLES, TimestampHeadComponent, stampedBlocks } from './timestamp-look';

/**
 * The timestamps overview. Every figure is this deployment's own record: the
 * digests stamped here, how many of them a calendar has anchored in Bitcoin,
 * and which allowlisted calendars answered when last asked.
 */
@Component({
  selector: 'app-opentimestamps-overview',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, TimestampHeadComponent, StampedBlocksComponent],
  template: `
    <div class="container-xl py-4">
      <app-timestamp-head heading="Prove when you had it" i18n-heading="@@mempool.stamp.o-title"></app-timestamp-head>
      <section class="panel">
        <svg viewBox="0 0 340 120" aria-hidden="true">
          <path d="M22 18h34l18 18v62H22z M56 18v18h18" /><path class="soft" d="M34 54h28 M34 68h28 M34 82h16" />
          <path class="go" d="M92 60h26 M110 52l9 8-9 8" />
          <path class="stamp" d="M160 62c0-12-8-14-8-26a18 18 0 0 1 36 0c0 12-8 14-8 26 M140 62h60v16h-60z M144 92h52" />
          <path class="go" d="M218 60h26 M236 52l9 8-9 8" />
          <rect x="262" y="24" width="60" height="72" rx="10" /><path class="soft" d="M262 44h60 M278 16v14 M306 16v14" /><image href="/resources/universe/chains/bitcoin.svg" x="277" y="53" width="30" height="30" />
        </svg>
        <div class="names" aria-hidden="true"><b i18n="@@mempool.stamp.your-file">Your file</b><b i18n="@@mempool.stamp.t-stamp2">Stamp</b><b i18n="@@mempool.stamp.its-date">Its date</b></div>
        <div class="choose"><a class="btn btn-primary" [routerLink]="'/tools/timestamp/stamp' | relativeUrl" i18n="@@mempool.stamp.stamp-file">Stamp a file</a><a class="btn btn-outline-primary" [routerLink]="'/tools/timestamp/verify' | relativeUrl" i18n="@@mempool.stamp.check-stamp">Check a stamp</a></div>
        <p class="quiet" i18n="@@mempool.stamp.o-what">A photo, a contract, an idea. It stays with you.</p>
      </section>
      <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
      <section *ngIf="overview as o" class="now">
        <p class="big">{{ o.bitcoin_confirmed_proofs === null ? words.unknown : (o.bitcoin_confirmed_proofs | number) }}</p>
        <p>{{ o.bitcoin_confirmed_proofs === 1 ? words.one : words.many }}</p>
        <p *ngIf="o.pending_calendar_attestations" class="quiet" i18n="@@mempool.stamp.o-waiting">{{ o.pending_calendar_attestations | number }} waiting for a block</p>
        <p *ngIf="o.storage === 'memory'" class="quiet" i18n="@@mempool.stamp.o-memory">Records here are lost on restart.</p>
        <app-stamped-blocks *ngIf="blocks.length" [blocks]="blocks.slice(0, 3)"></app-stamped-blocks>
        <a *ngIf="blocks.length > 3" class="btn btn-outline-primary" [routerLink]="'/intelligence/timestamps/batches' | relativeUrl" i18n="@@mempool.stamp.o-all">See all blocks</a>
      </section>
    </div>
  `,
  styles: [TIMESTAMP_STYLES, `
    svg { color: var(--u-text-secondary); fill: none; max-width: 480px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .stamp { stroke: var(--u-brand); stroke-width: 3.5; }
    .go { stroke: var(--u-brand); }
    .soft { opacity: 0.6; }
    .names { display: grid; gap: 8px; grid-template-columns: repeat(3, 1fr); margin-top: -8px; max-width: 480px; width: 100%; }
    .choose { display: flex; flex-wrap: wrap; gap: 12px; width: 100%; }
    .choose .btn { flex: 1 1 11rem; }
    .now { display: grid; gap: 8px; justify-items: center; margin-top: 24px; text-align: center; }
    app-stamped-blocks { display: block; margin-top: 12px; max-width: 420px; text-align: left; width: 100%; }
  `],
})
export class OpenTimestampsOverviewComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly words = {
    one: $localize`:@@mempool.stamp.one:stamp made here and now in Bitcoin`,
    many: $localize`:@@mempool.stamp.many:stamps made here and now in Bitcoin`,
    unknown: $localize`:@@mempool.common.unknown:Unknown`,
  };
  public blocks: StampedBlock[] = [];
  private subscription?: Subscription;
  public ngOnDestroy(): void { this.subscription?.unsubscribe(); }
  public overview: TimestampsOverview | null = null;
  public loadError: string | null = null;
  public loading = true;

  constructor(private api: OpenTimestampsApiService) {}

  public ngOnInit(): void {
    this.subscription = this.api.watch(() => this.api.getOverview$()).subscribe(state => {
      this.loading = state.loading;
      this.loadError = state.error ? loadFailureMessage(classifyLoadFailure(state.error)) : null;
      this.overview = state.value;
      this.blocks = stampedBlocks(state.value?.recent_anchors);
    });
  }
}
