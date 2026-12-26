import { Subscription } from 'rxjs';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { OpenTimestampsApiService, TimestampAnchor, TimestampCoverage } from './opentimestamps.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { StampedBlock, StampedBlocksComponent, TIMESTAMP_STYLES, TimestampHeadComponent, stampedBlocks } from './timestamp-look';

/**
 * Bitcoin blocks that anchored proofs stamped through this deployment, one
 * row per calendar and block. A proof commits to the block's Merkle root and
 * never names the calendar's transaction, so there is no txid to show.
 */
@Component({
  selector: 'app-opentimestamps-batches',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, TimestampHeadComponent, StampedBlocksComponent],
  template: `
    <div class="container-xl py-4">
      <app-timestamp-head heading="Stamps in Bitcoin" i18n-heading="@@mempool.stamp.b-title"></app-timestamp-head>
      <app-page-state [loading]="loading" [error]="loadError"></app-page-state>
      <ng-container *ngIf="!loading && !loadError">
        <section *ngIf="!anchors.length" class="panel"><div role="status"><h2 i18n="@@mempool.stamp.b-none">No stamp in a block yet</h2></div><a class="btn btn-primary" [routerLink]="'/tools/timestamp/stamp' | relativeUrl" i18n="@@mempool.stamp.stamp-file">Stamp a file</a></section>
        <app-stamped-blocks [blocks]="blocks" [more]="true"></app-stamped-blocks>
        <p class="mid quiet" *ngIf="coverage && !coverage.complete" i18n="@@mempool.stamp.b-recent">Showing recent records only.</p>
      </ng-container>
    </div>
  `,
  styles: [TIMESTAMP_STYLES],
})
export class OpenTimestampsBatchesComponent implements OnInit, OnDestroy {
  public blocks: StampedBlock[] = [];
  private subscription?: Subscription;
  public ngOnDestroy(): void { this.subscription?.unsubscribe(); }
  public coverage: TimestampCoverage | null = null;
  public anchors: TimestampAnchor[] = [];
  public loadError: string | null = null;
  public loading = true;

  constructor(private api: OpenTimestampsApiService) {}

  public ngOnInit(): void {
    this.subscription = this.api.watch(() => this.api.getAnchorPage$()).subscribe(state => {
      this.loading = state.loading;
      this.loadError = state.error ? loadFailureMessage(classifyLoadFailure(state.error)) : null;
      this.anchors = state.value?.anchors ?? [];
      this.coverage = state.value?.coverage ?? null;
      this.blocks = stampedBlocks(this.anchors);
    });
  }
}
