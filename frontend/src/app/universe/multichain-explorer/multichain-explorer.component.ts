import { ChainHealthService } from '../chain-health.service';
import { ChainHealthDetailsComponent } from './chain-health-details.component';
import { BlockAssetsComponent } from '@app/universe/block-assets/block-assets.component';
import { UniverseSharedModule } from '@app/universe/universe-shared.module';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import {
  ActivatedRoute,
  ParamMap,
  Router,
  RouterModule,
} from '@angular/router';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { isChainNetworkUnavailable } from '@app/universe/chain-network';
import { UniverseWebsocketService } from '@app/universe/universe-websocket.service';
import {
  UniverseEntryKind,
  UniverseLocalService,
} from '@app/universe/universe-local.service';
import {
  ChainCapabilityEnvelope,
  ChainExplorerPayload,
  ExplorerChain,
} from '@app/universe/universe.types';
import {
  AddressReading,
  BlockReading,
  ChainProfile,
  ChainShape,
  CollectionReading,
  CoverageReading,
  EmptyListReading,
  Fact,
  OutpointReading,
  ProtocolReading,
  ReadCapability,
  SourceDetail,
  StatusReading,
  TransactionListReading,
  TransactionReading,
  chainProfile,
  classifyPayload,
  readAddress,
  readBlock,
  readCapabilities,
  readCollection,
  readEmptyList,
  readHistoryCoverage,
  readIdentifierList,
  readNotReadyReasons,
  readOutpoint,
  readProtocolCoverage,
  readAddressHoldings,
  readRecordFacts,
  readSourceDetails,
  readStatusRail,
  readTransaction,
  readTransactionList,
  shortenIdentifier,
  AddressHoldingsReading,
  OutpointAssetsReading,
} from '@app/universe/multichain-explorer/multichain-view';
import { ChainReasonReading } from '@app/universe/multichain-explorer/chain-reasons';
import {
  RulesetAssetListReading,
  RulesetAssetReading,
  readRulesetAsset,
  readRulesetAssetList,
} from '@app/universe/multichain-explorer/ruleset-assets';
import {
  DuneAssetListReading,
  DuneAssetReading,
  readDuneAssetDetail,
  readDuneAssetList,
} from '@app/universe/multichain-explorer/dune-assets';
import {
  CandidateBucketsReading,
  CandidateCubeReading,
  cubeGradient,
  readCandidateBuckets,
} from '@app/universe/multichain-explorer/candidate-buckets';
import { ThemeService } from '@app/services/theme.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

import {
  ProtocolIndexReading,
  readProtocolIndex,
} from '@app/universe/multichain-explorer/protocol-index';
import {
  Observable,
  Subject,
  catchError,
  combineLatest,
  defer,
  distinctUntilChanged,
  map,
  of,
  scan,
  switchMap,
  take,
  takeUntil,
  throttleTime,
  timeout,
  timer,
  merge,
} from 'rxjs';
import {
  coalescedRefresh,
  withImmediateFallback,
} from '@app/universe/chain-dashboard/coalesced-refresh';

type MultichainPage =
  | 'mempool'
  | 'block'
  | 'transaction'
  | 'address'
  | 'outpoint'
  | 'protocols'
  | 'protocol-list'
  | 'protocol-detail'
  | 'protocol-holders'
  | 'protocol-events';

interface ExplorerViewModel {
  readonly capability: ChainCapabilityEnvelope | null;
  readonly capabilityError: string | null;
  readonly payload: ChainExplorerPayload | null;
  readonly payloadError: string | null;
  readonly rail: readonly StatusReading[];
  /** Why the chain withholds readiness. Null when it does not. */
  readonly notReady: readonly ChainReasonReading[] | null;
  readonly reads: readonly ReadCapability[];
  readonly coverage: readonly CoverageReading[];
  readonly protocols: readonly ProtocolReading[];
  readonly sourceDetails: readonly SourceDetail[];
  readonly shape: ChainShape;
  readonly transaction: TransactionReading | null;
  readonly block: BlockReading | null;
  readonly address: AddressReading | null;
  /** The address's protocol asset holdings, served beside the base view. */
  readonly holdings: AddressHoldingsReading | null;
  readonly outpoint: OutpointReading | null;
  readonly collection: CollectionReading | null;
  readonly transactionList: TransactionListReading | null;
  /** One asset whose ledger is reported under more than one ruleset. */
  readonly rulesetAsset: RulesetAssetReading | null;
  /** A page of such assets, each row carrying its own ledger. */
  readonly rulesetList: RulesetAssetListReading | null;
  /** One dune, whose quantities shift by its own divisibility. */
  readonly duneAsset: DuneAssetReading | null;
  /** A page of dunes, each row carrying its own divisibility. */
  readonly duneList: DuneAssetListReading | null;
  /** The pending set grouped under this chain's own fee rules. */
  readonly buckets: CandidateBucketsReading | null;
  /** The registry manifest and the authorities behind it, designed. */
  readonly protocolIndex: ProtocolIndexReading | null;
  readonly emptyList: EmptyListReading | null;
  readonly facts: readonly Fact[];
  /** True when the page is showing a response it has no purpose-built reading for. */
  readonly generic: boolean;
}

