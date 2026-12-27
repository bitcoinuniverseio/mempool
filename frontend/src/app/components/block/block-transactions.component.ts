import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { StateService } from '@app/services/state.service';
import { Transaction, Vout } from '@interfaces/electrs.interface';
import { BehaviorSubject, Observable, combineLatest, map, switchMap, tap } from 'rxjs';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { LoadState, toLoadState } from '@app/shared/load-state';

const TX_VIEW_KEY = 'universe.block-tx-view';
/** Deep pages of a block are slow to read: 20 to 30 seconds has been measured. */
const PAGE_TIMEOUT_MS = 45_000;

function readTxView(): 'summary' | 'full' {
  try {
    return globalThis.localStorage?.getItem(TX_VIEW_KEY) === 'full' ? 'full' : 'summary';
  } catch {
    return 'summary';
  }
}

function readPage(params: Params): number {
  const page = Number(params['page']);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

@Component({
  selector: 'app-block-transactions',
  templateUrl: './block-transactions.component.html',
  styleUrl: './block-transactions.component.scss',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockTransactionsComponent implements OnInit {
  @Input() txCount: number;
  @Input() timestamp: number;
  @Input() blockHash: string;
  @Input() previousBlockHash: string;
  @Input() block$: Observable<any>;
  @Input() paginationMaxSize: number;
  @Output() blockReward = new EventEmitter<number>();

  itemsPerPage = this.stateService.env.ITEMS_PER_PAGE;
  page = 1;

  state$: Observable<LoadState<Transaction[]>>;
  txsLoadingStatus$: Observable<number>;
  private readonly retry$ = new BehaviorSubject<void>(undefined);
  /** Summary rows by default; the full input and output list is one tap away. */
  view: 'summary' | 'full' = readTxView();

  constructor(
    private stateService: StateService,
    private route: ActivatedRoute,
    private router: Router,
    private electrsApiService: ElectrsApiService,
    private cd: ChangeDetectorRef,
  ) { }

  setView(view: 'summary' | 'full'): void {
    this.view = view;
    try {
      globalThis.localStorage?.setItem(TX_VIEW_KEY, view);
    } catch {
      // Private browsing can refuse storage; the choice still applies now.
    }
    this.cd.markForCheck();
  }

  ngOnInit(): void {
    // Set before the first render, or the pager above the list shows page 1
    // while the one below it shows the page that is really loading.
    this.page = readPage(this.route.snapshot.queryParams);
    this.state$ = combineLatest([this.block$, this.route.queryParams, this.retry$]).pipe(
      tap(([_, queryParams]) => {
        this.page = readPage(queryParams);
      }),
      switchMap(([block]) => toLoadState(
        this.electrsApiService.getBlockTransactions$(block.id, (this.page - 1) * this.itemsPerPage),
        { timeoutMs: PAGE_TIMEOUT_MS, retries: 0 },
      )),
      tap((state) => {
        // The block API doesn't contain the block rewards on Liquid
        if (this.stateService.isLiquid() && state.status === 'data' && state.value[0].vin[0].is_coinbase) {
          const blockReward = state.value[0].vout.reduce((acc: number, curr: Vout) => acc + curr.value, 0) / 100000000;
          this.blockReward.emit(blockReward);
        }
      })
    );

    this.txsLoadingStatus$ = this.route.paramMap
      .pipe(
        switchMap(() => this.stateService.loadingIndicators$),
        map((indicators) => indicators['blocktxs-' + this.blockHash] !== undefined ? indicators['blocktxs-' + this.blockHash] : 0)
      );
  }

  retry(): void {
    this.retry$.next();
  }

  pageChange(page: number, target: HTMLElement): void {
    target.scrollIntoView(); // works for chrome
    this.router.navigate([], { queryParams: { page: page }, queryParamsHandling: 'merge' });
  }
}
