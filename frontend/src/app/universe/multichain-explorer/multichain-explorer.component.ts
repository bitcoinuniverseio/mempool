import { zordinalsLink } from './zordinals-link';
import { ChainLensComponent } from '@app/universe/chain-dashboard/chain-lens.component';
import { BlockAssetsComponent } from '@app/universe/block-assets/block-assets.component';
import { shortAmount } from '@app/universe/multichain-explorer/short-amount';
import { ChainProtocolGalleryComponent, galleryKind } from '@app/universe/chain-showcase/chain-protocol-gallery.component';
import { ChainShowcaseService, ShowcaseArt } from '@app/universe/chain-showcase/chain-showcase.service';
import { SharedModule } from '@app/shared/shared.module';
import { HubArtComponent } from '@app/universe/hub/hub-art.component';
import { UniverseSharedModule } from '@app/universe/universe-shared.module';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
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
  ChainExplorerPayload,
  ExplorerChain,
} from '@app/universe/universe.types';
import {
  AddressReading,
  BlockReading,
  ChainProfile,
  ChainShape,
  CollectionReading,
  EmptyListReading,
  Fact,
  OutpointReading,
  TransactionListReading,
  TransactionReading,
  chainProfile,
  classifyPayload,
  readAddress,
  readBlock,
  readCollection,
  readEmptyList,
  readIdentifierList,
  readOutpoint,
  readAddressHoldings,
  readRecordFacts,
  readTransaction,
  readTransactionList,
  shortenIdentifier,
  AddressHoldingsReading,
  ExactNumber,
  HoldingRow,
  OutpointAssetsReading,
} from '@app/universe/multichain-explorer/multichain-view';
import {
  RulesetAssetListReading,
  RulesetAssetReading,
  RulesetFigure,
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
  friendlyFee,
  readCandidateBuckets,
} from '@app/universe/multichain-explorer/candidate-buckets';
import { observationCurrent, readHealth } from '@app/universe/multichain-explorer/chain-health';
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
  retry,
  startWith,
  switchMap,
  takeUntil,
  tap,
  throttleTime,
  throwError,
  timeout,
  timer,
  merge,
} from 'rxjs';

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
  readonly payload: ChainExplorerPayload | null;
  readonly payloadError: string | null;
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
  /** The same asset in Zordinals, on Zcash. */
  readonly zordinals: string | null;
  readonly runeCard: RuneCard | null;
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

/** The marks these protocols published themselves. Dunes has none. */
const PROTOCOL_LOGOS: Record<string, string> = {
  zerdinals: '/resources/universe/protocols/zerdinals.svg',
  zrc20: '/resources/universe/protocols/zrc20.svg',
  zrunes: '/resources/universe/protocols/zrunes.svg',
  doginals: '/resources/universe/protocols/doginals.svg',
  drc20: '/resources/universe/protocols/drc20.svg',
  'doge-tap': '/resources/universe/protocols/tap-doge.svg',
};

interface RuneCard {
  readonly name: string;
  readonly symbol: string | null;
  readonly percent: number;
  readonly open: boolean;
  readonly tiles: ReadonlyArray<{ key: string; label: string; value: string; exact?: string; link?: string[] }>;
}

function compactCount(value: unknown): string {
  const number = Number(value);
  if (value === null || value === undefined || !Number.isFinite(number)) { return '?'; }
  return number >= 1e6
    ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(number)
    : number.toLocaleString('en-US');
}

/** A ZRune as a person asks about it: how much is minted, who holds it, can I still mint. */
function readRuneCard(payload: unknown, chain: string): RuneCard | null {
  const rune = payload as Record<string, unknown> | null;
  const name = rune?.display_name ?? rune?.name;
  if (!rune || typeof name !== 'string') { return null; }
  const count = (key: string, label: string) => ({ key, label, value: compactCount(rune[key]), exact: String(rune[key] ?? '') });
  return {
    name,
    symbol: typeof rune.symbol === 'string' ? rune.symbol : null,
    percent: Math.min(100, Math.max(0, Number(rune.minted_percent) || 0)),
    open: rune.mint_open === true,
    tiles: [
      count('holders', 'Holders'),
      count('circulating', 'Circulating'),
      count('max_supply', 'Max supply'),
      count('amount', 'Per mint'),
      count('remaining_mints', 'Mints left'),
      ...(typeof rune.etch_txid === 'string'
        ? [{ key: 'etch', label: 'Created', value: `Block ${compactBlock(rune.etch_height)}`, link: [`/${chain}/tx/${rune.etch_txid}`] }]
        : []),
    ],
  };
}

