import { Component, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { detectWebGL } from '@app/shared/graphs.utils';
import { StateService } from '@app/services/state.service';
import { ActivatedRoute, ParamMap } from '@angular/router';
import { switchMap, map, tap, filter } from 'rxjs/operators';
import { MempoolBlock } from '@interfaces/websocket.interface';
import { TransactionStripped } from '@interfaces/node-api.interface';
import { Observable, BehaviorSubject, Subscription, combineLatest } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { seoDescriptionNetwork } from '@app/shared/common.utils';
import { WebsocketService } from '@app/services/websocket.service';
import { ActiveFilter, FilterMode, GradientMode, toFlags } from '@app/shared/filters.utils';

@Component({
  selector: 'app-mempool-block',
  templateUrl: './mempool-block.component.html',
  styleUrls: ['./mempool-block.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MempoolBlockComponent implements OnInit, OnDestroy {
  network$: Observable<string>;
  mempoolBlockIndex: number;
  mempoolBlock$: Observable<MempoolBlock>;
  mempoolBlockTransactions$: Observable<TransactionStripped[]>;
  filteredTransactions$: Observable<{ total: number; rows: TransactionStripped[]; hasMore: boolean }>;
  ordinal$: BehaviorSubject<string> = new BehaviorSubject('');
  txSearch$ = new BehaviorSubject<string>('');
  txLimit$ = new BehaviorSubject<number>(50);
  previewTx: TransactionStripped | void;
  webGlEnabled: boolean;

  lensCycle: { index: number; name: string; mode: FilterMode; filters: string[]; gradient: GradientMode }[] = [
    { index: 0, name: $localize`:@@dfc3c34e182ea73c5d784ff7c8135f087992dac1:All`, mode: 'and', filters: [], gradient: 'age' },
    { index: 1, name: $localize`Consolidation`, mode: 'and', filters: ['consolidation'], gradient: 'fee' },
    { index: 2, name: $localize`Coinjoin`, mode: 'and', filters: ['coinjoin'], gradient: 'fee' },
    { index: 3, name: $localize`Data`, mode: 'or', filters: ['inscription', 'fake_pubkey', 'fake_scripthash', 'op_return'], gradient: 'fee' },
  ];
  lensFlags = 0n;
  lensMode: FilterMode = 'and';
  gradientMode: GradientMode = 'age';
  lensIndex = 0;
  private filterSubscription?: Subscription;

  constructor(
    private route: ActivatedRoute,
    public stateService: StateService,
    private seoService: SeoService,
    private websocketService: WebsocketService,
  ) {
    this.webGlEnabled = this.stateService.isBrowser && detectWebGL();
  }

  ngOnInit(): void {
    this.websocketService.want(['blocks', 'mempool-blocks']);

    this.filterSubscription = this.stateService.activeLens$.subscribe((active: ActiveFilter) => {
      const activeFilters = [...active.filters].sort().join(',');
      for (const lens of this.lensCycle) {
        if (lens.mode === active.mode && [...lens.filters].sort().join(',') === activeFilters) {
          this.lensIndex = lens.index;
          this.lensFlags = toFlags(lens.filters);
          this.lensMode = lens.mode;
          this.gradientMode = active.gradient;
          return;
        }
      }
      this.lensFlags = toFlags(active.filters);
      this.lensMode = active.mode;
      this.gradientMode = active.gradient;
    });

    this.mempoolBlock$ = this.route.paramMap
      .pipe(
        switchMap((params: ParamMap) => {
          const rawId = (params.get('id') || '0').trim();
          const parsedIndex = /^\d+$/.test(rawId) ? parseInt(rawId, 10) : 0;
          this.mempoolBlockIndex = Number.isFinite(parsedIndex) && parsedIndex >= 0 ? parsedIndex : 0;
          return this.stateService.mempoolBlocks$
            .pipe(
              map((blocks) => {
                if (!blocks.length) {
                  return [{ index: 0, blockSize: 0, blockVSize: 0, feeRange: [0, 0], medianFee: 0, nTx: 0, totalFees: 0 }];
                }
                return blocks;
              }),
              filter((mempoolBlocks) => mempoolBlocks.length > 0),
              map((mempoolBlocks) => {
                if (!Number.isFinite(this.mempoolBlockIndex) || this.mempoolBlockIndex < 0) {
                  this.mempoolBlockIndex = 0;
                } else if (this.mempoolBlockIndex >= mempoolBlocks.length) {
                  this.mempoolBlockIndex = mempoolBlocks.length - 1;
                }
                const ordinal = this.getOrdinal(mempoolBlocks[this.mempoolBlockIndex]);
                this.ordinal$.next(ordinal);
                this.seoService.setTitle(ordinal);
                this.seoService.setDescription($localize`:@@meta.description.mempool-block:See stats for ${this.stateService.network==='liquid'||this.stateService.network==='liquidtestnet'?'Liquid':'Bitcoin'}${seoDescriptionNetwork(this.stateService.network)} transactions in the mempool: fee range, aggregate size, and more. Mempool blocks are updated in real-time as the network receives new transactions.`);
                mempoolBlocks[this.mempoolBlockIndex].isStack = mempoolBlocks[this.mempoolBlockIndex].blockVSize > this.stateService.blockVSize;
                return mempoolBlocks[this.mempoolBlockIndex];
              })
            );
        }),
        tap(() => {
          this.stateService.markBlock$.next({ mempoolBlockIndex: this.mempoolBlockIndex });
          this.websocketService.startTrackMempoolBlock(this.mempoolBlockIndex);
        })
      );

    this.mempoolBlockTransactions$ = this.stateService.liveMempoolBlockTransactions$.pipe(
      map(({ transactions }) => Object.values(transactions))
    );

    this.filteredTransactions$ = combineLatest([
      this.mempoolBlockTransactions$,
      this.txSearch$,
      this.txLimit$,
      this.stateService.activeLens$,
    ]).pipe(
      map(([txs, query, limit, activeLens]) => {
        const needle = query.trim().toLowerCase();
        const flags = toFlags(activeLens?.filters || []);
        const mode = activeLens?.mode || 'and';
        const lensMatched = flags === 0n
          ? txs
          : txs.filter((tx) => {
              const txFlags = BigInt(tx.flags ?? 0);
              return mode === 'or' ? (txFlags & flags) !== 0n : (txFlags & flags) === flags;
            });
        const matched = needle
          ? lensMatched.filter((tx) => tx.txid.toLowerCase().includes(needle))
          : lensMatched;
        const sorted = [...matched].sort((a, b) => (b.rate ?? (b.fee / (b.vsize || 1))) - (a.rate ?? (a.fee / (a.vsize || 1))));
        return {
          total: sorted.length,
          rows: sorted.slice(0, limit),
          hasMore: sorted.length > limit,
        };
      })
    );

    this.network$ = this.stateService.networkChanged$;
  }

  ngOnDestroy(): void {
    this.filterSubscription?.unsubscribe();
    this.stateService.markBlock$.next({});
    this.websocketService.stopTrackMempoolBlock();
  }

  setFilter(index: number): void {
    const selected = this.lensCycle[index];
    if (selected) {
      this.stateService.activeLens$.next(selected);
    }
  }

  onSearchInput(value: string): void {
    this.txLimit$.next(50);
    this.txSearch$.next(value);
  }

  showMoreTransactions(): void {
    this.txLimit$.next(this.txLimit$.value + 50);
  }

  txFeeRate(tx: TransactionStripped): number {
    if (typeof tx.rate === 'number' && Number.isFinite(tx.rate)) {
      return tx.rate;
    }
    return tx.vsize > 0 ? tx.fee / tx.vsize : 0;
  }

  trackByTxid(_index: number, tx: TransactionStripped): string {
    return tx.txid;
  }

  getOrdinal(mempoolBlock: MempoolBlock): string {
    const blocksInBlock = Math.ceil(mempoolBlock.blockVSize / this.stateService.blockVSize);
    if (this.mempoolBlockIndex === 0) {
      return $localize`:@@bdf0e930eb22431140a2eaeacd809cc5f8ebd38c:Next Block`;
    } else if (this.mempoolBlockIndex === this.stateService.env.KEEP_BLOCKS_AMOUNT - 1 && blocksInBlock > 1) {
      return $localize`:@@mempool-block.stack.of.blocks:Stack of ${blocksInBlock}:INTERPOLATION: mempool blocks`;
    } else {
      return $localize`:@@mempool-block.block.no:Mempool block ${this.mempoolBlockIndex + 1}:INTERPOLATION:`;
    }
  }

  setTxPreview(event: TransactionStripped | void): void {
    this.previewTx = event;
  }
}
