import { ASSET_LOOKUP_GATEWAY_RESPONSE_MS, ASSET_LOOKUP_EXTENDED_RESPONSE_MS } from './asset-lookup';
import { NamesExplorerAssetResponse, NAMES_INSCRIPTION_ID } from './names-explorer-asset';
import { Sv2Family, Sv2Page } from './stratum-v2/stratum-v2.types';
import { ArkBatchPage, ArkBatchWindow, ArkNativeProofInput, ArkNativeProofVerdict, readArkBatch, readArkBatchPage, readArkOperator } from './ark/ark-native-view';
import { configuredSv2Profile, validateSv2Page } from './stratum-v2/stratum-v2.evidence';
import { LiquidAssetPage, LiquidPegPage, LiquidNetwork, LiquidObservatoryCoverage } from './liquid-observatory/liquid-observatory.types';
import { liquidProfile, requireLiquid, validateLiquidRead } from './liquid-observatory/liquid-evidence';
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, from, map, of, shareReplay, throwError, defer, distinctUntilChanged, startWith, switchMap, take, timeout } from 'rxjs';
import { TransactionAssetSummary, decodeTransactionAssetSummary } from './transaction-assets/transaction-assets.types';
import { AssetInventory, InventoryScopeKind, decodeAssetInventory } from './asset-inventory/asset-inventory.types';
import { StateService } from '@app/services/state.service';
import { ProtocolPageKind, readProtocolFailure, readProtocolPage } from './universe-protocol-contract';
import { chainNetwork, resolveChainNetwork } from './chain-network';
import {
  BackendInfo,
  ExplorerTransactionAssetFlow,
  OutpointBatchResponse,
  OutpointEnrichment,
  ProtocolsResponse,
  SourcesResponse,
  StatusResponse,
  TransactionBatchResponse,
  AssetLookupResult,
  OrdInscriptionView,
  OrdRuneView,
  OrdSatView,
  ChainCapabilityEnvelope,
  ChainDashboardView,
  ChainExplorerPayload,
  ChartSeriesView,
  ExplorerChain,
  ExplorerNetwork,
  FeeRecommendationsView,
  MiningPoolsView,
  MiningSummaryView,
  RecentBlocksView,
  UniverseSearchResponse,
  ExplorerProtocolActivityPage,
  ExplorerProtocolObjectsPage,
  ArkBatch,
  ArkOperator,
  ArkVirtualTx,
  ArkVtxo,
  BlockTemplateComparison,
  Bolt12OfferPage,
  Cat20Holder,
  Cat20Token,
  DatasetManifest,
  FractalBlockSummary,
  FractalMempoolOverview,
  FractalTransactionView,
  L2BridgeSystem,
  L2Challenge,
  L2ReserveAudit,
  LightningRfqQuote,
  LiquidAssetRecord,
  LiquidFederationEpoch,
  LiquidObservatorySummary,
  McpToolDeclaration,
  ObserverNode,
  PropagationObservation,
  ProtocolBearingUtxos,
  QueryResult,
  ScriptTypeDistribution,
  StratumV2JobDeclaration,
  StratumV2RoleStatus,
  StratumV2Template,
  StreamManifest,
  SupplyCohort,
  TaprootAssetGroup,
  TaprootAssetItem,
  UtreexoRootsView,
  UtxoCheckpoint,
  WildkinBraidCeremony,
  WildkinCreature,
  WildkinStatusSummary,
  ZcashNetworkUpgrade,
  ZcashPoolFlow,
  ZcashPrivacySummary,
  ZcashValuePool,
  BlockAssetActivitySummary,
  BlockAssetEventQuery,
  BlockAssetEventsPage,
  OutpointVerdictDocument,
  TransferReceiptDocument,
  PoolFeePolicyReport,
} from '@app/universe/universe.types';
import {
  BumpPlan,
  ClusterListResponse,
  ClusterResponse,
  DiagramResponse,
  PackageSimulation,
} from '@app/universe/mempool-intelligence/mempool-intelligence.types';
import {
  NodeOverview,
  RpcCatalog,
  RpcResult,
} from '@app/universe/node-console/node-console.types';
import { fractalProfile, requireCatTokenId, requireFractal, validateFractalRead } from './fractal/fractal-evidence';
import { Cat20Page, Cat20PageRequest, Cat20TokenDetail, FractalTip } from './universe.types';
import { withoutRemovedProtocols } from './removed-protocols';
import { OwnerKeyService } from '@app/universe/intelligence-platform/owner-key.service';

/** Server-side batch ceilings. Callers must not exceed them. */
export const UNIVERSE_OUTPOINT_BATCH_LIMIT = 50;
/**
 * The client deadline for one summary read, outside the backend's own five
 * second budget so a slow dependency surfaces as a retryable timeout here.
 */
export const UNIVERSE_SUMMARY_DEADLINE_MS = 8_000;

export const UNIVERSE_TRANSACTION_BATCH_LIMIT = 25;

/**
 * Client deadline for one inventory page, outside the producer's own 25 second
 * request budget so a stalled page becomes a retryable timeout.
 */
export const UNIVERSE_INVENTORY_DEADLINE_MS = 35_000;

const INVENTORY_ROUTES: Readonly<Record<InventoryScopeKind, string>> = {
  transaction: 'transactions',
  block: 'blocks',
  address: 'addresses',
};

/** The chains the picker lists, each read from its own network. */
const EXPLORER_CHAINS: readonly ExplorerChain[] = ['bitcoin', 'dogecoin', 'zcash'];

/**
 * How many pending transactions each chain will return in one request.
 *
 * The two chains do not share a ceiling, and asking for more than a chain
 * allows is refused as a bad request rather than trimmed. Asking Zcash for
 * four hundred emptied its lens and its arrivals list in production while
 * every fixture answered whatever it was asked, so the bound is enforced
 * here, once, where the request is built.
 */
export const CHAIN_MEMPOOL_LIMIT: Record<Exclude<ExplorerChain, 'bitcoin'>, number> = {
  dogecoin: 1000,
  zcash: 200,
};

@Injectable({
  providedIn: 'root'
})
export class UniverseApiService {
  private apiBaseUrl: string; // base URL is protocol, hostname, and port

  private protocolsCache = new Map<string, Observable<ProtocolsResponse>>();

  constructor(
    private httpClient: HttpClient,
    private stateService: StateService,
    private ownerKey: OwnerKeyService,
  ) {
    this.apiBaseUrl = ''; // use relative (same-origin) URL by default
    if (!stateService.isBrowser) { // except when inside AU SSR process
      this.apiBaseUrl = this.stateService.env.NGINX_PROTOCOL + '://' + this.stateService.env.NGINX_HOSTNAME + ':' + this.stateService.env.NGINX_PORT;
    }
  }

  get network(): ExplorerNetwork {
    const network = this.stateService.network || this.stateService.env?.ROOT_NETWORK || 'mainnet';
    if (!['mainnet', 'testnet', 'testnet4', 'signet', 'regtest'].includes(network)) {
      throw new Error('unsupported-overlay-network');
    }
    return network as ExplorerNetwork;
  }

  /**
   * Backend-owned routes follow the selected network the way the gateway does:
   * /signet/api/v1/... reaches the Signet backend, /api/v1/... the root one. Overlay
   * routes carry chain and network as query fields instead and do not use this.
   */
  private get backendBase(): string {
    const network = this.stateService.network;
    const prefix = network && network !== 'mainnet' && network !== this.stateService.env?.ROOT_NETWORK ? '/' + network : '';
    return this.apiBaseUrl + prefix;
  }
  /**
   * The Bitcoin network every overlay request below is addressed to. Public so
   * a page can label what it shows from the same source its request used.
   */
  selectedNetwork$(): Observable<ExplorerNetwork> {
    return defer(() => (this.stateService.networkChanged$ ?? of(this.stateService.network)).pipe(
      startWith(this.stateService.network),
      map(() => this.network),
      distinctUntilChanged(),
    ));
  }

  /**
   * The network a chain is read from: the selected Bitcoin network for Bitcoin
   * and the configured UNIVERSE_CHAIN_NETWORKS entry (mainnet when unlisted)
   * for every other chain. The Bitcoin selector never implies another chain's
   * network, so a Signet reader still reads Dogecoin from its configured network.
   * Throws a ChainNetworkUnavailableError when the chain's entry is invalid;
   * use {@link chainNetworkLabel} where a page only names the network.
   */
  chainNetwork(chain: ExplorerChain | string): ExplorerNetwork {
    return chainNetwork(chain, this.network, this.stateService.env);
  }

  /** The network a page names for a chain, or null when its configuration is invalid. */
  chainNetworkLabel(chain: ExplorerChain | string): ExplorerNetwork | null {
    const resolved = resolveChainNetwork(chain, this.network, this.stateService.env);
    return resolved.available ? resolved.network : null;
  }

  /**
   * {@link chainNetwork} as a stream: re-emits only when the Bitcoin selection
   * matters, and errors with a ChainNetworkUnavailableError, before any
   * request, when the chain's configured network is invalid.
   */
  chainNetwork$(chain: ExplorerChain | string): Observable<ExplorerNetwork> {
    return this.selectedNetwork$().pipe(
      map((network) => chainNetwork(chain, network, this.stateService.env)),
      distinctUntilChanged(),
    );
  }

