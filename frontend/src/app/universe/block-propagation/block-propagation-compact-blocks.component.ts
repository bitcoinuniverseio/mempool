import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription, of } from 'rxjs';
import { BlockPropagationApiService } from './block-propagation.service';
import { CompactBlockDetail } from './block-propagation.models';
import { RelayPageComponent } from './relay-page';
import { watchPropagation } from './propagation-load';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-block-propagation-compact-blocks', standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, RelayPageComponent],
  styleUrls: ['./relay-page.scss'],
  template: `
    <app-relay-page heading="Compact blocks" i18n-heading="@@mempool.compact.compact-blocks" [loading]="loading" [error]="loadError" [off]="off" (retry)="load()">
      <ng-container *ngIf="compactBlocks">
        <p *ngIf="!compactBlocks.length" class="none" i18n="@@mempool.speed.no-blocks-yet">No blocks yet.</p>
        <ul><li *ngFor="let cb of compactBlocks"><a class="card" [routerLink]="['/network/blocks' | relativeUrl, cb.block_hash]">
          <b i18n="@@mempool.snapshot.block-n">Block {{ cb.height | number }}</b>
          <span class="lane"><span i18n="@@mempool.compact.already-here">Already here</span><span>{{ known(cb) | number:'1.0-1' }}%</span><i [style.--w.%]="known(cb)"></i></span>
          <span>{{ fetched(cb.missing_tx_count) }}</span>
          <span class="state" [class.good]="cb.reconstruction_success && !cb.full_block_fallback">{{ cb.full_block_fallback ? say.downloadedWhole : cb.reconstruction_success ? say.putTogetherHere : say.couldNotBePutTogether }}</span>
        </a></li></ul>
      </ng-container>
    </app-relay-page>
  `,
})
export class BlockPropagationCompactBlocksComponent implements OnInit, OnDestroy {
  fetched(count: number): string { return count === 1 ? $localize`:@@mempool.compact.fetched-one:1 transaction had to be fetched` : $localize`:@@mempool.compact.fetched:${count.toLocaleString('en-US')}:n: transactions had to be fetched`; }
  /** Words the page switches between. */
  readonly say = {
    downloadedWhole: $localize`:@@mempool.compact.downloaded-whole:Downloaded whole`,
    putTogetherHere: $localize`:@@mempool.compact.put-together-here:Put together here`,
    couldNotBePutTogether: $localize`:@@mempool.compact.could-not-be-put-together:Could not be put together`,
  };
  compactBlocks: CompactBlockDetail[] | null = null;
  loading = false;
  loadError: string | null = null;
  off = false;
  /** Share of the block's transactions this node had before the block came. */
  known(cb: CompactBlockDetail): number {
    const total = cb.prefilled_tx_count + cb.short_id_count;
    return total ? Math.max(0, total - cb.missing_tx_count) / total * 100 : 0;
  }
  private request?: Subscription;
  constructor(private api: BlockPropagationApiService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.request?.unsubscribe();
    this.request = watchPropagation(this.api.networkChanged$ ?? of(''), () => this.api.getCompactBlocks$(), state => {
      this.compactBlocks = state.value; this.loading = state.loading; this.loadError = state.error; this.off = state.off;
    });
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); }
}