interface RequestContext {
  readonly page: MultichainPage;
  readonly params: ParamMap;
  readonly ruleset?: string;
  /** 1-based list page, from the `page` query parameter. */
  readonly listPage: number;
}

/** Rows a paged list requests at a time. Also the offset step. */
const LIST_PAGE_SIZE = 100;

function listPageFrom(pageParam: string | null, offsetParam: string | null = null): number {
  if (pageParam && /^[1-9][0-9]{0,5}$/.test(pageParam)) {
    return Number(pageParam);
  }
  if (offsetParam && /^(0|[1-9][0-9]{0,6})$/.test(offsetParam)) {
    return Math.floor(Number(offsetParam) / LIST_PAGE_SIZE) + 1;
  }
  return 1;
}

const PAGE_KINDS: Partial<Record<MultichainPage, UniverseEntryKind>> = {
  block: 'block',
  transaction: 'transaction',
  address: 'address',
  outpoint: 'outpoint',
  'protocol-detail': 'protocol',
};

/**
 * Fields a purpose-built reading already presents. They are skipped when the
 * page lists the remaining scalars, so a value never appears twice: once in
 * its designed place and again in the leftover record.
 */
const PRESENTED_FIELDS: Partial<Record<ChainShape, readonly string[]>> = {
  transaction: [
    'schemaVersion', 'chain', 'network', 'txid', 'status', 'block', 'fee',
    'transparent', 'shielded', 'protocolActions', 'replacement', 'expiry',
    'confirmationsAtomic', 'sizeBytesAtomic', 'virtualSizeBytesAtomic',
    'firstSeenAt', 'completeness',
    // The per-outpoint asset readings own this summary block.
    'assetFlow',
  ],
  block: [
    'chain', 'network', 'block', 'pagination',
    // The Zcash spellings, read by the block reading rather than dumped.
    'schemaVersion', 'hash', 'height', 'prev_hash', 'time', 'tx_count',
    'transactions',
    // What the source says about its own coverage of the chain. The status
    // rail already states every one of these from the capability document,
    // and a second copy as a nested field table is not a second fact.
    'checkpoint', 'coverage',
  ],
  address: [
    'chain', 'network', 'address', 'balanceAtomic', 'totalReceivedAtomic',
    'totalSentAtomic', 'unconfirmedBalanceAtomic', 'transactionCountAtomic',
    'unconfirmedTransactionsAtomic',
    // The Zcash spellings, read by the address reading. `address_type` and
    // `publicly_observable` are not repeated here because they are facts about
    // this address that nothing else on the page states.
    'schemaVersion', 'balance', 'utxos', 'transactions', 'checkpoint', 'coverage',
  ],
  outpoint: ['chain', 'network', 'outpoint', 'output', 'transaction'],
  collection: ['chain', 'network'],
  record: ['chain', 'network'],
};