  /**
   * One read of a non-Bitcoin chain route under that chain's configured
   * network. Deferred so the network is resolved at subscription: an invalid
   * configuration fails as a ChainNetworkUnavailableError and sends nothing,
   * and a retry resolves again rather than reusing an earlier network.
   */
  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-006] | D-FE-006 | C-FE-CHAIN-RESPONSE-CONTEXT.
   * Verified: a request for /dogecoin/dashboard?network=testnet accepts an
   * explicit {chain:'dogecoin',network:'mainnet'} response. Unlike scopedRequest
   * and getChains$, this common reader never invokes assertResponseContext;
   * ChainDashboardService forwards the result without a context check.
   * Evidence: frontend-reproductions.json. Governing contract: chain-network.ts,
   * universe.types.ts chain payloads and backend-apis explorer-context.ts;
   * Angular HttpClient generics are assertions, not runtime response validation
   * (https://angular.dev/guide/http/making-requests).
   * 1. Resolve the requested network once inside defer, retain that immutable
   *    context for this attempt, and validate every response before emission.
   *    At minimum reject every explicit mismatched chain/network via the shared
   *    guard; add endpoint decoders for required identity/checkpoint fields.
   * 2. Preserve legacy payloads only where their owning contract allows omitted
   *    context; label missing evidence unknown, never fill in a claimed response
   *    identity from the request. Include nested checkpoints/evidence collections.
   * 3. Ensure ChainDashboardService and multichain/graphs consumers surface the
   *    validation error, cancel stale reads and never retain another network's
   *    last-good view. Keep valid same-network stale data explicitly dated.
   * 4. Extend universe-api.service.spec.ts for every method using chainRead with
   *    wrong chain, wrong network, nested mismatch, malformed envelope and valid
   *    unavailable reply. Run npm test -- --maxWorkers=2 with that file and
   *    chain-dashboard/multichain-explorer/chain-graphs regressions.
   * Acceptance: configured testnet Dogecoin/Zcash data reaches its own UI; a
   *    controlled wrong-context HTTP response is rejected. No mainnet test funds.
   * Prerequisite: pin each endpoint contract; no schema/data migration needed.
   * Rollback must retain the context guard and clear incompatible cached views.
   */
  private chainRead<T>(chain: Exclude<ExplorerChain, 'bitcoin'>, path: (network: ExplorerNetwork) => string): Observable<T> {
    return this.chainNetwork$(chain).pipe(switchMap((network) =>
      this.httpClient.get<T>(this.apiBaseUrl + '/api/v1/' + chain + path(network)).pipe(map(value => {
        this.assertResponseContext(value, network, chain);
        return value;
      })),
    ));
  }

  private requestForNetwork<T>(url: string, network: ExplorerNetwork, body?: unknown, chain = 'bitcoin'): Observable<T> {
    const address = url + (url.includes('?') ? '&' : '?') + 'chain=' + encodeURIComponent(chain) + '&network=' + network;
    const request = body === undefined ? this.httpClient.get<T>(address) : this.httpClient.post<T>(address, body);
    return request.pipe(map((value) => {
      this.assertResponseContext(value, network, chain);
      return value;
    }));
  }

  /** Re-subscribes at a network switch, cancelling the previous HTTP request. */
  /**
   * IMPLEMENTATION-HANDOFF [API-05] API-05-SCOPE | C-FE-API-MAP | NOT TESTED.
   * Source review confirms same-origin overlay /api/v1/universe and chain
   * families use chain/network query context; backend-owned routes use the
   * selected network path prefix. Current outage does not prove these public
   * paths wrong. The owning authority origins belong behind the gateway.
   * 1. Apply API-02/API-03 endpoint and adapter corrections server side, then
   *    reconcile every method here and all 469 static transport occurrences
   *    with frontend-api-inventory.json and frontend-http-transport-inventory.csv.
   *    Preserve same-origin paths; do not put indexer IPs, credentials or
   *    third-party fallbacks in browser code to mask an upstream failure.
   * 2. Validate response context and each operation's owning decoder together:
   *    source checkpoint, exact quantities, cursor and unavailable/error state.
   *    Keep switchMap cancellation and network-partitioned cache ownership.
   * 3. Execute all 39 protocol/123 operation declaration rows in
   *    frontend-protocol-operation-coverage.csv against their corrected owned
   *    authority, including detail, batch, holdings and pagination variants.
   *    Registry declarations and HTTP200 do not establish full acceptance.
   * 4. Run universe-api.service.spec.ts, protocol detail/directory specs and
   *    services/{network-prefix.interceptor,cache-network-ownership}.spec.ts
   *    with npm test -- <paths>, then lint/build and actual Signet journeys.
   *    Capture requests, authoritative readback and reload/retry UI evidence.
   * Governing sources: docs/protocols/PROTOCOL-COVERAGE.json (registry 1.1.0,
   *    backend-apis 1a1a2548a74e419bf7341dd7af1cd57ff98e34c7) and API-03 contract
   *    register; resolve newer-authority drift before changing a client path.
   * Dependencies API-01..API-04. Rollback coordinated DTO/adapter versions and
   *    retain explicit failure states. ANNOTATED is not a runtime PASS.
   */
  private scopedRequest<T>(url: string, body?: unknown, chain = 'bitcoin',
    recover?: (error: unknown, network: ExplorerNetwork) => Observable<T>): Observable<T> {
    return this.chainNetwork$(chain).pipe(
      switchMap((network) => {
        const request = this.requestForNetwork<T>(url, network, body, chain);
        return recover ? request.pipe(catchError((error) => recover(error, network))) : request;
      }),
    );
  }

  /** A consumer already owns scope switching; this attempt must match its captured scope. */
  private assetRequest<T>(url: string, network?: ExplorerNetwork): Observable<T> {
    if (network === undefined) {return this.scopedRequest<T>(url);}
    return defer(() => {
      if (this.network !== network) {throw new Error('asset-request-context-changed');}
      return this.requestForNetwork<T>(url, network);
    });
  }

  private assertResponseContext(value: unknown, network: ExplorerNetwork, chain = 'bitcoin'): void {
    if (!value || typeof value !== 'object') {return;}
    const row = value as Record<string, unknown>;
    // A missing checkpoint remains unknown. Never promote it to block proof.
    if ((row.chain !== undefined && row.chain !== null && row.chain !== chain)
      || (row.network !== undefined && row.network !== null && row.network !== network)) {
      throw new Error('authority-network-mismatch');
    }
    for (const key of ['checkpoint', 'flow', 'evidence', 'source', 'account', 'envelope', 'paging']) {
      if (row[key]) {this.assertResponseContext(row[key], network, chain);}
    }
    for (const key of ['results', 'positions', 'sources', 'inputs', 'outputs', 'actions', 'sourceEvidence', 'utxos',
      'assets', 'events', 'invalidations', 'holderSnapshots', 'items']) {
      if (Array.isArray(row[key])) {
        for (const child of row[key] as unknown[]) {this.assertResponseContext(child, network, chain);}
      }
    }
  }

  getProtocols$(context?: { chain: string; network?: ExplorerNetwork }): Observable<ProtocolsResponse> {
    const chain = context?.chain ?? 'bitcoin';
    return this.chainNetwork$(chain).pipe(switchMap((network) => {
      if (context?.network !== undefined && context.network !== network) {
        return throwError(() => new Error('protocol-registry-context-unavailable'));
      }
      const key = JSON.stringify([chain, network]);
      const cached = this.protocolsCache.get(key);
      if (cached) {return cached;}
      const request = this.requestForNetwork<ProtocolsResponse>(
        this.apiBaseUrl + '/api/v1/universe/protocols', network, undefined, chain,
      ).pipe(
        map(response => {
          const binding = response.functionalAcceptanceBinding;
          if (binding && (binding.chain !== chain || binding.deploymentNetwork !== network)) {
            throw new Error('protocol-registry-context-mismatch');
          }
          return Array.isArray(response.protocols)
            ? { ...response, protocols: withoutRemovedProtocols(response.protocols) }
            : response;
        }),
        catchError(error => {
          // A cancelled/late scope cannot evict another chain's successful cache.
          if (this.protocolsCache.get(key) === request) {this.protocolsCache.delete(key);}
          return throwError(() => error);
        }),
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.protocolsCache.set(key, request);
      return request;
    }));
  }

  /**
   * Drops the memoized registry for one chain (every network of it), so the
   * next getProtocols$ asks the overlay again. A Retry must reach the network:
   * the registry carries capability and acceptance state, and an indefinitely
   * replayed copy kept a degraded or recovered overlay invisible.
   */
  invalidateProtocols(chain = 'bitcoin'): void {
    for (const key of Array.from(this.protocolsCache.keys())) {
      if ((JSON.parse(key) as [string, string])[0] === chain) {this.protocolsCache.delete(key);}
    }
  }

  private protocolFailure(error: unknown, kind: ProtocolPageKind, protocolId: string,
    network: ExplorerNetwork, chain: string): Observable<ExplorerProtocolActivityPage | ExplorerProtocolObjectsPage> {
    const page = readProtocolFailure(kind, error, protocolId);
    this.assertResponseContext(page, network, chain);
    return of(page);
  }

  /** Validates the authority document while retaining typed dependency states and transport errors. */
  getProtocolActivity$(protocolId: string, cursor?: string, limit = 25, chain = 'bitcoin'): Observable<ExplorerProtocolActivityPage> {
    let query = '?limit=' + Math.min(Math.max(1, Math.floor(limit)), 200);
    if (cursor) {query += '&cursor=' + encodeURIComponent(cursor);}
    return this.scopedRequest<unknown>(
      this.apiBaseUrl + '/api/v1/universe/protocols/' + encodeURIComponent(protocolId) + '/activity' + query,
      undefined, chain, (error, network) => this.protocolFailure(error, 'activity', protocolId, network, chain),
    ).pipe(map((page) => readProtocolPage('activity', page, protocolId)));
  }

  getStatus$(): Observable<StatusResponse> {
    return this.scopedRequest<StatusResponse>(this.apiBaseUrl + '/api/v1/universe/status');
  }

  getSources$(chain = 'bitcoin'): Observable<SourcesResponse> {
    return this.scopedRequest<SourcesResponse>(this.apiBaseUrl + '/api/v1/universe/sources', undefined, chain).pipe(
      map(response => Array.isArray(response?.sources) ? { ...response, sources: withoutRemovedProtocols(response.sources) } : response),
    );
  }

  /**
   * Release identity of the running explorer backend. The AGPL source page
   * needs it, so it goes through the same SSR-safe base URL as the rest of
   * the overlay calls rather than a bare relative path.
   */
  getBackendInfo$(): Observable<BackendInfo> {
    return this.httpClient.get<BackendInfo>(this.backendBase + '/api/v1/backend-info');
  }

  /** Protocol asset flow for one transaction. Never cached: state changes as the transaction confirms. */
  getTransactionFlow$(txid: string): Observable<ExplorerTransactionAssetFlow> {
    return this.scopedRequest<ExplorerTransactionAssetFlow>(
      this.apiBaseUrl + '/api/v1/universe/transactions/' + txid
    );
  }

  /**
   * The compact transaction asset summary for one transaction.
   *
   * Deliberately independent of {@link getTransactionFlow$}: the summary is the
   * thing a page shows first, and the observed detailed flow took twenty one
   * seconds against a base read of one. An eight second client deadline sits
   * outside the backend's five second one, so a stalled dependency produces an
   * explicit timeout the user can retry rather than an open-ended skeleton.
   *
   * The response is decoded, not merely typed: a mismatched chain, network or
   * txid is an error, so a late answer for a previous transaction can never be
   * rendered as this one's inventory. A failure is never caught into an empty
   * asset list.
   */
  getTransactionAssets$(txid: string, chain = 'bitcoin'): Observable<TransactionAssetSummary> {
    return this.chainNetwork$(chain).pipe(
      switchMap((network) => this.requestForNetwork<unknown>(
        this.apiBaseUrl + '/api/v1/universe/transactions/' + txid + '/assets', network, undefined, chain,
      ).pipe(
        timeout(UNIVERSE_SUMMARY_DEADLINE_MS),
        map((value) => decodeTransactionAssetSummary(value, { chain, network, txid })),
      )),
    );
  }

  /**
   * Asset flows for up to {@link UNIVERSE_TRANSACTION_BATCH_LIMIT} transactions
   * in one request. Batching is what keeps a block or a mempool page from
   * issuing one request per transaction.
   */
  getTransactionFlows$(txids: string[]): Observable<TransactionBatchResponse> {
    if (txids.length > UNIVERSE_TRANSACTION_BATCH_LIMIT) {
      return throwError(() => new Error('universe-transactions-batch-limit-exceeded'));
    }
    return this.scopedRequest<TransactionBatchResponse>(
      this.apiBaseUrl + '/api/v1/universe/transactions/batch',
      { txids: txids.slice() }
    ).pipe(take(1));
  }

  /** Assets attached to one outpoint, with the evidence behind the answer. */
  getOutpoint$(txid: string, vout: number | string): Observable<OutpointEnrichment> {
    return this.scopedRequest<OutpointEnrichment>(
      this.apiBaseUrl + '/api/v1/universe/outpoints/' + txid + '/' + vout
    );
  }

  /** Assets attached to up to {@link UNIVERSE_OUTPOINT_BATCH_LIMIT} outpoints. */
  getOutpoints$(outpoints: string[]): Observable<OutpointBatchResponse> {
    if (outpoints.length > UNIVERSE_OUTPOINT_BATCH_LIMIT) {
      return throwError(() => new Error('universe-outpoints-batch-limit-exceeded'));
    }
    return this.scopedRequest<OutpointBatchResponse>(
      this.apiBaseUrl + '/api/v1/universe/outpoints/batch',
      { outpoints: outpoints.slice() }
    ).pipe(take(1));
  }

  /** One inscription, addressed by id or by inscription number. */
  getInscription$(reference: string, network?: ExplorerNetwork): Observable<AssetLookupResult<OrdInscriptionView>> {
    return this.assetRequest<AssetLookupResult<OrdInscriptionView>>(
      this.apiBaseUrl + '/api/v1/universe/inscriptions/' + encodeURIComponent(reference), network
    );
  }

  /** Existing gateway/direct source budgets determine the display deadline. */
  get assetLookupDeadlineMs(): number {
    return this.stateService.isBrowser ? ASSET_LOOKUP_GATEWAY_RESPONSE_MS : ASSET_LOOKUP_EXTENDED_RESPONSE_MS;
  }

  /** Explicit Names inscription request; ordinary reads never call this lane. */
  getNamesObject$(reference: string, network?: ExplorerNetwork): Observable<NamesExplorerAssetResponse> {
    if (!NAMES_INSCRIPTION_ID.test(reference)) {return throwError(() => new Error('Exact Names inscription id required'));}
    return this.assetRequest<NamesExplorerAssetResponse>(
      this.apiBaseUrl + '/api/v1/universe/protocols/names/objects/' + encodeURIComponent(reference), network);
  }

  /** One rune, addressed by name or by rune id. */
  getRune$(reference: string, network?: ExplorerNetwork): Observable<AssetLookupResult<OrdRuneView>> {
    return this.assetRequest<AssetLookupResult<OrdRuneView>>(
      this.apiBaseUrl + '/api/v1/universe/runes/' + encodeURIComponent(reference), network
    );
  }

  /** One satoshi, addressed by its ordinal number. */
  getSat$(reference: string, network?: ExplorerNetwork): Observable<AssetLookupResult<OrdSatView>> {
    return this.assetRequest<AssetLookupResult<OrdSatView>>(
      this.apiBaseUrl + '/api/v1/universe/sats/' + encodeURIComponent(reference), network
    );
  }

  /**
   * Every protocol fact the overlay can prove about one confirmed block, with
   * per-protocol coverage. One aggregate request; the overlay fans out to the
   * authorities, never the browser.
   */
  getBlockAssetActivity$(chain: ExplorerChain, reference: string): Observable<BlockAssetActivitySummary> {
    return this.scopedRequest<BlockAssetActivitySummary>(
      this.apiBaseUrl + '/api/v1/universe/blocks/' + encodeURIComponent(reference) + '/assets', undefined, chain,
    );
  }

  /**
   * An inert thumbnail for an inscription, served by the overlay only as a
   * small raster image. The network is the one the caller's response was
   * verified for, so the thumbnail can never come from another network.
   */
  inscriptionPreviewUrl(chain: ExplorerChain, network: string, inscriptionId: string): string | null {
    if ((chain !== 'bitcoin' && chain !== 'dogecoin') || !/^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$/.test(inscriptionId)) {return null;}
    return this.apiBaseUrl + '/api/v1/universe/inscriptions/' + inscriptionId + '/preview?chain='
      + chain + '&network=' + encodeURIComponent(network);
  }

  /** One server-side filtered page of the same block snapshot. */
  getBlockAssetEvents$(chain: ExplorerChain, reference: string, query: BlockAssetEventQuery = {}): Observable<BlockAssetEventsPage> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {params.set(key, String(value));}
    }
    const search = params.toString();
    return this.scopedRequest<BlockAssetEventsPage>(
      this.apiBaseUrl + '/api/v1/universe/blocks/' + encodeURIComponent(reference) + '/assets/events'
        + (search ? '?' + search : ''),
      undefined,
      chain,
    );
  }

  /**
   * One page of the public asset inventory (universe-asset-inventory-v1) for a
   * transaction, block or address.
   *
   * Without `network` the read follows the selected network and a network
   * switch cancels the request in flight. A caller walking cursor pages passes
   * the network its first page was read under, so every later page is bound to
   * that same network; a page requested after the selection moved fails with
   * `asset-request-context-changed` instead of mixing networks.
   *
   * The answer is decoded against the requested kind, chain, network and key
   * (see decodeAssetInventory), so a late or misrouted response is an error,
   * never another scope's inventory.
   */
  /** Whether this deployment serves the overlay asset routes (config UNIVERSE_ASSET_READS). */
  assetReadsEnabled(): boolean {
    return this.stateService.env?.UNIVERSE_ASSET_READS !== false;
  }

  getAssetInventory$(kind: InventoryScopeKind, key: string, options: {
    cursor?: string | null;
    chain?: string;
    network?: ExplorerNetwork;
  } = {}): Observable<AssetInventory> {
    const chain = options.chain ?? 'bitcoin';
    const cursor = options.cursor ?? null;
    const read = (network: ExplorerNetwork): Observable<AssetInventory> => {
      const url = this.apiBaseUrl + '/api/v1/universe/inventory/' + INVENTORY_ROUTES[kind] + '/'
        + encodeURIComponent(key) + (cursor !== null ? '?cursor=' + encodeURIComponent(cursor) : '');
      const address = url + (url.includes('?') ? '&' : '?') + 'chain=' + encodeURIComponent(chain) + '&network=' + network;
      return this.httpClient.get<unknown>(address).pipe(
        timeout(UNIVERSE_INVENTORY_DEADLINE_MS),
        map((value) => decodeAssetInventory(value, { kind, chain, network, key }, cursor)),
      );
    };
    if (options.network !== undefined) {
      const network = options.network;
      return defer(() => {
        if (this.chainNetwork(chain) !== network) {throw new Error('asset-request-context-changed');}
        return read(network);
      });
    }
    return this.chainNetwork$(chain).pipe(switchMap(read));
  }

  /**
   * One capability record per chain, each read from its own network. The
   * overlay lists /api/v1/chains?network=<n> by network, so a Signet reader
   * with Dogecoin on testnet needs three scoped reads, not one list; a chain
   * whose configured network the overlay does not serve answers its typed
   * unavailable record under that network, never a mainnet one.
   */
  getChains$(): Observable<ChainCapabilityEnvelope[]> {
    return this.selectedNetwork$().pipe(switchMap(network => forkJoin(EXPLORER_CHAINS.flatMap(chain => {
      const resolved = resolveChainNetwork(chain, network, this.stateService.env);
      // An invalid configuration is named by the picker itself; asking the
      // overlay under a substitute network would show another network's health.
      if (!resolved.available) {return [];}
      const expected = resolved.network;
      return [this.httpClient.get<ChainCapabilityEnvelope>(
        this.apiBaseUrl + '/api/v1/chains/' + chain + '?network=' + expected,
      ).pipe(map(row => {
        if (!row || row.chain !== chain) {throw new Error('invalid-chain-capabilities');}
        if (row.network !== expected) {throw new Error('authority-network-mismatch');}
        this.assertResponseContext(row, expected, chain);
        return row;
      }))];
    }))));
  }

  getChainStatus$(chain: ExplorerChain): Observable<ChainCapabilityEnvelope> {
    return this.chainNetwork$(chain).pipe(
      switchMap(network => this.httpClient.get<ChainCapabilityEnvelope>(
        this.apiBaseUrl + '/api/v1/' + chain + '/status?network=' + network,
      ).pipe(map(row => {
        this.assertResponseContext(row, network, chain);
        return row;
      }))),
    );
  }

  /**
   * A search carries the selected network, and a network switch cancels the
   * request in flight. Without the network the overlay answered every search
   * from mainnet, so a Signet reader was sent to mainnet pages; without the
   * switch a late mainnet answer could land on a page that had moved on.
   */
  search$(query: string, activeChain: ExplorerChain, allChains = false): Observable<UniverseSearchResponse> {
    return this.chainNetwork$(activeChain).pipe(
      switchMap(network => this.httpClient.get<UniverseSearchResponse>(
        this.apiBaseUrl + '/api/v1/universe/search?q=' + encodeURIComponent(query)
          + '&chain=' + activeChain + '&all=' + allChains + '&network=' + network,
      ).pipe(map(response => {
        const active = (response.groups ?? []).find(group => group.chain === activeChain);
        if ((response.activeChain !== undefined && response.activeChain !== activeChain)
          || (active && active.network !== network)) {
          throw new Error('authority-network-mismatch');
        }
        return response;
      }))),
    );
  }

  getChainMempool$(chain: Exclude<ExplorerChain, 'bitcoin'>, limit = 100): Observable<ChainExplorerPayload> {
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/mempool?network=' + network + '&limit='
      + Math.min(Math.max(1, Math.floor(limit)), CHAIN_MEMPOOL_LIMIT[chain]));
  }

  getChainCandidateBuckets$(chain: Exclude<ExplorerChain, 'bitcoin'>): Observable<ChainExplorerPayload> {
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/candidate-buckets?network=' + network);
  }

  /** The one-call dashboard aggregate: blocks, buckets, fees, mempool, mining. */
  getChainDashboard$(chain: Exclude<ExplorerChain, 'bitcoin'>): Observable<ChainDashboardView> {
    return this.chainRead<ChainDashboardView>(chain, (network) => '/dashboard?network=' + network);
  }

  getChainRecentBlocks$(chain: Exclude<ExplorerChain, 'bitcoin'>, limit = 15): Observable<RecentBlocksView> {
    return this.chainRead<RecentBlocksView>(chain, (network) => '/blocks/recent?network=' + network + '&limit=' + limit);
  }

  getChainFees$(chain: Exclude<ExplorerChain, 'bitcoin'>): Observable<FeeRecommendationsView> {
    return this.chainRead<FeeRecommendationsView>(chain, (network) => '/fees?network=' + network);
  }

  getChainMining$(chain: Exclude<ExplorerChain, 'bitcoin'>): Observable<MiningSummaryView> {
    return this.chainRead<MiningSummaryView>(chain, (network) => '/mining?network=' + network);
  }

  getChainMiningPools$(chain: Exclude<ExplorerChain, 'bitcoin'>, window = '1w'): Observable<MiningPoolsView> {
    return this.chainRead<MiningPoolsView>(chain, (network) => '/mining/pools?network=' + network + '&window=' + encodeURIComponent(window));
  }

  getChainChartSeries$(chain: Exclude<ExplorerChain, 'bitcoin'>, seriesId: string, range = '1w'): Observable<ChartSeriesView> {
    return this.chainRead<ChartSeriesView>(chain, (network) => '/charts/' + encodeURIComponent(seriesId)
      + '?network=' + network + '&range=' + encodeURIComponent(range));
  }

  getChainTransaction$(chain: Exclude<ExplorerChain, 'bitcoin'>, txid: string): Observable<ChainExplorerPayload> {
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/tx/' + encodeURIComponent(txid) + '?network=' + network);
  }

  getChainBlock$(chain: Exclude<ExplorerChain, 'bitcoin'>, reference: string, limit = 100, offset = 0): Observable<ChainExplorerPayload> {
    const paging = chain === 'dogecoin'
      ? '&page=' + (Math.floor(offset / limit) + 1) + '&limit=' + limit
      : '&limit=' + limit + '&offset=' + offset;
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/block/' + encodeURIComponent(reference) + '?network=' + network + paging);
  }

  getChainAddress$(chain: Exclude<ExplorerChain, 'bitcoin'>, address: string, limit = 100, offset = 0): Observable<ChainExplorerPayload> {
    const paging = chain === 'dogecoin'
      ? '&page=' + (Math.floor(offset / limit) + 1) + '&limit=' + limit
      : '&limit=' + limit + '&offset=' + offset;
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/address/' + encodeURIComponent(address) + '?network=' + network + paging);
  }

  /**
   * The address asset-holdings view for a chain: every paginated unspent
   * output with its attached protocol assets, address-level balances, and
   * exact aggregates. Served beside the base address view so a failure here
   * degrades the asset sections without taking the address page down.
   */
  getChainAddressHoldings$(chain: Exclude<ExplorerChain, 'bitcoin'>, address: string, limit = 50, offset = 0): Observable<ChainExplorerPayload> {
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/address/' + encodeURIComponent(address) + '/holdings?network=' + network
      + '&limit=' + limit + '&offset=' + offset);
  }

  /** The Bitcoin address asset-holdings view from the universe overlay. */
  getAddressHoldings$(address: string, limit = 100, offset = 0): Observable<ChainExplorerPayload> {
    return this.scopedRequest<ChainExplorerPayload>(
      this.apiBaseUrl + '/api/v1/universe/addresses/' + encodeURIComponent(address) + '/holdings?limit=' + limit + '&offset=' + offset
    );
  }

  getChainOutpoint$(chain: Exclude<ExplorerChain, 'bitcoin'>, txid: string, vout: string): Observable<ChainExplorerPayload> {
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/outpoint/' + encodeURIComponent(txid) + '/' + encodeURIComponent(vout)
      + '?network=' + network);
  }

  getChainProtocols$(chain: Exclude<ExplorerChain, 'bitcoin'>): Observable<ChainExplorerPayload> {
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/protocols?network=' + network);
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-011] | OV-F006 / D-FE-011 | C-FE-ZRC20-CATALOG-PAGE.
   * Verified: Zcash protocol-list URLs omit offset even when the caller supplies
   * 100; the owning indexer handleTokenList supports offset/limit and returns
   * total/offset. MultichainExplorerComponent also always calls with offset=0.
   * This prevents browsing beyond the first ZRC20 catalogue page; no working
   * protocol-list pager is claimed. Source: index-zcash-metaprotocols pinned in
   * overlay-authority-sources, src/api/server.mjs handleTokenList; WP-OV-006.
   * 1. After the owning controller/client accepts a bounded nonnegative offset,
   *    send it for zcash/zrc20 and preserve the selected ruleset. Keep existing
   *    chain/protocol-specific cursor contracts separate; do not coerce opaque
   *    cursors into numbers or add unsupported filters.
   * 2. Validate page limit/offset/total and checkpoint context; forward exact
   *    paging data to the component. A malformed or failed continuation stays
   *    an error with retry, never a reused first page or a terminal empty list.
   * 3. Extend universe-api.service.spec.ts for distinct page-one/page-two URLs,
   *    ruleset preservation, invalid bounds and correct chain network. Extend
   *    multichain/ruleset tests as specified at pageRequest$. Run npm test --
   *    --maxWorkers=2 src/app/universe/universe-api.service.spec.ts
   *    src/app/universe/multichain-explorer.
   * Acceptance: >100 known indexed testnet tokens can all be reached without
   *    duplication, including direct page-two navigation and refresh; justify
   *    Zcash testnet because Bitcoin Signet is not this chain's test network.
   * Dependency: WP-OV-006 end-to-end paging; no migration. Roll back deployment
   *    coherently if DTOs differ, preserving the previous page and its evidence.
   */
  getChainProtocolList$(chain: Exclude<ExplorerChain, 'bitcoin'>, protocol: string, limit = 100, offset = 0, ruleset?: string): Observable<ChainExplorerPayload> {
    const path = this.protocolPath(chain, protocol);
    let paging = '&limit=' + limit;
    if (chain === 'dogecoin' && protocol !== 'doge-tap') {
      paging += '&cursor=' + offset;
    } else if (chain === 'dogecoin' || (chain === 'zcash' && protocol === 'zrc20')) {
      paging += '&offset=' + offset;
    }
    if (ruleset) {paging += '&ruleset=' + encodeURIComponent(ruleset);}
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/protocols/' + path + '?network=' + network + paging);
  }

  getChainProtocolDetail$(chain: Exclude<ExplorerChain, 'bitcoin'>, protocol: string, reference: string, ruleset?: string): Observable<ChainExplorerPayload> {
    const path = this.protocolPath(chain, protocol);
    const extra = ruleset ? '&ruleset=' + encodeURIComponent(ruleset) : '';
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/protocols/' + path + '/' + encodeURIComponent(reference) + '?network=' + network + extra);
  }

  getChainProtocolSection$(chain: 'dogecoin', protocol: string, reference: string, section: 'holders' | 'events', limit = 100, offset = 0): Observable<ChainExplorerPayload> {
    const path = this.protocolPath(chain, protocol);
    const paging = protocol === 'drc20'
      ? '&cursor=' + offset
      : '&offset=' + offset;
    return this.chainRead<ChainExplorerPayload>(chain, (network) => '/protocols/' + path + '/' + encodeURIComponent(reference) + '/' + section
      + '?network=' + network + '&limit=' + limit + paging);
  }


  /**
   * Clusters in this node mempool, highest fee rate first.
   *
   * The response carries the age of the snapshot it was built from, so a
   * caller renders how old the answer is rather than implying it is live.
   */
  getMempoolClusters$(offset = 0, limit = 50, minTxCount = 1): Observable<ClusterListResponse> {
    return this.httpClient.get<ClusterListResponse>(
      this.backendBase + '/api/v1/mempool/clusters?offset=' + offset + '&limit=' + limit
        + '&minTxCount=' + minTxCount
    );
  }

  /** One cluster in full, addressed by its id or by any member txid. */
  getMempoolCluster$(reference: string): Observable<ClusterResponse> {
    return this.httpClient.get<ClusterResponse>(
      this.backendBase + '/api/v1/mempool/clusters/' + encodeURIComponent(reference)
    );
  }

  /** The mempool wide fee rate diagram, with the naive curve beside it. */
  getMempoolFeerateDiagram$(): Observable<DiagramResponse> {
    return this.httpClient.get<DiagramResponse>(
      this.backendBase + '/api/v1/mempool/feerate-diagram'
    );
  }

  /** The package around one unconfirmed transaction. */
  getMempoolPackage$(txid: string): Observable<ClusterResponse> {
    return this.httpClient.get<ClusterResponse>(
      this.backendBase + '/api/v1/mempool/packages/' + encodeURIComponent(txid)
    );
  }

  /**
   * Asks the node what it would do with a package, without sending it.
   *
   * The answer depends on the mempool at this instant, so it is cached on
   * neither side. A cached verdict on a replacement is a verdict about a
   * conflict that may already be gone.
   */
  simulatePackage$(rawTxs: string[]): Observable<PackageSimulation> {
    return this.httpClient.post<PackageSimulation>(
      this.backendBase + '/api/v1/mempool/simulate',
      { rawTxs },
    );
  }

  /**
   * What it would cost to make an unconfirmed transaction confirm sooner.
   *
   * The target rate is required by the server rather than defaulted, so a
   * plan is always a plan for a rate the caller actually asked for.
   */
  getBumpPlan$(txid: string, targetFeerate: number): Observable<BumpPlan> {
    return this.httpClient.get<BumpPlan>(
      this.backendBase + '/api/v1/mempool/bump/' + encodeURIComponent(txid)
        + '?targetFeerate=' + encodeURIComponent(String(targetFeerate)),
    );
  }

  /** What this node is, section by section, each with its own state. */
  getNodeOverview$(): Observable<NodeOverview> {
    return this.httpClient.get<NodeOverview>(this.backendBase + '/api/v1/node/overview');
  }

  /** The only node methods the console will call. */
  getRpcCatalog$(): Observable<RpcCatalog> {
    return this.httpClient.get<RpcCatalog>(this.backendBase + '/api/v1/node/rpc/catalog');
  }

  /**
   * Calls one allowlisted node method.
   *
   * The method name goes in the body rather than the path, so no part of a
   * URL is ever interpolated into a call, and the server matches it against
   * its allowlist before anything else happens.
   */
  callNodeRpc$(method: string, args: unknown[]): Observable<RpcResult> {
    // Executing a method spends the node's RPC budget, so the route needs an
    // owner key with the node:rpc scope; the catalog and overview stay public.
    return this.httpClient.post<RpcResult>(
      this.backendBase + '/api/v1/node/rpc',
      { method, args },
      { headers: this.ownerKey.headers() },
    );
  }

  private protocolPath(chain: Exclude<ExplorerChain, 'bitcoin'>, protocol: string): string {
    const allowed = chain === 'dogecoin'
      ? ['doginals', 'drc20', 'doge-tap', 'dunes']
      : ['zerdinals', 'zrunes', 'zrc20'];
    if (!allowed.includes(protocol)) {throw new Error('unsupported-chain-protocol');}
    return protocol;
  }

  /** One protocol's validated standing objects, with explicit dependency and failure states. */
  getProtocolObjects$(protocolId: string, cursor?: string, limit = 25, chain = 'bitcoin'): Observable<ExplorerProtocolObjectsPage> {
    let query = '?limit=' + Math.min(Math.max(1, Math.floor(limit)), 200);
    if (cursor) {query += '&cursor=' + encodeURIComponent(cursor);}
    return this.scopedRequest<unknown>(
      this.apiBaseUrl + '/api/v1/universe/protocols/' + encodeURIComponent(protocolId) + '/objects' + query,
      undefined, chain, (error, network) => this.protocolFailure(error, 'objects', protocolId, network, chain),
    ).pipe(map((page) => readProtocolPage('objects', page, protocolId)));
  }


  // ---------------------------------------------------------------------------
  // Product Verticals API Methods
  // ---------------------------------------------------------------------------

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-007 / WP-BE-007 | C-FE-OFFERED-FRACTAL.
   * The Fractal/CAT20 pages still call this family; the pinned backend service
   * methods return unavailable unconditionally. This is incomplete offered scope,
   * not live acceptance or a reason to delete its route.
   * 1. Complete backend WP-BE-007 first, then align getFractalTip/Mempool/Block/Tx
   *    and getCat20Tokens/Token/Holders with its pinned DTOs, explicit configured
   *    Fractal network, pagination, errors and exact quantities.
   * 2. Update fractal-dashboard.component.ts and cat20-center.component.ts to
   *    clear stale context, preserve independent partial panels and distinguish
   *    indexing/empty/error outcomes. Verify block height-versus-hash contract.
   * 3. Extend fractal/fractal.component.spec.ts and universe-api.service.spec.ts;
   *    npm test -- --maxWorkers=2 src/app/universe/fractal. Require real indexed
   *    supported-Fractal-testnet reads and complete list/detail/holder navigation,
   *    then offline mainnet configuration checks. Signet cannot replace this chain.
   * Sources/prerequisites: backend WP-BE-007 and frontend-research-register.json.
   * Rollback restores matching client/server DTOs without deleting authority state;
   *    unavailable responses remain honest until the real integration passes.
   */
  private fractalRead<T>(path: string, schema: string): Observable<T> {
    return defer(() => {
      requireFractal(this.chainNetwork('fractal') === 'testnet', 'Only the explicitly configured Fractal testnet source is supported.');
      const profile = fractalProfile(this.stateService.env.FRACTAL_SOURCE_PROFILE);
      return this.httpClient.get<T>(this.apiBaseUrl + '/api/v1/fractal/' + path + (path.includes('?') ? '&' : '?') + 'network=testnet', {headers: {'Cache-Control': 'no-store'}})
        .pipe(timeout(15_000), map(data => validateFractalRead(data, schema, profile)));
    });
  }
  private catPageQuery(request: Cat20PageRequest): string {
    const limit = request.limit ?? 50;
    requireFractal(Number.isInteger(limit) && limit >= 1 && limit <= 500 && (request.cursor === undefined || (typeof request.cursor === 'string' && request.cursor.length > 0 && request.cursor.length <= 4096)), 'Invalid CAT-20 page request.');
    return '?limit=' + limit + (request.cursor === undefined ? '' : '&cursor=' + encodeURIComponent(request.cursor));
  }
  getFractalTip$(): Observable<FractalTip> { return this.fractalRead('tip', 'fractal-tip-v1'); }
  getFractalMempool$(): Observable<FractalMempoolOverview> { return this.fractalRead('mempool', 'fractal-mempool-v1'); }
  getFractalBlock$(hash: string): Observable<FractalBlockSummary> {
    return defer(() => { requireFractal(/^[0-9a-f]{64}$/.test(hash), 'Invalid Fractal block hash.'); return this.fractalRead<FractalBlockSummary>('block/' + hash, 'fractal-block-v1').pipe(map(block => {requireFractal(block.hash === hash, 'The returned Fractal block differs from the requested hash.');return block;})); });
  }
  getFractalTx$(txid: string): Observable<FractalTransactionView> {
    return defer(() => { requireFractal(/^[0-9a-f]{64}$/.test(txid), 'Invalid Fractal transaction ID.'); return this.fractalRead<FractalTransactionView>('tx/' + txid, 'fractal-transaction-v1').pipe(map(tx => {requireFractal(tx.txid === txid);return tx;})); });
  }
  getCat20Tokens$(request: Cat20PageRequest = {}): Observable<Cat20Page<Cat20Token>> {
    return defer(() => this.fractalRead<Cat20Page<Cat20Token>>('cat20/tokens' + this.catPageQuery(request), 'cat20-page-v1').pipe(map(page=>{requireFractal(page.items.every(item=>'tokenId' in item));return page;})));
  }
  getCat20Token$(tokenId: string): Observable<Cat20TokenDetail> {
    return defer(() => {requireCatTokenId(tokenId);return this.fractalRead<Cat20TokenDetail>('cat20/tokens/' + encodeURIComponent(tokenId), 'cat20-token-v1').pipe(map(token=>{requireFractal(token.tokenId===tokenId);return token;}));});
  }
  getCat20Holders$(tokenId: string, request: Cat20PageRequest = {}): Observable<Cat20Page<Cat20Holder>> {
    return defer(() => {requireCatTokenId(tokenId);return this.fractalRead<Cat20Page<Cat20Holder>>('cat20/tokens/' + encodeURIComponent(tokenId) + '/holders' + this.catPageQuery(request), 'cat20-page-v1').pipe(map(page=>{requireFractal(page.items.every(item=>'ownerPubKeyHash' in item));return page;}));});
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-014 / WP-BE-014 | C-FE-OFFERED-ZCASH-PRIVACY.
   * Summary/pool service methods are unfinished and the upgrade catalogue is
   * stale per WP-BE-014. The privacy page still consumes all three methods here.
   * 1. Complete WP-BE-014 using pinned Zcash node/ZIP contracts, then bind this
   *    family to explicit configured Zcash network and validate each response.
   * 2. Update zcash-privacy.component.ts for current pool/upgrade state, retaining
   *    missing observations and private local scanner outcomes independently.
   * 3. Add proposed zcash-privacy.component.spec.ts and extend API tests; npm test
   *    -- --maxWorkers=2 src/app/universe/zcash-privacy. Acceptance is authoritative
   *    Zcash testnet readback plus offline mainnet activation-height checks; no
   *    viewing key should enter logs or server requests. This chain has no Signet.
   * References, dependency and rollback: WP-BE-014 plus this package's Fractal
   *    anchor; preserve local scanner data and never invent unknown pool totals.
   */
  getZcashPrivacySummary$(): Observable<ZcashPrivacySummary> {
    return this.chainRead<ZcashPrivacySummary>('zcash', network => '/privacy/summary?network=' + network);
  }

  getZcashPrivacyHistory$(): Observable<import('./zcash-privacy/zcash-history-view').ZcashPoolHistory> {
    return this.chainRead<import('./zcash-privacy/zcash-history-view').ZcashPoolHistory>('zcash', network => '/privacy/history?network=' + network);
  }

  getZcashPools$(): Observable<{ pools: ZcashValuePool[]; total: number }> {
    return this.chainRead<{ pools: ZcashValuePool[]; total: number }>('zcash', network => '/privacy/pools?network=' + network);
  }

  getZcashUpgrades$(): Observable<{ upgrades: ZcashNetworkUpgrade[]; total: number }> {
    return this.chainRead<{ upgrades: ZcashNetworkUpgrade[]; total: number }>('zcash', network => '/privacy/upgrades?network=' + network);
  }

  getLiquidNode$(network: string): Observable<import('./liquid-observatory/liquid-node-view').LiquidNodeView> {
    return defer(()=>{
      requireLiquid(['liquidv1','liquidtestnet','elementsregtest'].includes(network),'Unsupported Elements network.');
      liquidProfile(this.stateService.env.LIQUID_SOURCE_PROFILES ?? {},network as LiquidNetwork);
      return this.httpClient.get<import('./liquid-observatory/liquid-node-view').LiquidNodeView>(this.apiBaseUrl+'/api/v1/liquid/observatory/node?network='+network,{headers:{'Cache-Control':'no-store'}}).pipe(timeout(20_000),map(node=>{
        requireLiquid(node?.network===network && Number.isSafeInteger(node.blockHeight) && node.blockHeight>=0 && /^[0-9a-f]{64}$/.test(node.blockHash) && typeof node.initialBlockDownload==='boolean' && node.source==='owned-elements-rpc' && node.scope==='checkpoint-and-policy-only' && [node.signblockScript,node.fedpegScript,node.fedpegProgram].every(s=>typeof s==='string'&&/^(?:[0-9a-f]{2})*$/.test(s)&&s.length<=20000) && node.reserveSats===null && node.activeAssetCount===null && node.signersOnline===null,'The independent node read does not match the selected checkpoint-only contract.');return node;
      }));
    });
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-010 / WP-BE-010 | C-FE-OFFERED-LIQUID.
   * Existing Liquid node/unblinding tools do not implement the still-unavailable
   * summary/assets/asset/pegs/federation family used by liquid-observatory.component.
   * 1. Complete WP-BE-010 authorities, then align all five clients to its explicit
   *    Liquid network, exact asset amounts, cursor and federation/peg contracts.
   * 2. Preserve independent panel state so unavailable registry/peg evidence does
   *    not erase valid node/proof results or become a zero count.
   * 3. Extend liquid-observatory.component.spec.ts and API tests; npm test --
   *    --maxWorkers=2 src/app/universe/liquid-observatory. Require Liquid testnet
   *    asset/detail/peg/federation readback; test blinded/private inputs locally
   *    without sending keys. Mainnet parameter differences get offline checks.
   * Dependency/references: WP-BE-010 and frontend-research-register.json. Rollback
   *    preserves local proof work and source state; no placeholder success data.
   */
  private liquidRead<T>(network: LiquidNetwork, path: string, kind: string, offset=0, limit=50, cursor?: LiquidObservatoryCoverage['cursor']): Observable<T> {
    return defer(() => {
      const expected=liquidProfile(this.stateService.env.LIQUID_SOURCE_PROFILES ?? {},network);
      requireLiquid(Number.isSafeInteger(offset) && offset>=0 && offset<=100000 && Number.isSafeInteger(limit) && limit>=1 && limit<=100);
      const url=this.apiBaseUrl+'/api/v1/liquid/observatory/'+path+'?network='+network+(['assets','pegs'].includes(kind)?'&offset='+offset+'&limit='+limit:'');
      const options={headers:{'Cache-Control':'no-store'}};
      const request=cursor?this.httpClient.post<T>(url,{height:cursor.height,blockHash:cursor.blockHash},options):this.httpClient.get<T>(url,options);
      return request.pipe(timeout(20_000),map(data=>validateLiquidRead(data,kind,expected,offset,limit)));
    });
  }
  getLiquidObservatorySummary$(network: LiquidNetwork='liquidv1'): Observable<LiquidObservatorySummary> { return this.liquidRead(network,'summary','summary'); }
  getLiquidAssets$(network: LiquidNetwork='liquidv1',offset=0,limit=50): Observable<LiquidAssetPage> { return this.liquidRead(network,'assets','assets',offset,limit); }
  getLiquidAsset$(assetId:string,network: LiquidNetwork='liquidv1'): Observable<LiquidAssetRecord> { return defer(()=>{ requireLiquid(/^[0-9a-f]{64}$/.test(assetId));return this.liquidRead<LiquidAssetRecord>(network,'assets/'+assetId,'asset').pipe(map(asset=>{requireLiquid(asset.assetId===assetId);return asset;})); }); }
  getLiquidPegs$(network: LiquidNetwork='liquidv1',offset=0,limit=50): Observable<LiquidPegPage> { return this.liquidRead(network,'pegs','pegs',offset,limit); }
  getLiquidFederation$(network: LiquidNetwork='liquidv1'): Observable<LiquidFederationEpoch> { return this.liquidRead(network,'federation','federation'); }
  getLiquidProjection$(network: LiquidNetwork): Observable<LiquidObservatoryCoverage> { return this.liquidRead(network,'projection','projection'); }
  advanceLiquidProjection$(network: LiquidNetwork,cursor: LiquidObservatoryCoverage['cursor']): Observable<LiquidObservatoryCoverage> {
    return defer(()=>{requireLiquid(Number.isSafeInteger(cursor.height)&&cursor.height>=-1 && (cursor.height===-1?cursor.blockHash===null:/^[0-9a-f]{64}$/.test(cursor.blockHash ?? '')));return this.liquidRead<LiquidObservatoryCoverage>(network,'projection/advance','projection',0,50,cursor);});
  }

  getDataCatalog$(): Observable<{ datasets: DatasetManifest[]; streams: StreamManifest[]; mcpTools: McpToolDeclaration[] }> {
    return this.httpClient.get<{ datasets: DatasetManifest[]; streams: StreamManifest[]; mcpTools: McpToolDeclaration[] }>(
      this.backendBase + '/api/v1/data/catalog'
    );
  }

  executeDataQuery$(query: any): Observable<QueryResult> {
    return this.httpClient.post<QueryResult>(
      this.backendBase + '/api/v1/data/query',
      query
    );
  }

  getObserverNodes$(): Observable<{ nodes: ObserverNode[]; total: number }> {
    return this.httpClient.get<{ nodes: ObserverNode[]; total: number }>(
      this.backendBase + '/api/v1/network/nodes'
    );
  }

  getPropagationObservation$(txid?: string): Observable<PropagationObservation> {
    const path = txid
      ? '/api/v1/network/propagation/' + encodeURIComponent(txid)
      : '/api/v1/network/propagation';
    // Same partition as the nodes and templates reads beside it: a Signet
    // reader was sent to the root backend for propagation alone.
    return this.httpClient.get<PropagationObservation>(this.backendBase + path);
  }

  getBlockTemplateComparison$(): Observable<BlockTemplateComparison> {
    return this.httpClient.get<BlockTemplateComparison>(
      this.backendBase + '/api/v1/network/templates'
    );
  }

  getTaprootAssets$(): Observable<{ assets: TaprootAssetItem[]; total: number }> {
    return this.httpClient.get<{ assets: TaprootAssetItem[]; total: number }>(
      this.backendBase + '/api/v1/taproot-assets/assets'
    );
  }

  verifyTaprootProof$(assetId: string, proofData: string): Observable<any> {
    return this.httpClient.post(this.backendBase + '/api/v1/taproot-assets/proof/verify', { assetId, proofData });
  }

  getTaprootAsset$(assetId: string): Observable<TaprootAssetItem> {
    return this.httpClient.get<TaprootAssetItem>(
      this.backendBase + '/api/v1/taproot-assets/assets/' + encodeURIComponent(assetId)
    );
  }

  getTaprootAssetGroups$(): Observable<{ groups: TaprootAssetGroup[]; total: number }> {
    return this.httpClient.get<{ groups: TaprootAssetGroup[]; total: number }>(
      this.backendBase + '/api/v1/taproot-assets/groups'
    );
  }

  decodeBolt12Offer$(offer: string): Observable<import('./taproot-assets/bolt12-decoded-offer').Bolt12DecodedOffer> {
    return this.httpClient.post<import('./taproot-assets/bolt12-decoded-offer').Bolt12DecodedOffer>(this.backendBase + '/api/v1/lightning/offers/decode', {offer, network:this.network || 'mainnet'});
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-013 / WP-BE-013 | C-FE-OFFERED-BOLT12-LIST.
   * Real local offer decoding does not complete the offered list route: the
   * backend listing still returns unavailable. 1. Complete WP-BE-013's owned
   *    offer source, then validate its network, list pagination and offer state.
   * 2. Keep LightningStandardsComponent decode and listing outcomes separate;
   *    never infer payment/settlement from decoding or a list row.
   * 3. Extend lightning-standards.component.spec.ts and universe-api.service.spec.ts;
   *    npm test -- --maxWorkers=2 src/app/universe/taproot-assets. Accept real
   *    supported test-network listing/readback; retain BOLT12 parser regressions.
   * References/prerequisite: WP-BE-013. Rollback keeps actual offers and keys at
   *    their authority and restores a compatible DTO without synthetic rows.
   */
  getBolt12Offers$(limit = 20, cursor?: string): Observable<Bolt12OfferPage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50 || cursor !== undefined && (typeof cursor !== 'string' || !cursor.length || cursor.length > 2048)) {
      return throwError(() => new Error('Invalid bounded offer page request'));
    }
    return this.httpClient.get<Bolt12OfferPage>(
      this.backendBase + '/api/v1/lightning/offers?limit=' + limit + (cursor === undefined ? '' : '&cursor=' + encodeURIComponent(cursor)),
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  getLightningRfq$(): Observable<{ quotes: LightningRfqQuote[]; total: number }> {
    return this.httpClient.get<{ quotes: LightningRfqQuote[]; total: number }>(
      this.backendBase + '/api/v1/lightning/rfq'
    );
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-006 / WP-BE-006 | C-FE-OFFERED-ARK.
   * ArkDashboard calls operators/batches and ArkVtxoDetail calls vtxos; the
   * backend family is unconditionally unavailable at this baseline.
   * 1. Complete WP-BE-006 real operator/batch/VTXO sources before updating these
   *    four typed clients; require selected network and actual stable identifiers.
   * 2. Wire ark-dashboard and ark-vpack/ark-vtxo-detail to validated partial/read
   *    states while preserving V-PACK cryptographic/proof tools separately.
   * 3. Extend ark-dashboard.component.spec.ts, ark-vtxo-detail tests and API tests;
   *    npm test -- --maxWorkers=2 src/app/universe/ark src/app/universe/ark-vpack.
   *    Accept known Signet operator/batch/VTXO readback where the provider supports
   *    Signet; otherwise document its exact supported testnet and reason.
   * References/prerequisites/rollback: WP-BE-006 and this package's Fractal anchor.
   *    Retain provider state and backups; never replace missing evidence with zero.
   */
  getArkOperators$(): Observable<{ operators: ArkOperator[]; total: number }> {
    return defer(() => {
      const network = this.network;
      return this.httpClient.get<{operators: ArkOperator[]; total:number}>(this.backendBase + '/api/v1/ark/operators', {
        headers:{'Cache-Control':'no-store'},
      }).pipe(timeout(20000), map(data => {
        if (!Array.isArray(data?.operators) || data.operators.length > 100 || data.total !== data.operators.length) {throw Error('Malformed native Ark operator directory.');}
        data.operators.forEach(operator => readArkOperator(operator, network)); return data;
      }));
    });
  }

  getArkBatches$(window: ArkBatchWindow = {after: '0', limit: 10}): Observable<ArkBatchPage> {
    return defer(() => {
      const network = this.network;
      return this.httpClient.get<ArkBatchPage>(this.backendBase + '/api/v1/ark/batches', {
        params: {after: window.after, limit: String(window.limit), ...(window.before !== undefined ? {before: window.before} : {})},
        headers: {'Cache-Control': 'no-store'},
      }).pipe(timeout(20000), map(page => readArkBatchPage(page, network, window)));
    });
  }

  getArkBatch$(batchId: string): Observable<ArkBatch> {
    return defer(() => {
      const network = this.network;
      return this.httpClient.get<ArkBatch>(this.backendBase + '/api/v1/ark/batches/' + encodeURIComponent(batchId), {
        headers: {'Cache-Control': 'no-store'},
      }).pipe(timeout(20000), map(batch => {
        const observed = readArkBatch(batch, network);
        if (observed.batchId !== batchId) {throw Error('Ark batch detail belongs to a different requested round.');}
        return observed;
      }));
    });
  }

  verifyArkNativeProof$(proof: ArkNativeProofInput): Observable<ArkNativeProofVerdict> {
    return defer(() => {
      if (proof.network !== this.network) {return throwError(() => Error('Native proof does not match the selected Ark network.'));}
      return this.httpClient.post<ArkNativeProofVerdict>(this.backendBase + '/api/v1/ark/verify/native', proof,
        {headers: {'Cache-Control': 'no-store'}}).pipe(timeout(30000));
    });
  }

  getArkVtxo$(vtxoId: string): Observable<ArkVtxo> {
    return this.httpClient.get<ArkVtxo>(
      this.backendBase + '/api/v1/ark/vtxos/' + encodeURIComponent(vtxoId)
    );
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-011 / WP-BE-011 | C-FE-OFFERED-STRATUM.
   * StratumV2Component requests roles/templates/declarations from unfinished
   * backend methods. 1. Implement WP-BE-011 and its owned SV2 collector first;
   *    agree response version, network, freshness, template and declaration IDs.
   * 2. Validate each client response and retain independent unavailable states;
   *    never label configured software as observed mining/job activity.
   * 3. Extend stratum-v2.component.spec.ts/API tests; npm test -- --maxWorkers=2
   *    src/app/universe/stratum-v2. Accept a real supported Signet/testnet collector
   *    observation through API/UI with restart and stale-data handling.
   * Sources/prerequisite: WP-BE-011. Rollback preserves collector state and
   *    restores matching DTOs; production mining endpoints are not fault targets.
   */
  getStratumV2Page$(family: Sv2Family, cursor?: string): Observable<Sv2Page<any>> {
    return defer(() => {
      const configured = configuredSv2Profile(this.stateService.env.SV2_SOURCE_PROFILE);
      const params: Record<string,string> = {network:configured.profile.network,limit:'100'};
      if(cursor!==undefined) params.cursor=cursor;
      return this.httpClient.get<Sv2Page<any>>(this.backendBase+'/api/v1/stratum-v2/'+({roles:'network',templates:'templates',declarations:'declarations'} as const)[family], {params,headers:{'Cache-Control':'no-store'}}).pipe(timeout(20000),map(page=>validateSv2Page(page,configured,family)));
    });
  }
  getStratumV2Network$(): Observable<Sv2Page<StratumV2RoleStatus>> { return this.getStratumV2Page$('roles'); }
  getStratumV2Templates$(): Observable<Sv2Page<StratumV2Template>> { return this.getStratumV2Page$('templates'); }
  getStratumV2Declarations$(): Observable<Sv2Page<StratumV2JobDeclaration>> { return this.getStratumV2Page$('declarations'); }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-009 / WP-BE-009 | C-FE-OFFERED-L2.
   * L2Observatory still calls systems/challenges backed by unfinished methods;
   * system detail/reserve audit APIs remain part of the offered denominator.
   * 1. Complete WP-BE-009 pinned bridge adapters before wiring these DTOs.
   *    Preserve protocol-specific network/finality/challenge/reserve semantics.
   * 2. Update l2-observatory.component.ts for real typed results, cursors and
   *    distinct unavailable/empty/pending/disputed/resolved outcomes.
   * 3. Extend l2-observatory.component.spec.ts and API tests; npm test --
   *    --maxWorkers=2 src/app/universe/l2-observatory. Accept each supported
   *    bridge's justified test network with authoritative persisted readback;
   *    one bridge does not validate another. No invented deposit/trade workflow.
   * References/prerequisite: WP-BE-009. Rollback preserves bridge observations
   *    and uses compatible DTOs without asserting unobserved reserves/finality.
   */
  getL2Systems$(): Observable<{ systems: L2BridgeSystem[]; total: number }> {
    return this.httpClient.get<{ systems: L2BridgeSystem[]; total: number }>(
      this.backendBase + '/api/v1/l2/systems'
    );
  }

  getL2System$(systemId: string): Observable<L2BridgeSystem> {
    return this.httpClient.get<L2BridgeSystem>(
      this.backendBase + '/api/v1/l2/systems/' + encodeURIComponent(systemId)
    );
  }

  getL2Challenges$(systemId?: string): Observable<{ challenges: L2Challenge[]; total: number }> {
    const query = systemId ? '?systemId=' + encodeURIComponent(systemId) : '';
    return this.httpClient.get<{ challenges: L2Challenge[]; total: number }>(
      this.backendBase + '/api/v1/l2/challenges' + query
    );
  }

  getL2ReserveAudit$(systemId: string): Observable<L2ReserveAudit> {
    return this.httpClient.get<L2ReserveAudit>(
      this.backendBase + '/api/v1/l2/reserves/' + encodeURIComponent(systemId)
    );
  }

  getUtxoCheckpoints$(): Observable<{ checkpoints: UtxoCheckpoint[]; total: number }> {
    return this.httpClient.get<{ checkpoints: UtxoCheckpoint[]; total: number }>(
      this.backendBase + '/api/v1/utxo-set/checkpoints'
    );
  }

  getUtxoDistribution$(): Observable<{ valueCohorts: SupplyCohort[]; scriptTypes: ScriptTypeDistribution[] }> {
    return this.httpClient.get<{ valueCohorts: SupplyCohort[]; scriptTypes: ScriptTypeDistribution[] }>(
      this.backendBase + '/api/v1/utxo-set/distribution'
    );
  }

  getProtocolBearingUtxos$(): Observable<ProtocolBearingUtxos> {
    return this.httpClient.get<ProtocolBearingUtxos>(
      this.backendBase + '/api/v1/utxo-set/protocols'
    );
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-012 / WP-BE-012 | C-FE-OFFERED-UTREEXO.
   * UtxoSetComponent now reads this family through UtxoEvidenceService.watch$;
   * both paths still require WP-BE-012's actual protocol-UTXO/accumulator source.
   * 1. Complete that backend package, then align this legacy typed client and
   *    the active UtxoEvidenceService with one validated network/checkpoint DTO.
   * 2. Preserve independently available Core checkpoints; accumulator roots or
   *    complete protocol-UTXO coverage cannot be inferred from them.
   * 3. Extend utxo-set.component.spec.ts and API tests; npm test -- --maxWorkers=2
   *    src/app/universe/utxo-set. Accept actual supported Signet accumulator and
   *    protocol index readback with reorg/restart checks. References: WP-BE-012.
   * Rollback preserves index state and requires a compatible response contract.
   */
  getUtreexoRoots$(): Observable<UtreexoRootsView> {
    return this.httpClient.get<UtreexoRootsView>(
      this.backendBase + '/api/v1/utreexo/roots'
    );
  }

  /**
   * IMPLEMENTATION-HANDOFF [WP-FE-009] | BE-008 / WP-BE-008 | C-FE-OFFERED-WILDKIN.
   * Wildkin status, creatures list/detail and braid pages all remain wired to
   * backend methods that unconditionally report unavailable.
   * 1. Complete WP-BE-008 against the pinned Wildkin authority; bind these four
   *    clients to real entity/lineage/braid IDs, selected network and pagination.
   * 2. Update the three wildkin components together for actual lifecycle/read
   *    states, route changes and refresh; preserve unknown ownership/lineage.
   * 3. Extend wildkin.component.spec.ts and API tests; npm test -- --maxWorkers=2
   *    src/app/universe/wildkin. Accept known Signet or explicitly supported
   *    testnet records through status/list/detail/braid UI with authority readback.
   * Sources/prerequisite: WP-BE-008. Rollback preserves entity state and restores
   *    compatible views; missing integrations remain required implementation work.
   */
  getWildkinStatus$(): Observable<WildkinStatusSummary> {
    return this.httpClient.get<WildkinStatusSummary>(
      this.backendBase + '/api/v1/wildkin/status'
    );
  }

  getWildkinCreatures$(): Observable<{ creatures: WildkinCreature[]; total: number }> {
    return this.httpClient.get<{ creatures: WildkinCreature[]; total: number }>(
      this.backendBase + '/api/v1/wildkin/creatures'
    );
  }

  getWildkinCreature$(id: string): Observable<WildkinCreature> {
    return this.httpClient.get<WildkinCreature>(
      this.backendBase + '/api/v1/wildkin/creatures/' + encodeURIComponent(id)
    );
  }

  getWildkinBraids$(): Observable<{ braids: WildkinBraidCeremony[]; total: number }> {
    return this.httpClient.get<{ braids: WildkinBraidCeremony[]; total: number }>(
      this.backendBase + '/api/v1/wildkin/braids'
    );
  }

  getOutpointVerdict$(
    txid: string,
    vout: number,
    chain: ExplorerChain | string = 'bitcoin',
  ): Observable<OutpointVerdictDocument> {
    const network = this.chainNetwork(chain);
    const params = new URLSearchParams({ chain, network });
    return this.httpClient.get<unknown>(
      this.apiBaseUrl + '/api/v1/universe/outpoints/' + encodeURIComponent(txid) + '/' + encodeURIComponent(String(vout)) + '/verdict?' + params.toString(),
    ).pipe(
      switchMap((raw) => from(import('./receipt/receipt-normalizer')).pipe(
        map((mod) => mod.normalizeOutpointVerdict(raw, { txid, vout, chain, network })),
      )),
    );
  }

  getTransferReceipt$(
    txid: string,
    chain: ExplorerChain | string = 'bitcoin',
    options?: { sinceReplayKey?: string | null; onlyAuthorities?: readonly string[] | null },
  ): Observable<TransferReceiptDocument> {
    const network = this.chainNetwork(chain);
    const params = new URLSearchParams({ chain, network });
    if (options?.sinceReplayKey) {
      params.set('sinceReplayKey', options.sinceReplayKey);
    }
    if (options?.onlyAuthorities && options.onlyAuthorities.length > 0) {
      params.set('onlyAuthorities', [...new Set(options.onlyAuthorities)].join(','));
    }
    return this.httpClient.get<unknown>(
      this.apiBaseUrl + '/api/v1/universe/receipt/' + encodeURIComponent(txid) + '?' + params.toString(),
    ).pipe(
      switchMap((raw) => from(import('./receipt/receipt-normalizer')).pipe(
        map((mod) => mod.normalizeTransferReceipt(raw, { txid, chain, network })),
      )),
    );
  }

  getPoolFeePolicies$(window: '144' | '24h' | '7d' = '144'): Observable<PoolFeePolicyReport> {
    return this.httpClient.get<PoolFeePolicyReport>(
      this.backendBase + '/api/v1/mining/pool-fee-policies?window=' + encodeURIComponent(window),
    );
  }
}