function compactBlock(height: unknown): string {
  return Number.isFinite(Number(height)) ? Number(height).toLocaleString('en-US') : '';
}

@Component({
  selector: 'app-multichain-explorer',
  standalone: true,
  imports: [
    RelativeUrlPipe,
    CommonModule,
    RouterModule,
    ChainLensComponent,
    UniverseSharedModule,
    BlockAssetsComponent,
    ChainProtocolGalleryComponent,
    HubArtComponent,
    SharedModule,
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
  partyRows = 10;
  coinRows = 10;
  txRows = 12;
  page: MultichainPage = 'mempool';
  reference = '';
  /** How many rows of the payments list are on the page. */
  paymentRows = 15;
  saved = false;
  switchedFrom: string | null = null;
  vm$: Observable<ExplorerViewModel>;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly api: UniverseApiService,
    private readonly live: UniverseWebsocketService,
    private readonly local: UniverseLocalService,
    private readonly seo: SeoService,
    private readonly theme: ThemeService,
    private readonly showcase: ChainShowcaseService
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
        this.partyRows = this.coinRows = 10;
        this.txRows = 12;
        // The last good answers. A slow or failed refresh never blanks a page
        // a reader is already looking at, and tokens never hold up a balance.
        let lastPayload: ChainExplorerPayload | null = null;
        let lastBuckets: ChainExplorerPayload | null = null;
        let lastHoldings: ChainExplorerPayload | null = null;
        const isStaticProtocolView = context.page.startsWith('protocol');
        const triggers$ = isStaticProtocolView
          ? timer(0, 30_000)
          : merge(timer(0, 15_000), this.live.stream$(this.chain)).pipe(
              throttleTime(3000, undefined, { leading: true, trailing: true })
            );
        return triggers$.pipe(
          switchMap(() =>
            combineLatest([
              this.pageRequest$(context).pipe(
                // One quiet second try: a first read of a cold record can run
                // past the server's limit and succeed a moment later.
                retry({
                  count: 1,
                  delay: (error) => error?.status === 503 ? timer(1500) : throwError(() => error),
                }),
                tap((payload) => { lastPayload = payload; }),
                map((payload) => ({ payload, error: null })),
                catchError((error) =>
                  lastPayload && context.page !== 'mempool'
                    ? of({ payload: lastPayload, error: null })
                    : this.failure$(error, context.page).pipe(map((text) => ({ payload: null, error: text })))
                )
              ),
              // The bucket view beside the pending list. Its failure is not
              // the page's failure: the list stands on its own, so a bucket
              // request that cannot answer simply renders no cubes.
              context.page === 'mempool'
                ? this.api.getChainCandidateBuckets$(this.chain).pipe(
                    tap((payload) => { lastBuckets = payload; }),
                    catchError(() => of(null)),
                    startWith(lastBuckets)
                  )
                : of(null),
              // The asset holdings beside the address view. Same rule: a
              // protocol authority that cannot answer costs the asset
              // sections, never the address page.
              context.page === 'address' && this.reference
                ? this.api
                    .getChainAddressHoldings$(
                      this.chain,
                      this.reference,
                      LIST_PAGE_SIZE,
                      (context.listPage - 1) * LIST_PAGE_SIZE
                    )
                    .pipe(
                      tap((payload) => { lastHoldings = payload; }),
                      catchError(() => of(lastHoldings)),
                      startWith(lastHoldings)
                    )
                : of(null),
            ])
          ),
          map(([result, bucketsPayload, holdingsPayload]): ExplorerViewModel =>
            this.viewModel(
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
      ...(rulesetAsset ? ['rulesets', 'divergence', 'lens', 'decimals', 'tick', 'tick_key'] : []),
      // How far the index has read is the network status page's subject.
      'schemaVersion', 'checkpoint', 'coverage',
      // So is how our own services are doing. No reader came for that.
      'confirmedHistory', 'mempool', 'protocolAuthority', 'dogeTapAuthority',
      ...(typeof payload?.status === 'object' ? ['status'] : []),
      // The list owns its rows, and its lede states the lens, the ruleset
      // names and the authority's total.
      ...(rulesetList ? ['items', 'rulesets', 'lens', 'total'] : []),
      // The dune readings own their records. How far the index has read is
      // under "Raw data", like on every other asset page.
      ...(duneAsset ? ['dune', 'blockCountAtomic', 'blockHash', 'inventoryComplete'] : []),
      ...(duneList ? ['dunes', 'totalCountAtomic'] : []),
      // The protocol index owns the manifest rows and every authority record.
      ...(protocolIndex
        ? ['items', ...protocolIndex.authorities.map((authority) => authority.key)]
        : []),
    ];
    return {
      payload,
      payloadError,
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
      zordinals: this.chain === 'zcash' && this.page === 'protocol-detail' && !payloadError
        ? zordinalsLink(this.activeProtocolId(), this.reference ?? '', payload) : null,
      runeCard: this.page === 'protocol-detail' && this.activeProtocolId() === 'zrunes' ? readRuneCard(payload, this.chain) : null,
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
        return $localize`:@@universe.chain.page-transaction:payment`;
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

  /** The page's own title: "Dogecoin block", "Zordinals on Zcash". */
  pageTitleText(): string {
    const protocol = this.profile.protocols.find((tab) => tab.id === this.activeProtocolId())?.label;
    switch (this.page) {
      case 'mempool':
        return $localize`:@@universe.chain.title-mempool:Waiting on ${this.chainName}:CHAIN:`;
      case 'protocol-list':
        return protocol
          ? protocol
          : `${this.chainName} ${this.pageLabel()}`;
      case 'protocol-detail':
        return (this.activeProtocolId() === 'zrc20' ? this.reference.toUpperCase() : this.reference) || `${this.chainName} ${this.pageLabel()}`;
      case 'protocol-holders':
      case 'protocol-events':
        return this.reference ? `${this.reference} ${this.pageLabel()}` : `${this.chainName} ${this.pageLabel()}`;
      case 'block':
      case 'transaction':
      case 'address':
        return this.pageLabel().charAt(0).toUpperCase() + this.pageLabel().slice(1);
      default:
        return `${this.chainName} ${this.pageLabel()}`;
    }
  }

  /** A protocol's official mark, or null when it has published none. */
  protocolLogo(id: string): string | null {
    return PROTOCOL_LOGOS[id] ?? null;
  }

  readonly friendlyFee = friendlyFee;

  /** A protocol page carries that protocol's mark; every other page the network's. */
  titleLogo(): string {
    const protocol = this.page === 'protocol-list' ? this.protocolLogo(this.activeProtocolId()) : null;
    return protocol ?? `/resources/universe/chains/${this.chain}.png`;
  }

  /** True when this protocol's page is the art and token gallery. */
  gallery(): boolean {
    return this.page === 'protocol-list' && galleryKind(this.chain, this.activeProtocolId()) !== null;
  }

  /** How far the mint has got, from the first indexer that reports both figures. */
  mintedShare(asset: RulesetAssetReading): { percent: number; minted: string; max: string } | null {
    const read = (key: string): RulesetFigure | undefined => asset.figures.find((figure) => figure.key === key);
    const minted = read('minted');
    const max = read('max_supply');
    const plain = (figure?: RulesetFigure): number => Number(figure?.readings[0].amount?.display.replace(/,/g, '') ?? NaN);
    const share = plain(minted) / plain(max);
    if (!minted || !max || !Number.isFinite(share)) { return null; }
    const percent = Math.min(100, share * 100);
    return {
      percent: percent > 0 && percent < 1 ? Math.max(0.01, Number(percent.toFixed(2))) : Math.floor(percent),
      minted: this.cellText(minted),
      max: this.cellText(max),
    };
  }

  assetTiles(asset: RulesetAssetReading): RulesetFigure[] {
    return ['holders', 'circulating', 'shielded', 'burned', 'mint_limit', 'status']
      .map((key) => asset.figures.find((figure) => figure.key === key))
      .filter((figure): figure is RulesetFigure => !!figure && (!!figure.readings[0].amount || !!figure.readings[0].word));
  }

  /** Short enough for a phone column: 21M rather than 21,000,000. The title holds the exact amount. */
  cellText(figure: RulesetFigure): string {
    const { amount, word } = figure.readings[0];
    if (!amount) { return word ?? '?'; }
    return shortAmount(amount.display);
  }

  /** The exact amount, or each indexer's count when they do not match. */
  cellTitle(figure: RulesetFigure | null): string | null {
    if (!figure) { return null; }
    return figure.diverges
      ? figure.readings.map((r) => `${r.ruleset}: ${r.amount?.exact ?? r.word ?? 'not known'}`).join(' · ')
      : figure.readings[0].amount?.exact ?? null;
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

  /** A waiting payment's age, in the shortest words that say it. */
  ago(iso: string): string {
    const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (seconds < 60) {
      return $localize`:@@universe.chain.ago-now:just now`;
    }
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) {
      return $localize`:@@universe.chain.ago-minutes:${minutes}:MINUTES: min ago`;
    }
    const hours = Math.round(minutes / 60);
    if (hours < 48) {
      return $localize`:@@universe.chain.ago-hours:${hours}:HOURS: h ago`;
    }
    const days = Math.round(hours / 24);
    if (days < 60) {
      return $localize`:@@universe.chain.ago-days:${days}:DAYS: days ago`;
    }
    return days < 730
      ? $localize`:@@universe.chain.ago-months:${Math.round(days / 30.4)}:MONTHS: months ago`
      : $localize`:@@universe.chain.ago-years:${Math.floor(days / 365.25)}:YEARS: years ago`;
  }

  /** How long ago an exact time was, whether it came as ISO text or epoch seconds. */
  since(when: ExactNumber): string {
    return this.ago(/^\d+$/.test(when.exact) ? new Date(Number(when.exact) * 1000).toISOString() : when.exact);
  }

  bytes(size: ExactNumber): string {
    const value = Number(size.exact);
    if (!Number.isFinite(value) || value < 1000) { return `${size.display} B`; }
    return value < 1e6 ? `${(value / 1000).toFixed(1)} kB` : `${(value / 1e6).toFixed(2)} MB`;
  }

  /** One side's share of the money, for its bar. Exact arithmetic up to the final percentage. */
  shareOf(amount: ExactNumber | null, total: ExactNumber | null): number | null {
    if (!amount || !total) { return null; }
    const plain = (value: ExactNumber): number => Number(value.display.replace(/,/g, ''));
    const share = plain(amount) / plain(total) * 100;
    return Number.isFinite(share) && share > 0 ? Math.max(1, Math.min(100, share)) : null;
  }

  hasPrivatePart(tx: TransactionReading): boolean {
    return !!tx.shielded?.components.some((part) => part.count && part.count.exact !== '0');
  }

  fullyPrivate(tx: TransactionReading): boolean {
    return this.hasPrivatePart(tx) && !tx.inputs.length && !tx.outputs.length;
  }

  /** The block beside this one: by hash when the source gives it, otherwise by height. */
  neighbour(block: BlockReading, step: 1 | -1): string | null {
    const hash = step < 0 ? block.previousBlockHash : block.nextBlockHash;
    if (hash) { return hash; }
    const height = Number(block.height?.exact);
    if (!block.height || !Number.isSafeInteger(height) || height + step < 0) { return null; }
    // A chain tip has no next block yet, and a source that counts confirmations says so.
    const seconds = Number(block.time?.exact);
    if (step > 0 && (block.confirmations || !(Date.now() / 1000 - seconds > 600))) { return null; }
    return String(height + step);
  }

  holdingRows(holdings: AddressHoldingsReading): HoldingRow[] {
    // Two indexers can report the same token. It is one token here.
    const seen = new Set<string>();
    return [...holdings.aggregates, ...holdings.addressLevel].filter((row) => {
      const key = `${row.protocolLabel}|${row.name}`;
      return !seen.has(key) && !!seen.add(key);
    });
  }

  actionLogo(label: string): string | null {
    const id = this.profile.protocols.find((tab) => tab.label === label)?.id;
    return id ? this.protocolLogo(id) : null;
  }

  private readonly artReads = new Map<string, Observable<ShowcaseArt[] | null>>();

  /** Showcase pieces that match, or null for none. One stable stream per key, so a refresh never restarts it. */
  private art(key: string, matches: (art: ShowcaseArt) => boolean): Observable<ShowcaseArt[] | null> {
    let read = this.artReads.get(key);
    if (!read) {
      read = this.showcase.showcase$(this.chain).pipe(
        map((body) => {
          const pieces = (body?.art ?? []).filter(matches);
          return pieces.length ? pieces : null;
        })
      );
      this.artReads.set(key, read);
    }
    return read;
  }

  /** The artwork this payment made, when the showcase has it. */
  madeArt(txid: string): Observable<ShowcaseArt[] | null> {
    return this.art(`tx:${txid}`, (art) => art.id.startsWith(`${txid}i`));
  }

  blockArt(height: ExactNumber | null): Observable<ShowcaseArt[] | null> {
    return this.art(`block:${height?.exact}`, (art) => !!height && String(art.height) === height.exact);
  }

  short(value: string, lead = 8): string {
    return shortenIdentifier(value, lead);
  }


  trackByIndex(index: number): number {
    return index;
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

  trackById(_index: number, item: { id: string }): string {
    return item.id;
  }

  trackByKey(_index: number, item: { key: string }): string {
    return item.key;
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
        // The gallery reads its own data, so the page does not wait on an index it will not show.
        if (galleryKind(this.chain, protocol)) { return of({}); }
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

  /**
   * What to tell the reader. A block or payment we do not have may simply be
   * newer than our copy of the chain, so say how far that copy goes before
   * claiming that something does not exist.
   */
  private failure$(error: unknown, page: MultichainPage): Observable<string> {
    const plain = this.errorMessage(error, page);
    if ((error as { status?: unknown } | null)?.status !== 404 || !['block', 'transaction', 'outpoint'].includes(page)) {
      return of(plain);
    }
    return this.api.getChainStatus$(this.chain).pipe(
      timeout(5000),
      map((status) => {
        const health = readHealth(status);
        const node = health?.node;
        // The index answers these pages, and it can stop while the node keeps up.
        const index = health?.confirmed;
        const stops = index?.heightAtomic ?? node?.heightAtomic;
        const current = !!node && observationCurrent(node) && node.reachability === 'reachable' && node.synced === true
          && !!index && observationCurrent(index) && !Number(index.lagBlocksAtomic ?? 0);
        if (!stops || current) { return plain; }
        const height = Number(stops).toLocaleString();
        return $localize`:@@universe.chain.error-behind:Not found. Our latest ${this.chainName}:CHAIN: block is ${height}:HEIGHT:.`;
      }),
      catchError(() => of(plain))
    );
  }

  private errorMessage(error: unknown, page?: MultichainPage): string {
    if (isChainNetworkUnavailable(error)) {
      return $localize`:@@universe.chain.error-network-config:${this.chainName}:CHAIN: is not being read because its network setting is invalid: ${error.reason}:REASON: Nothing from another network is shown. Correct the setting, then reload.`;
    }
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? String((error as { status: unknown }).status)
        : '';
    if (status === '404') {
      return $localize`:@@universe.chain.error-not-found:We could not find this on ${this.chainName}:CHAIN:.`;
    }
    if (status === '503') {
      // The configured network is not one this overlay serves. Name it: the
      // page must never read as mainnet data under another network's name.
      const body = (error as { error?: unknown }).error;
      const reasons = typeof body === 'string' ? [body]
        : typeof body === 'object' && body !== null ? [(body as { error?: unknown }).error, (body as { message?: unknown }).message] : [];
      if (reasons.includes(`${this.chain}-network-unavailable`)) {
        const network = this.api.chainNetwork(this.chain);
        return $localize`:@@universe.chain.error-network-unavailable:${this.chainName}:CHAIN: ${network}:NETWORK: is not available here.`;
      }
      return $localize`:@@universe.chain.error-unavailable:Not available right now. Try again soon.`;
    }
    if (status === '400' && page?.startsWith('protocol')) {
      return $localize`:@@universe.chain.error-asset:We could not open this on ${this.chainName}:CHAIN:.`;
    }
    if (status === '400') {
      return $localize`:@@universe.chain.error-malformed:That does not look like a ${this.chainName}:CHAIN: address, block or payment. Check it and try again.`;
    }
    return $localize`:@@universe.chain.error-generic:This did not load. Check your connection and try again.`;
  }
}