@Component({
  selector: 'app-multichain-explorer',
  standalone: true,
  imports: [
    RelativeUrlPipe,
    CommonModule,
    RouterModule,
    ChainHealthDetailsComponent,
    UniverseSharedModule,
    BlockAssetsComponent,
  ],
  templateUrl: './multichain-explorer.component.html',
  styleUrls: ['./multichain-explorer.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MultichainExplorerComponent implements OnInit, OnDestroy {
  private readonly destroyed$ = new Subject<void>();

  readonly chain: Exclude<ExplorerChain, 'bitcoin'>;
  readonly profile: ChainProfile;
  readonly chainName: string;
  readonly ticker: string;
  readonly protocolIds: readonly string[];
  page: MultichainPage = 'mempool';
  reference = '';
  saved = false;
  switchedFrom: string | null = null;
  vm$: Observable<ExplorerViewModel>;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly api: UniverseApiService,
    private readonly health: ChainHealthService,
    private readonly live: UniverseWebsocketService,
    private readonly local: UniverseLocalService,
    private readonly seo: SeoService,
    private readonly theme: ThemeService,
    private readonly changes: ChangeDetectorRef
  ) {
    this.chain = this.chainFromUrl(router.url);
    this.profile = chainProfile(this.chain);
    this.chainName = this.profile.name;
    this.ticker = this.profile.ticker;
    this.protocolIds = this.profile.protocols.map((tab) => tab.id);
  }

  ngOnInit(): void {
    const context$ = combineLatest([
      this.route.data,
      this.route.paramMap,
      this.route.queryParamMap,
    ]).pipe(
      map(([data, params, queryParams]): RequestContext => ({
        page: data.page as MultichainPage,
        params,
        ruleset: queryParams.get('ruleset') ?? undefined,
        listPage: listPageFrom(queryParams.get('page'), queryParams.get('offset')),
      })),
      distinctUntilChanged((prev, next) =>
        prev.page === next.page
        && prev.ruleset === next.ruleset
        && prev.listPage === next.listPage
        && prev.params.keys.length === next.params.keys.length
        && prev.params.keys.every((k) => prev.params.get(k) === next.params.get(k))
      )
    );

    this.vm$ = context$.pipe(
      switchMap((context) => {
        this.page = context.page;
        this.reference = this.referenceFrom(context);
        this.switchedFrom =
          this.route.snapshot.queryParamMap.get('switchedFrom');
        this.saved = this.isSaved(context);
        this.seo.setTitle(this.pageTitle(context));
        this.seo.setDescription(this.pageDescription(context));
        this.recordVisit(context);
        const isStaticProtocolView = context.page.startsWith('protocol');
        const triggers$ = isStaticProtocolView
          ? timer(0, 30_000)
          : merge(timer(0, 15_000), this.live.stream$(this.chain)).pipe(
              throttleTime(3000, undefined, { leading: true, trailing: true })
            );
        const pageTimeoutMs = 20_000;
        const auxiliaryTimeoutMs = 15_000;

        const health$ = withImmediateFallback(
          this.health.state$.pipe(
            map(status => ({
              capability: status.capabilities.find(row => row.chain === this.chain) ?? null,
              error: status.error,
            }))
          ),
          { capability: null as ChainCapabilityEnvelope | null, error: null as string | null },
        );

        const pageState$ = withImmediateFallback(
          coalescedRefresh(triggers$, () =>
            this.pageRequest$(context).pipe(
              take(1),
              timeout({ first: pageTimeoutMs }),
              map((payload) => ({ payload, error: null as string | null })),
              catchError((error) =>
                of({ payload: null as ChainExplorerPayload | null, error: this.errorMessage(error) })
              )
            )
          ).pipe(
            // Preserve the last verified payload on a transient refresh error
            // so slow/flaky refreshes never blank out a loaded sub-route.
            scan(
              (prev, next) =>
                next.error && prev.payload ? { payload: prev.payload, error: next.error } : next,
              { payload: null as ChainExplorerPayload | null, error: null as string | null },
            ),
          ),
          { payload: null as ChainExplorerPayload | null, error: null as string | null },
        );

        // The bucket view beside the pending list. Independent coalesced read
        // with immediate fallback so a slow buckets endpoint never blocks the
        // mempool page from rendering.
        const bucketsState$ = context.page === 'mempool'
          ? withImmediateFallback(
              coalescedRefresh(triggers$, () =>
                this.api.getChainCandidateBuckets$(this.chain).pipe(
                  take(1),
                  timeout({ first: auxiliaryTimeoutMs }),
                  catchError(() => of(null as ChainExplorerPayload | null)),
                )
              ).pipe(
                scan((prev, next) => next ?? prev, null as ChainExplorerPayload | null),
              ),
              null as ChainExplorerPayload | null,
            )
          : of(null as ChainExplorerPayload | null);

        // The asset holdings beside the address view. Same rule: independent
        // non-blocking read so slow holdings never hide the address page.
        const holdingsState$ = context.page === 'address' && this.reference
          ? withImmediateFallback(
              coalescedRefresh(triggers$, () =>
                this.api
                  .getChainAddressHoldings$(
                    this.chain,
                    this.reference,
                    LIST_PAGE_SIZE,
                    (context.listPage - 1) * LIST_PAGE_SIZE
                  )
                  .pipe(
                    take(1),
                    timeout({ first: auxiliaryTimeoutMs }),
                    catchError(() => of(null as ChainExplorerPayload | null)),
                  )
              ).pipe(
                scan((prev, next) => next ?? prev, null as ChainExplorerPayload | null),
              ),
              null as ChainExplorerPayload | null,
            )
          : of(null as ChainExplorerPayload | null);

        return combineLatest([health$, pageState$, bucketsState$, holdingsState$]).pipe(
          map(([status, result, bucketsPayload, holdingsPayload]): ExplorerViewModel =>
            this.viewModel(
              status.capability,
              status.error,
              result.payload,
              result.error,
              bucketsPayload,
              holdingsPayload
            )
          )
        );
      }),
      takeUntil(this.destroyed$)
    );
  }

  ngOnDestroy(): void {
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  private viewModel(
    capability: ChainCapabilityEnvelope | null,
    capabilityError: string | null,
    payload: ChainExplorerPayload | null,
    payloadError: string | null,
    bucketsPayload: ChainExplorerPayload | null = null,
    holdingsPayload: ChainExplorerPayload | null = null
  ): ExplorerViewModel {
    const shape = classifyPayload(payload);
    const transaction = payload && shape === 'transaction' ? readTransaction(payload, this.profile) : null;
    const block = payload && shape === 'block' ? readBlock(payload) : null;
    const address = payload && shape === 'address' ? readAddress(payload, this.profile) : null;
    const outpoint = payload && shape === 'outpoint' ? readOutpoint(payload, this.profile) : null;
    // A list of whole transaction envelopes gets read as transactions. Only
    // what is left over falls through to the generic table.
    const transactionList =
      payload && shape === 'collection'
        ? readTransactionList(payload, this.profile)
        : null;
    // Both readings are shape-driven: a payload without a rulesets ledger, or
    // without items carrying one, is null here and keeps the reading it had.
    const rulesetAsset = payload
      ? readRulesetAsset(payload, typeof payload.lens === 'string' ? payload.lens : null)
      : null;
    const rulesetList = payload && !transactionList ? readRulesetAssetList(payload) : null;
    const duneAsset = payload ? readDuneAssetDetail(payload) : null;
    const duneList = payload && !transactionList ? readDuneAssetList(payload) : null;
    const protocolIndex =
      payload && !transactionList
        ? readProtocolIndex(payload, this.profile, Date.now())
        : null;
    const collection =
      payload && !transactionList && !rulesetList && !duneList && !protocolIndex &&
      (shape === 'collection' || shape === 'record')
        ? readCollection(payload, this.profile)
        : null;
    const skip = [
      ...(PRESENTED_FIELDS[shape] ?? []),
      ...(collection ? [collection.sourceKey] : []),
      // The transaction list owns the array it read, whichever field it was in.
      ...(transactionList ? ['transactions', 'items'] : []),
      // The ruleset reading owns the ledger, the divergence prose, the lens,
      // and the decimals it states prominently. `tick` repeats the heading.
      ...(rulesetAsset ? ['rulesets', 'divergence', 'lens', 'decimals', 'tick'] : []),
      // The list owns its rows, and its lede states the lens, the ruleset
      // names and the authority's total.
      ...(rulesetList ? ['items', 'rulesets', 'lens', 'total'] : []),
      // The dune readings own their records; the checkpoint fields beside
      // them stay, because nothing else on the page states them.
      ...(duneAsset ? ['dune'] : []),
      ...(duneList ? ['dunes', 'totalCountAtomic'] : []),
      // The protocol index owns the manifest rows and every authority record.
      ...(protocolIndex
        ? ['items', ...protocolIndex.authorities.map((authority) => authority.key)]
        : []),
    ];
    return {
      capability,
      capabilityError,
      payload,
      payloadError,
      rail: readStatusRail(capability, this.profile, Date.now()),
      notReady: readNotReadyReasons(capability),
      reads: readCapabilities(capability),
      coverage: readHistoryCoverage(capability),
      protocols: readProtocolCoverage(capability, this.profile),
      sourceDetails: readSourceDetails(capability),
      shape,
      transaction,
      block,
      address,
      holdings: holdingsPayload
        ? readAddressHoldings(holdingsPayload, this.profile)
        : null,
      outpoint,
      collection,
      transactionList,
      rulesetAsset,
      rulesetList,
      duneAsset,
      duneList,
      protocolIndex,
      buckets: bucketsPayload
        ? readCandidateBuckets(
            bucketsPayload,
            this.profile.precision,
            this.ticker
          )
        : null,
      emptyList:
        transactionList || collection || rulesetList || duneList || protocolIndex
          ? null
          : readEmptyList(payload),
      facts: readRecordFacts(payload, this.profile, skip),
      generic:
        (shape === 'collection' || shape === 'record') &&
        !rulesetAsset && !rulesetList && !duneAsset && !duneList && !protocolIndex,
    };
  }

  toggleSaved(): void {
    const kind = PAGE_KINDS[this.page];
    if (!kind || !this.reference) {
      return;
    }
    const network = this.api.chainNetworkLabel(this.chain);
    if (!network) {
      return;
    }
    this.saved = this.local.toggleBookmark({
      chain: this.chain,
      network,
      kind,
      value: this.reference,
      path: this.router.url.split('?')[0],
      label: `${this.chainName} ${this.pageLabel()} ${this.reference}`,
    });
  }

  /** True when this page addresses a single object a visitor can save. */
  savable(): boolean {
    return !!PAGE_KINDS[this.page] && !!this.reference;
  }

  pageLabel(): string {
    switch (this.page) {
      case 'mempool':
        return $localize`:@@universe.chain.page-mempool:pending transactions`;
      case 'block':
        return $localize`:@@universe.chain.page-block:block`;
      case 'transaction':
        return $localize`:@@universe.chain.page-transaction:transaction`;
      case 'address':
        return $localize`:@@universe.chain.page-address:address`;
      case 'outpoint':
        return $localize`:@@universe.chain.page-outpoint:outpoint`;
      case 'protocols':
        return $localize`:@@universe.chain.page-protocols:protocols`;
      /**
       * IMPLEMENTATION-HANDOFF [WP-FE-011] | OV-F006 / D-FE-011 | C-FE-ZRC20-CATALOG-PAGE.
       * This offered catalogue always reads page one, despite listPage already
       * being route state. ZRC20 fixtures report total=159 with a finite limit.
       * 1. For the supported ZRC20 offset contract, use the route page to compute
       *    the bounded offset and retain ruleset on pageLink/back/forward/reload.
       * 2. Add typed paging to the ruleset-list view model and render the existing
       *    pager after that list in multichain-explorer.component.html. Show the
       *    checked interval and total; reset page to one on ruleset change.
       * 3. Test actual navigation for >1 page, different rows, failed continuation,
       *    retry, empty final page, invalid page and route/network cancellation.
       *    Keep all offered protocol catalogues in the coverage inventory, then
       *    implement each according to its own cursor/offset contract.
       * Related source/prerequisites/commands/acceptance/rollback: WP-FE-011 at
       * UniverseApiService.getChainProtocolList$ and backend WP-OV-006. No
       * executable placeholder or behavior change belongs to this preparation.
       */
      case 'protocol-list':
        return $localize`:@@universe.chain.page-protocol-list:protocol assets`;
      case 'protocol-detail':
        return $localize`:@@universe.chain.page-protocol-detail:protocol asset`;
      case 'protocol-holders':
        return $localize`:@@universe.chain.page-protocol-holders:holders`;
      case 'protocol-events':
        return $localize`:@@universe.chain.page-protocol-events:events`;
      default:
        return '';
    }
  }

  /** One sentence saying what the reader is looking at, under the heading. */
  pageLede(): string {
    switch (this.page) {
      case 'mempool':
        return $localize`:@@universe.chain.lede-mempool:Transactions seen by our own ${this.chainName}:CHAIN: node and not yet in a block.`;
      case 'protocols':
        return $localize`:@@universe.chain.lede-protocols:The asset protocols this explorer indexes on ${this.chainName}:CHAIN:, and the state of each indexer.`;
      default:
        return '';
    }
  }

  /** Query parameters for a link to another page of the current list. */
  pageLink(page: number): Record<string, string> {
    const ruleset = this.route.snapshot.queryParamMap.get('ruleset');
    return { page: String(page), ...(ruleset ? { ruleset } : {}) };
  }

  isProtocolPage(): boolean {
    return this.page.startsWith('protocol');
  }

  activeProtocolId(): string {
    return this.route.snapshot.paramMap.get('protocol') ?? '';
  }

  /**
   * The asset reading for one base-view unspent output, joined from the
   * holdings view by outpoint. Null when the holdings page does not cover
   * this output, which renders as no claim rather than as empty.
   */
  holdingsAssetsFor(
    holdings: AddressHoldingsReading | null,
    txid: string,
    vout: string
  ): OutpointAssetsReading | null {
    if (!holdings) {
      return null;
    }
    return (
      holdings.utxos.find((utxo) => utxo.txid === txid && utxo.vout === vout)
        ?.assets ?? null
    );
  }

  short(value: string, lead = 8): string {
    return shortenIdentifier(value, lead);
  }

  identifierList(values: unknown): readonly string[] {
    return readIdentifierList(values);
  }

  trackByIndex(index: number): number {
    return index;
  }

  /**
   * "inscriptions (3), zrune events (1)".
   *
   * The count sits beside the name rather than in front of it. The names come
   * from the response's own field names, which are already plural, so "1
   * inscriptions" is what putting the number first produces, for every list
   * with one entry in it.
   */
  unlistedSummary(entries: readonly { label: string; count: number }[]): string {
    return entries
      .map((entry) => `${entry.label.toLowerCase()} (${entry.count})`)
      .join(', ');
  }

  /**
   * True when the authority's own divergence summary and the divergence the
   * figures actually show do not name the same fields. The two are kept apart
   * on purpose, and a drift between them is a finding the page states rather
   * than a difference it smooths over.
   */
  rulesetClaimDiffers(asset: RulesetAssetReading): boolean {
    const observed = [...asset.divergingFields].sort().join(',');
    const stated = [...asset.statedDivergingFields].sort().join(',');
    return observed !== stated;
  }

  /** True when the authority reports more tokens than this page shows. */
  rulesetListTruncated(list: RulesetAssetListReading): boolean {
    if (!list.totalExact || !/^(0|[1-9][0-9]*)$/.test(list.totalExact)) {
      return false;
    }
    return list.shownCount < Number(list.totalExact);
  }

  /** 1-based inclusive range shown on the current ruleset list page (e.g. "101-173"). */
  rulesetListRange(list: RulesetAssetListReading): string {
    const page = list.paging?.page ?? 1;
    const start = (page - 1) * LIST_PAGE_SIZE + 1;
    const end = start + Math.max(0, list.shownCount - 1);
    return list.shownCount > 0 ? `${start}-${end}` : '0';
  }

  /** Compact human-readable fee rate for bucket cubes, preserving exact values in tooltips. */
  formatCompactFee(raw: string | null | undefined): string {
    if (!raw) {
      return '';
    }
    const trimmed = raw.trim();
    if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return trimmed;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return trimmed;
    }
    if (num >= 1000) {
      return Math.round(num).toLocaleString('en-US');
    }
    if (num >= 1) {
      return num.toFixed(2).replace(/\.?0+$/, '');
    }
    return num.toPrecision(3).replace(/\.?0+$/, '');
  }

  /** The cube's background, from its own quantiles and the theme ramp. */
  cubeBackground(cube: CandidateCubeReading): string {
    return cubeGradient(cube, this.theme.mempoolFeeColors);
  }

  /** True when the authority reports more dunes than this page shows. */
  duneListTruncated(list: DuneAssetListReading): boolean {
    if (!list.totalExact || !/^(0|[1-9][0-9]*)$/.test(list.totalExact)) {
      return false;
    }
    return list.shownCount < Number(list.totalExact);
  }

  /** "zord and zecscriptions", or the one name when there is one. */
  rulesetNames(names: readonly string[]): string {
    if (names.length < 2) {
      return names.join('');
    }
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }

  /**
   * The identifier a technical detail was last copied from.
   *
   * Kept so the confirmation names what was copied rather than appearing next
   * to every row at once, and cleared on the next copy rather than on a timer,
   * because a message that vanishes on its own is one a screen reader can miss.
   */
  copiedDetailId: string | null = null;

  /**
   * What the copy control is called, naming the value it copies.
   *
   * A row of buttons all reading "Copy" is unusable without the table around
   * them, which a screen reader is under no obligation to convey, and the
   * confirmation has to reach the same place the action did.
   */
  copyActionLabel(detail: { id: string; label: string }): string {
    return this.copiedDetailId === detail.id
      ? $localize`:@@universe.chain.source-copied-label:Copied ${detail.label}:LABEL:`
      : $localize`:@@universe.chain.source-copy-label:Copy ${detail.label}:LABEL:`;
  }

  async copyDetail(detail: { id: string; exact: string | null }): Promise<void> {
    if (!detail.exact) {
      return;
    }
    try {
      await navigator.clipboard.writeText(detail.exact);
      this.copiedDetailId = detail.id;
      this.changes.markForCheck();
    } catch {
      // A browser that refuses the clipboard has still shown the exact value,
      // which is selectable. Saying "copied" when nothing was would be worse
      // than saying nothing.
      this.copiedDetailId = null;
      this.changes.markForCheck();
    }
  }

  trackById(_index: number, item: { id: string }): string {
    return item.id;
  }

  trackByKey(_index: number, item: { key: string }): string {
    return item.key;
  }

  trackByProtocol(_index: number, item: { protocolId: string }): string {
    return item.protocolId;
  }

  trackByText(_index: number, value: string): string {
    return value;
  }

  trackByTxid(_index: number, item: { txid: string }): string {
    return item.txid;
  }

  private chainFromUrl(url: string): Exclude<ExplorerChain, 'bitcoin'> {
    return url.split(/[?#]/, 1)[0].split('/').filter(Boolean)[0] === 'dogecoin'
      ? 'dogecoin'
      : 'zcash';
  }

  private normalizeProtocolParam(raw: string): string {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === 'zrc-20') {
      return 'zrc20';
    }
    if (trimmed === 'drc-20') {
      return 'drc20';
    }
    return raw;
  }

  private pageRequest$(
    context: RequestContext
  ): Observable<ChainExplorerPayload | null> {
    const txid = context.params.get('txid') ?? '';
    const reference = context.params.get('reference') ?? '';
    const protocol = this.normalizeProtocolParam(context.params.get('protocol') ?? '');
    switch (context.page) {
      case 'mempool':
        return this.api.getChainMempool$(this.chain);
      case 'transaction':
        return this.api.getChainTransaction$(this.chain, txid);
      case 'block':
        return this.api.getChainBlock$(
          this.chain,
          reference,
          LIST_PAGE_SIZE,
          (context.listPage - 1) * LIST_PAGE_SIZE
        );
      case 'address':
        return this.api.getChainAddress$(
          this.chain,
          reference,
          LIST_PAGE_SIZE,
          (context.listPage - 1) * LIST_PAGE_SIZE
        );
      case 'outpoint':
        return this.api.getChainOutpoint$(
          this.chain,
          txid,
          context.params.get('vout') ?? ''
        );
      case 'protocols':
        return this.api.getChainProtocols$(this.chain);
      case 'protocol-list':
        return this.api.getChainProtocolList$(
          this.chain,
          protocol,
          100,
          this.chain === 'zcash' && protocol === 'zrc20' ? (context.listPage - 1) * 100 : 0,
          context.ruleset
        );
      case 'protocol-detail':
        return this.api.getChainProtocolDetail$(
          this.chain,
          protocol,
          reference,
          context.ruleset
        );
      case 'protocol-holders':
        return this.chain === 'dogecoin'
          ? this.api.getChainProtocolSection$(
              this.chain,
              protocol,
              reference,
              'holders'
            )
          : defer(() => of({
              chain: this.chain,
              network: this.api.chainNetwork(this.chain),
              state: 'unavailable',
              reason: 'section-not-supported',
            }));
      case 'protocol-events':
        return this.chain === 'dogecoin'
          ? this.api.getChainProtocolSection$(
              this.chain,
              protocol,
              reference,
              'events'
            )
          : defer(() => of({
              chain: this.chain,
              network: this.api.chainNetwork(this.chain),
              state: 'unavailable',
              reason: 'section-not-supported',
            }));
    }
  }

  private referenceFrom(context: RequestContext): string {
    if (context.page === 'outpoint') {
      return `${context.params.get('txid') ?? ''}:${context.params.get('vout') ?? ''}`;
    }
    return context.params.get('txid') ?? context.params.get('reference') ?? '';
  }

  private recordVisit(context: RequestContext): void {
    const kind = PAGE_KINDS[context.page];
    const network = this.api.chainNetworkLabel(this.chain);
    if (!kind || !this.reference || !network) {
      return;
    }
    this.local.recordVisit({
      chain: this.chain,
      network,
      kind,
      value: this.reference,
      path: this.router.url.split('?')[0],
      label: `${this.chainName} ${this.pageLabel()} ${this.reference}`,
    });
  }

  private isSaved(context: RequestContext): boolean {
    const kind = PAGE_KINDS[context.page];
    const network = this.api.chainNetworkLabel(this.chain);
    return (
      !!kind &&
      !!this.reference &&
      !!network &&
      this.local.isBookmarked(kind, this.reference, this.chain, network)
    );
  }

  /**
   * What a shared link to this page says it is.
   *
   * Without this every chain page fell back to the site description, so a
   * Dogecoin transaction and the Zcash protocol list previewed identically
   * wherever a link was pasted.
   */
  private pageDescription(context: RequestContext): string {
    const reference = this.referenceFrom(context);
    switch (context.page) {
      case 'mempool':
        return $localize`:@@universe.chain.meta-mempool:${this.chainName}:CHAIN: transactions seen by Bitcoin Universe's own node and not yet in a block, read from first-party data.`;
      case 'protocols':
        return $localize`:@@universe.chain.meta-protocols:The asset protocols Universe Explorer indexes on ${this.chainName}:CHAIN:, and the state and coverage of each indexer.`;
      case 'transaction':
        return $localize`:@@universe.chain.meta-transaction:${this.chainName}:CHAIN: transaction ${reference}:REFERENCE:: its state, transparent value, and the protocol actions the authority reported, with the evidence behind each.`;
      case 'block':
        return $localize`:@@universe.chain.meta-block:${this.chainName}:CHAIN: block ${reference}:REFERENCE:: its header facts and the transactions it contains, from first-party data.`;
      case 'address':
        return $localize`:@@universe.chain.meta-address:${this.chainName}:CHAIN: address ${reference}:REFERENCE:: balance, history, and unspent outputs, with the block each figure is true as of.`;
      case 'outpoint':
        return $localize`:@@universe.chain.meta-outpoint:${this.chainName}:CHAIN: output ${reference}:REFERENCE:: what it carries and whether it has been spent.`;
      default:
        return $localize`:@@universe.chain.meta-generic:${this.chainName}:CHAIN: data from Bitcoin Universe's own node and protocol indexers, with the evidence behind every claim.`;
    }
  }

  /**
   * The tab title. The chain is already the suffix the SEO service appends, so
   * naming it here too produced "Dogecoin dashboard - Universe Explorer -
   * Dogecoin". It also said "dashboard" where the heading said "overview".
   */
  private pageTitle(context: RequestContext): string {
    const label = this.pageLabel();
    const reference = this.referenceFrom(context);
    const subject = label.charAt(0).toUpperCase() + label.slice(1);
    return reference ? `${subject} ${reference}` : subject;
  }

  private errorMessage(error: unknown): string {
    if (isChainNetworkUnavailable(error)) {
      return $localize`:@@universe.chain.error-network-config:${this.chainName}:CHAIN: is not being read because its network setting is invalid: ${error.reason}:REASON: Nothing from another network is shown. Correct the setting, then reload.`;
    }
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? String((error as { status: unknown }).status)
        : '';
    if (status === '404') {
      return $localize`:@@universe.chain.error-not-found:The ${this.chainName}:CHAIN: authority has no record of this object. It may not exist, or it may be outside the range this indexer covers.`;
    }
    if (status === '503') {
      // The configured network is not one this overlay serves. Name it: the
      // page must never read as mainnet data under another network's name.
      const body = (error as { error?: unknown }).error;
      const reasons = typeof body === 'string' ? [body]
        : typeof body === 'object' && body !== null ? [(body as { error?: unknown }).error, (body as { message?: unknown }).message] : [];
      if (reasons.includes(`${this.chain}-network-unavailable`)) {
        const network = this.api.chainNetwork(this.chain);
        return $localize`:@@universe.chain.error-network-unavailable:The ${this.chainName}:CHAIN: authority does not serve ${network}:NETWORK:, the network this deployment is configured to read. Nothing is shown from another network.`;
      }
      return $localize`:@@universe.chain.error-unavailable:The ${this.chainName}:CHAIN: authority is not answering right now. Nothing here is stale data presented as current: the page shows no facts rather than old ones.`;
    }
    if (status === '400') {
      return $localize`:@@universe.chain.error-malformed:That identifier is not a valid ${this.chainName}:CHAIN: reference, so no lookup was made.`;
    }
    return $localize`:@@universe.chain.error-generic:The request to the ${this.chainName}:CHAIN: authority did not complete.`;
  }
}
