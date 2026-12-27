import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, filter as only, take } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { CompactFiltersApiService } from './compact-filters.service';
import { LIGHT_STYLES, LightHeadComponent, blockOf, filterNetwork, sizeOf } from './light-client-look';
import { verifyLocalFilter } from './local-filter-scan';

@Component({
  selector: 'app-light-client-filters',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe, LightHeadComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-light-head heading="What your phone downloads" i18n-heading="@@mempool.light-file.what-your-phone-downloads"></app-light-head>
      <form class="panel ask" (ngSubmit)="fetchFilter()">
        <div class="field"><label for="light-client-filters-block" i18n="@@mempool.supply.block">Block</label><input type="text" class="form-control" id="light-client-filters-block" name="block" placeholder="Number or hash" i18n-placeholder="@@mempool.light-file.number-or-hash" autocomplete="off" spellcheck="false" [(ngModel)]="blockHash" (ngModelChange)="typed()"></div>
        <button type="submit" class="btn btn-primary wide" [disabled]="fetching || !blockHash.trim()">{{ fetching ? 'Looking…' : txt.look }}</button>
        <p *ngIf="error" role="alert"><b>{{ error }}</b></p>
      </form>
      <section *ngIf="filter as f" class="panel" aria-live="polite">
        <svg class="picture" viewBox="0 0 360 150" aria-hidden="true"><rect x="24" y="15" width="120" height="120" rx="12" /><path d="M24 55h120M24 95h120M64 15v120M104 15v120" /><path class="wire" d="M164 75h92M246 65l10 10-10 10" /><rect x="272" y="12" width="70" height="126" rx="13" /><path d="M298 126h18" /><rect class="mine" x="299" y="60" width="16" height="16" rx="3" /></svg>
        <p class="big">{{ size(f.filter_size_bytes) }}</p>
        <p><ng-container i18n="@@mempool.light-file.for-block-n-not-the-whole-block">for block {{ f.block_height | number }}, not the whole block.</ng-container><br><ng-container i18n="@@mempool.light-file.whole-blocks-are-often-over-1-mb">Whole blocks are often over 1 MB.</ng-container></p>
        <p class="good" i18n="@@mempool.light-file.checked-on-this-device">✓ Checked on this device</p>
        <div class="go"><a class="btn btn-primary" [routerLink]="'/network/light-client/scan' | relativeUrl" i18n="@@mempool.silent.find">Find my payments</a><a class="btn btn-outline-primary" [routerLink]="['/block/' | relativeUrl, f.block_hash]" i18n="@@mempool.incident.open-block">Open the block</a></div>
        <details><summary i18n="@@mempool.common.details">Details</summary><dl class="more"><dt i18n="@@mempool.supply.hash">Block hash</dt><dd>{{ f.block_hash }}</dd><dt i18n="@@mempool.light-file.entries">Entries</dt><dd>{{ f.element_count | number }}</dd><dt i18n="@@mempool.light-file.filter-hash">Filter hash</dt><dd>{{ f.filter_hash }}</dd><dt i18n="@@mempool.light-file.filter-header">Filter header</dt><dd>{{ f.filter_header }}</dd></dl></details>
      </section>
    </div>
  `,
  styles: [LIGHT_STYLES, `.picture { max-width: 420px; }`],
})
export class LightClientFiltersComponent implements OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    look: $localize`:@@mempool.light-look.look:Look`,
  };
  readonly size = sizeOf;
  blockHash = '';
  network = 'main';
  fetching = false;
  filter: any = null;
  error: string | null = null;
  private request?: Subscription;
  private tip?: Subscription;

  constructor(private cfApi: CompactFiltersApiService, private cdr: ChangeDetectorRef, @Optional() private state?: StateService, @Optional() private ws?: WebsocketService) {
    this.network = filterNetwork(this.state?.network);
    if (!this.state) { this.blockHash = '0'; this.fetchFilter(); return; }
    // The page opens with a fresh block. The very newest may still be on its way into the filters.
    this.ws?.want(['blocks']);
    this.tip = this.state.chainTip$.pipe(only((height) => height > 0), take(1)).subscribe((height) => {
      if (!this.blockHash) { this.blockHash = String(Math.max(0, height - 1)); this.fetchFilter(); this.cdr.markForCheck(); }
    });
  }

  /** Someone who types has chosen, so a new block no longer fills the field. */
  typed(): void { this.tip?.unsubscribe(); this.edited(); }
  edited(): void { this.request?.unsubscribe(); this.fetching = false; this.filter = null; this.error = null; }
  ngOnDestroy(): void { this.tip?.unsubscribe(); this.edited(); }

  fetchFilter(): void {
    this.edited();
    const block = blockOf(this.blockHash);
    if (!block) { this.error = 'Type a block number or a block hash.'; return; }
    this.fetching = true;
    this.request = this.cfApi.getBlockFilter$(block, this.network).subscribe({
      next: (res) => {
        try {
          if (res.network !== this.network || (block.length === 64 ? res.block_hash !== block : res.block_height !== Number(block))) { throw Error('Not the filter that was asked for.'); }
          verifyLocalFilter(res);
          this.filter = res;
        } catch { this.error = 'This filter is not right, so we do not show it.'; }
        this.fetching = false;
        this.cdr.markForCheck();
      },
      error: (err) => {
        const stage = err?.error?.stage;
        this.fetching = false;
        this.error = stage === 'invalid-filter-height' ? 'That block does not exist yet.' : stage === 'invalid-filter-checkpoint' ? 'We only have filters for Bitcoin itself so far.' : loadFailureMessage(classifyLoadFailure(err));
        this.cdr.markForCheck();
      },
    });
  }
}
