import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { Subscription, of, combineLatest } from 'rxjs';
import { BlockPropagationApiService } from './block-propagation.service';
import { BlockPropagationObservation } from './block-propagation.models';
import { RelayPageComponent, howLong, regionWord, viaWord } from './relay-page';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-block-detail', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, RelayPageComponent],
  styleUrls: ['./relay-page.scss'],
  template: `
    <app-relay-page heading="How this block travelled" i18n-heading="@@mempool.travel.how-this-block-travelled" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="block">
        <div class="big">
          <div><strong>{{ time(block.time_to_50_pct_sensors_ms) }}</strong><ng-container i18n="@@mempool.travel.to-reach-half-our-nodes">to reach half our nodes</ng-container></div>
          <div><strong>{{ time(block.time_to_90_pct_sensors_ms) }}</strong><ng-container i18n="@@mempool.travel.to-reach-nearly-all">to reach nearly all</ng-container></div>
          <div><strong>{{ time(block.time_to_100_pct_sensors_ms) }}</strong><ng-container i18n="@@mempool.travel.to-reach-all">to reach all</ng-container></div>
        </div>
        <h2 i18n="@@mempool.travel.our-nodes">Our nodes</h2>
        <p *ngIf="!block.sensor_observations.length" class="none" i18n="@@mempool.travel.no-node-saw-this-block">No node saw this block.</p>
        <ul><li *ngFor="let s of block.sensor_observations"><div class="card">
          <b>{{ region(s.region) }}</b>
          <span class="lane"><span i18n="@@mempool.travel.seen-after">Seen after</span><span>{{ time(s.stages.header_first_seen_ms) }}</span><i [style.--w.%]="share(s.stages.header_first_seen_ms)"></i></span>
          <span class="lane soft"><span i18n="@@mempool.travel.checked-after">Checked after</span><span>{{ time(s.stages.validation_complete_ms) }}</span><i [style.--w.%]="share(s.stages.validation_complete_ms)"></i></span>
          <span>{{ via(s.relay_mechanism) }}</span>
        </div></li></ul>
        <h2 i18n="@@mempool.snapshot.block-n">Block {{ block.height | number }}</h2>
        <a class="btn btn-primary" [routerLink]="['/block/' | relativeUrl, block.block_hash]" i18n="@@mempool.incident.open-block">Open the block</a>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationBlockDetailComponent implements OnInit, OnDestroy {
  block: BlockPropagationObservation | null = null;
  loading = false;
  loadError: string | null = null;
  off = false;
  readonly time = howLong; readonly region = regionWord; readonly via = viaWord;
  share(ms: number): number { return ms / Math.max(1, ...(this.block?.sensor_observations ?? []).map(s => s.stages.validation_complete_ms)) * 100; }
  private request?: Subscription;
  constructor(private route: ActivatedRoute, private api: BlockPropagationApiService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.request?.unsubscribe();
    this.request = watchPropagation(combineLatest([this.api.networkChanged$ ?? of(''), this.route.paramMap]), ([, params]) => this.api.getBlock$(params.get('blockHash') || ''), state => {
      this.block = state.value; this.loading = state.loading; this.loadError = state.error; this.off = state.off;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
