import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { BlockPropagationApiService } from './block-propagation.service';
import { BlockPropagationOverview } from './block-propagation.models';
import { RelayPageComponent, howLong } from './relay-page';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-overview', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, RelayPageComponent],
  styleUrls: ['./relay-page.scss'],
  template: `
    <app-relay-page heading="How fast blocks travel" i18n-heading="@@mempool.speed.how-fast-blocks-travel" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="overview">
        <div class="big">
          <div><strong>{{ time(overview.average_propagation_time_50_pct_ms) }}</strong><ng-container i18n="@@mempool.travel.to-reach-half-our-nodes">to reach half our nodes</ng-container></div>
          <div><strong>{{ time(overview.average_propagation_time_90_pct_ms) }}</strong><ng-container i18n="@@mempool.travel.to-reach-nearly-all">to reach nearly all</ng-container></div>
          <div><strong>{{ overview.active_sensors_count | number }}</strong><ng-container i18n="@@mempool.speed.nodes-watching">nodes watching</ng-container></div>
        </div>
        <h2 i18n="@@mempool.speed.latest-blocks">Latest blocks</h2>
        <p *ngIf="!overview.recent_blocks.length" class="none" i18n="@@mempool.speed.no-blocks-yet">No blocks yet.</p>
        <ul><li *ngFor="let b of overview.recent_blocks"><a class="card" [routerLink]="['/network/blocks' | relativeUrl, b.block_hash]">
          <b i18n="@@mempool.snapshot.block-n">Block {{ b.height | number }}</b>
          <span class="lane"><span i18n="@@mempool.speed.half">Half</span><span>{{ time(b.time_to_50_pct_sensors_ms) }}</span><i [style.--w.%]="share(b.time_to_50_pct_sensors_ms)"></i></span>
          <span class="lane soft"><span i18n="@@mempool.speed.nearly-all">Nearly all</span><span>{{ time(b.time_to_90_pct_sensors_ms) }}</span><i [style.--w.%]="share(b.time_to_90_pct_sensors_ms)"></i></span>
        </a></li></ul>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationOverviewComponent implements OnInit, OnDestroy {
  overview: BlockPropagationOverview | null = null;
  loading = false;
  loadError: string | null = null;
  off = false;
  readonly time = howLong;
  /** Every bar uses the slowest block shown as its full width. */
  share(ms: number): number { return ms / Math.max(1, ...(this.overview?.recent_blocks ?? []).map(b => b.time_to_90_pct_sensors_ms)) * 100; }
  private request?: Subscription;
  constructor(private api: BlockPropagationApiService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.request?.unsubscribe();
    this.request = watchPropagation(this.api.networkChanged$ ?? of(''), () => this.api.getOverview$(), state => {
      this.overview = state.value; this.loading = state.loading; this.loadError = state.error; this.off = state.off;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
