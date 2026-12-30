import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, Optional } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { BehaviorSubject, Observable, Subscription, catchError, combineLatest, map, of, shareReplay, startWith, switchMap, take, tap, throwError } from 'rxjs';
import { ChainNetworkUnavailableError } from '@app/universe/chain-network';
import { SeoService } from '@app/services/seo.service';
import { WebsocketService } from '@app/services/websocket.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { PulseEvent, PulseState, UniversePulseService } from '@app/universe/universe-pulse.service';
import { ProtocolCopy, protocolCopy } from '@app/universe/universe-protocol-copy';
import {
  ExplorerProtocolActivityPage,
  ExplorerProtocolDefinition,
  ProtocolsResponse,
  ExplorerProtocolObjectsPage,
  SourceEntry,
} from '@app/universe/universe.types';
import { shortenIdentifier } from '@app/universe/universe-evidence';
import { protocolCoverageView } from '../protocol-coverage';
import { protocolLogo } from '../protocol-badge/protocol-badge.component';
import { monogramFor } from '../protocol-strip/protocol-strip.component';
import {
  ProtocolAvailability,
  availabilityLabel,
  isLiveWhileSyncing,
  normalizeReleaseStatus,
  protocolAvailability,
  sourceForProtocol,
} from '@app/universe/protocol-availability';
import {
  ProtocolActivityRow,
  ProtocolObjectRow,
  activitySummary,
  objectsSummary,
  readActivityRows,
  readObjectRows,
} from '@app/universe/protocol-activity-view';

interface ProtocolActivityState {
  readonly kind: 'idle' | 'loading' | 'error' | 'loaded';
  readonly page?: ExplorerProtocolActivityPage;
  readonly rows?: readonly ProtocolActivityRow[];
  readonly summary?: string;
  readonly loadingMore?: boolean;
  readonly loadMoreError?: string;
}

interface ProtocolObjectsState {
  readonly kind: 'idle' | 'loading' | 'error' | 'loaded';
  readonly page?: ExplorerProtocolObjectsPage;
  readonly rows?: readonly ProtocolObjectRow[];
  readonly summary?: string;
  readonly loadingMore?: boolean;
  readonly loadMoreError?: string;
}

interface ProtocolDetailViewModel {
  readonly kind: 'loading' | 'ready' | 'missing' | 'error';
  readonly protocol?: ExplorerProtocolDefinition;
  readonly registry?: ProtocolsResponse;
  readonly network?: string;
  readonly copy?: ProtocolCopy;
  readonly source?: SourceEntry | null;
  /** null when the authority snapshot could not be read at all. */
  readonly sourcesByAuthority?: ReadonlyMap<string, SourceEntry> | null;
  /** What the authority can answer for right now; the primary label. */
  readonly availability?: ProtocolAvailability;
  /** True only when the authority behind this protocol can answer right now. */
  readonly live?: boolean;
  readonly onThisChain?: boolean;
  readonly pulse?: PulseState;
  readonly events?: readonly PulseEvent[];
  readonly pinned?: boolean;
}

/**
 * The outcome of resolving the route's protocol id against the registry.
 * A registry outage is its own outcome: it is never reported as a missing
 * protocol, and it is caught inside the attempt so the route stream that
 * carries the next navigation is never terminated by it.
 */
export type ProtocolResolution =
  | { readonly kind: 'loading' }
  | { readonly kind: 'registry-error' }
  | { readonly kind: 'missing' }
  | {
    readonly kind: 'found';
    readonly protocol: ExplorerProtocolDefinition;
    readonly registry?: ProtocolsResponse;
    readonly network?: string;
    /**
     * Whether this explorer serves the protocol's chain under a valid network
     * scope. Derived from the scope the protocol resolved under, never from
     * a chain literal: Fractal, Dogecoin and Zcash rows resolve through their
     * own chain-scoped registry read.
     */
    readonly served: boolean;
  };

/**
 * One protocol, explained and evidenced.
 *
 * The page has to be equally clear when a protocol is fully supported and when
 * it is not. A registry entry with no running authority is described as
 * exactly that, and never dressed up as live coverage.
 */
@Component({
  selector: 'app-protocol-detail',
  templateUrl: './protocol-detail.component.html',
  styleUrls: ['./protocol-detail.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolDetailComponent implements OnInit, OnDestroy {
  vm$: Observable<ProtocolDetailViewModel>;
  readonly shorten = shortenIdentifier;
  readonly notConfiguredLabel = $localize`:@@universe.detail.authority-none:Not configured here`;

  readonly activity$ = new BehaviorSubject<ProtocolActivityState>({ kind: 'idle' });
  private activityCursor: string | null = null;
  private activityPages: ExplorerProtocolActivityPage[] = [];
  private activitySubscription?: Subscription;

  readonly objects$ = new BehaviorSubject<ProtocolObjectsState>({ kind: 'idle' });
  private objectCursor: string | null = null;
  private objectPages: ExplorerProtocolObjectsPage[] = [];
  private objectSubscription?: Subscription;
  private protocolChain = 'bitcoin';
  /** Re-reads the registry for the current route after a registry failure. */
  private readonly registryRetry$ = new BehaviorSubject<number>(0);

  constructor(
    private route: ActivatedRoute,
    private api: UniverseApiService,
    private pulse: UniversePulseService,
    private local: UniverseLocalService,
    private seo: SeoService,
    @Optional() private websocketService?: WebsocketService,
  ) {}

  ngOnInit(): void {
    // The server sends new transactions only to pages that ask for them. Without
    // this the live box stopped at the ten it starts with.
    this.websocketService?.want(['blocks', 'stats', 'mempool-blocks']);
    this.pulse.start();

    // The protocol resolves once per navigation, and again per Retry click
    // after a registry failure. Title and history are recorded there, not in
    // the live stream below, so a ticking pulse never re-runs a page-level
    // side effect. Each resolution attempt is cancelled by the next one, so a
    // late registry answer cannot paint a protocol the route has left; the
    // registry re-emits on a network switch, which reaches the same path.
    const protocol$ = combineLatest([this.route.paramMap, this.registryRetry$]).pipe(
      switchMap(([params]) => {
        const id = (params.get('id') || '').toLowerCase();
        return this.api.getProtocols$().pipe(
          switchMap((registry): Observable<ProtocolResolution> => {
            const protocol = findProtocol(registry.protocols || [], id);
            if (!protocol) {return of({ kind: 'missing' });}
            if (protocol.chain === 'bitcoin') {
              return of<ProtocolResolution>({ kind: 'found', protocol, registry, network: this.api.network, served: true });
            }
            // Resolve the roster first, then qualify only this chain's configured scope.
            return this.api.getProtocols$({ chain: protocol.chain }).pipe(
              map(scoped => {
                const selected = findProtocol(scoped.protocols || [], id);
                return selected && selected.chain === protocol.chain
                  ? { kind: 'found', protocol: selected, registry: scoped, network: this.api.chainNetwork(protocol.chain), served: true } as ProtocolResolution
                  : { kind: 'missing' } as ProtocolResolution;
              }),
              // A chain this deployment has no valid network for is listed, not
              // served: keep the roster row and say so instead of a registry error.
              catchError((error) => error instanceof ChainNetworkUnavailableError
                ? of<ProtocolResolution>({ kind: 'found', protocol, registry, served: false })
                : throwError(() => error)),
            );
          }),
          catchError(() => of<ProtocolResolution>({ kind: 'registry-error' })),
          startWith<ProtocolResolution>({ kind: 'loading' }),
        );
      }),
      tap((resolution) => {
        // Whatever the outcome, reads for the previous protocol or network
        // are cancelled so they cannot land on this one.
        this.activitySubscription?.unsubscribe();
        this.objectSubscription?.unsubscribe();
        if (resolution.kind !== 'found') {
          const state = resolution.kind === 'loading' ? 'loading' : 'idle';
          this.activity$.next({ kind: state });
          this.objects$.next({ kind: state });
          return;
        }
        const protocol = resolution.protocol;
        this.protocolChain = protocol.chain;
        this.seo.setTitle(protocol.displayName);
        this.local.recordVisit({
          kind: 'protocol',
          value: protocol.id,
          path: `/protocols/${protocol.id}`,
          label: protocol.displayName,
        });
        if (this.api.assetReadsEnabled?.() === false) {
          this.activity$.next({ kind: 'idle' });
          this.objects$.next({ kind: 'idle' });
          return;
        }
        // Ask only for the lists this protocol has; the others answer 404.
        if (declaresRead(protocol, 'activity')) {this.loadActivity(protocol.id);} else {this.activity$.next({ kind: 'idle' });}
        if (declaresRead(protocol, 'objects')) {this.loadObjects(protocol.id);} else {this.objects$.next({ kind: 'idle' });}
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.vm$ = protocol$.pipe(
      switchMap((resolution) => {
        if (resolution.kind === 'loading') {
          return of<ProtocolDetailViewModel>({ kind: 'loading' });
        }
        if (resolution.kind === 'registry-error') {
          return of<ProtocolDetailViewModel>({ kind: 'error' });
        }
        if (resolution.kind === 'missing') {
          return of<ProtocolDetailViewModel>({ kind: 'missing' });
        }
        const protocol = resolution.protocol;
        return combineLatest([
          this.api.getSources$(protocol.chain).pipe(
            map((response): ReadonlyMap<string, SourceEntry> | null =>
              Array.isArray(response?.sources)
                ? new Map(response.sources.map((entry) => [entry.authorityId, entry]))
                : null),
            // A snapshot that could not be read leaves availability unknown;
            // it is not an empty snapshot, which would read as unconfigured.
            catchError(() => of(null)),
          ),
          this.pulse.state$,
          this.local.preferences$,
        ]).pipe(
          map(([sourcesByAuthority, pulse, preferences]): ProtocolDetailViewModel => {
            const availability = protocolAvailability(protocol, sourcesByAuthority);
            return {
              kind: 'ready',
              protocol,
              registry: resolution.registry,
              network: resolution.network,
              copy: protocolCopy(protocol.id, protocol.family),
              source: sourceForProtocol(protocol, sourcesByAuthority),
              sourcesByAuthority,
              availability,
              live: availability === 'available',
              onThisChain: resolution.served,
              pulse,
              events: pulse.recent.filter((event) => event.protocolIds.includes(protocol.id)),
              pinned: preferences.pinnedProtocols.includes(protocol.id),
            };
          }),
          catchError(() => of<ProtocolDetailViewModel>({ kind: 'error' })),
        );
      }),
    );
  }

  /** Re-reads the registry for the current route, cancelling any attempt in flight. */
  retryRegistry(): void {
    this.registryRetry$.next(this.registryRetry$.value + 1);
  }

  ngOnDestroy(): void {
    this.activitySubscription?.unsubscribe();
    this.objectSubscription?.unsubscribe();
    this.pulse.stop();
  }

  /**
   * Reads the protocol's authority feed, first page. Every terminal state
   * resolves to a page the template can state truthfully; transport and
   * invalid document failures land here as an error with an explicit retry.
   */
  /**
   * IMPLEMENTATION-HANDOFF [FE-READS-02] | activity/objects operation rows.
   * Verified: every resolved ID attempts both activity and objects; implemented
   * routes vary by descriptor, and Ordex declares only registry. Source-contract
   * descriptors are inventory, not proof of a working read or complete history.
   * Prerequisites: authoritative per-protocol read adapters and BE acceptance.
   * 1. Reconcile each readOperationDescriptor with its actual detail/chain/asset
   *    consumer. Preserve specialized Ordinals, Runes and other-chain views.
   * 2. When adding a missing reader, wire its typed client and owning route;
   *    use descriptors to select supported sections while retaining explicit
   *    unavailable/not-implemented feedback for required but unfinished readers.
   * 3. Keep page cursors, cancellation and retry scoped to protocol, chain and
   *    network. Test first-page, next-page failure/retry, duplicate/reorg events,
   *    refresh and navigation during in-flight requests against owned authorities.
   * 4. Extend protocol-detail.component.spec.ts and universe-protocol-contract.spec.ts;
   *    run their frontend npm test paths. End-to-end acceptance must assert
   *    nonempty known fixtures, persisted authority readback and usable links on
   *    Signet or justified supported Testnet, not only valid empty JSON.
   * Source references: pinned PROTOCOL-COVERAGE.json and backend read descriptors.
   * No invented mint/trade paths; inventory actual offered journeys separately.
   */
  loadActivity(protocolId: string): void {
    this.activitySubscription?.unsubscribe();
    this.activityPages = [];
    this.activityCursor = null;
    this.activity$.next({ kind: 'loading' });
    this.activitySubscription = this.api.getProtocolActivity$(protocolId, undefined, 25, this.protocolChain).pipe(take(1)).subscribe({
      next: (page) => this.pushActivityPage(page),
      error: () => this.activity$.next({ kind: 'error' }),
    });
  }

  /** Appends the next cursor page of the same feed. */
  loadMoreActivity(protocolId: string): void {
    const state = this.activity$.value;
    if (state.kind !== 'loaded' || !this.activityCursor || state.loadingMore) {
      return;
    }
    this.activity$.next({ ...state, loadingMore: true, loadMoreError: undefined });
    const failed = (reason = $localize`:@@universe.detail.activity-page-failed:The next activity page could not be read. Try again.`): void => {
      this.activity$.next({ ...state, loadingMore: false, loadMoreError: reason });
    };
    this.activitySubscription = this.api.getProtocolActivity$(protocolId, this.activityCursor, 25, this.protocolChain).pipe(take(1)).subscribe({
      next: (page) => page.state === 'served' ? this.pushActivityPage(page) : failed(page.degradedReason ?? undefined),
      error: () => failed(),
    });
  }

  private pushActivityPage(page: ExplorerProtocolActivityPage): void {
    this.activityPages.push(page);
    this.activityCursor = page.hasMore ? page.nextCursor : null;
    const merged = {
      events: this.activityPages.flatMap((entry) => entry.events),
      assets: this.activityPages.flatMap((entry) => entry.assets),
      invalidations: this.activityPages.flatMap((entry) => entry.invalidations),
    };
    const latest = this.activityPages[this.activityPages.length - 1];
    this.activity$.next({
      kind: 'loaded',
      page: { ...latest, ...merged, hasMore: latest.hasMore },
      rows: readActivityRows([...merged.events, ...merged.invalidations]),
      summary: activitySummary(latest),
      loadingMore: false,
    });
  }

  /**
   * Reads the protocol's authority objects, first page, on the same terms
   * as the activity feed above.
   */
  /**
   * IMPLEMENTATION-HANDOFF [API-05] API-05-PROTOCOL-PAGES | C-FE-PROTOCOL-READS |
   * NOT TESTED. API-03 may change the owning feed/object adapter, so each
   * independently declared operation must be retested through this consumer.
   * 1. Reconcile loadActivity/loadMoreActivity and loadObjects/loadMoreObjects
   *    against the corrected method/path/schema for that protocol. Keep chain,
   *    network, schema version, snapshot/checkpoint and cursor together.
   * 2. On authority outage, timeout, invalid/stale context or cursor rejection,
   *    end loading and offer a bounded retry. Preserve valid prior pages as
   *    explicitly dated; never append a different snapshot or network.
   * 3. On route/network change cancel both subscriptions and reset paging. Test
   *    first page, continuation, empty success, duplicate/invalidation records,
   *    unavailable/degraded replies and retry after failure for each required
   *    feed/object row in frontend-protocol-operation-coverage.csv.
   * 4. Extend protocol-detail.component.spec.ts and protocol-activity-view.spec.ts;
   *    run npm test -- those paths, lint/build, then actual supported Signet or
   *    justified Testnet authority-to-UI reads. Mock pages prove only isolated
   *    recovery, not a protocol's live functionality.
   * Dependencies API-02, API-03, API-04; contract source
   *    docs/protocols/PROTOCOL-COVERAGE.json and API-03 authority register.
   * Rollback adapter+decoder together; keep failure/empty distinctions and rows.
   */
  loadObjects(protocolId: string): void {
    this.objectSubscription?.unsubscribe();
    this.objectPages = [];
    this.objectCursor = null;
    this.objects$.next({ kind: 'loading' });
    this.objectSubscription = this.api.getProtocolObjects$(protocolId, undefined, 25, this.protocolChain).pipe(take(1)).subscribe({
      next: (page) => this.pushObjectsPage(page),
      error: () => this.objects$.next({ kind: 'error' }),
    });
  }

  loadMoreObjects(protocolId: string): void {
    const state = this.objects$.value;
    if (state.kind !== 'loaded' || !this.objectCursor || state.loadingMore) {
      return;
    }
    this.objects$.next({ ...state, loadingMore: true, loadMoreError: undefined });
    const failed = (reason = $localize`:@@universe.detail.objects-page-failed:The next objects page could not be read. Try again.`): void => {
      this.objects$.next({ ...state, loadingMore: false, loadMoreError: reason });
    };
    this.objectSubscription = this.api.getProtocolObjects$(protocolId, this.objectCursor, 25, this.protocolChain).pipe(take(1)).subscribe({
      next: (page) => page.state === 'served' ? this.pushObjectsPage(page) : failed(page.degradedReason ?? undefined),
      // 409: the Ordex journal changed after the first page, so its cursor no longer applies.
      error: (error: unknown) => failed((error as { status?: unknown } | null)?.status === 409
        ? $localize`:@@universe.detail.objects-stale-cursor:The collection changed since the first page was read. Retry objects to read it again from the start.`
        : undefined),
    });
  }

  private pushObjectsPage(page: ExplorerProtocolObjectsPage): void {
    this.objectPages.push(page);
    this.objectCursor = page.state === 'served' && page.nextCursor ? page.nextCursor : null;
    const merged = {
      items: this.objectPages.flatMap((entry) => entry.items),
      nextCursor: page.nextCursor,
    };
    const latest = this.objectPages[this.objectPages.length - 1];
    const served: ExplorerProtocolObjectsPage = {
      ...latest,
      items: merged.items,
      nextCursor: merged.nextCursor,
    };
    this.objects$.next({
      kind: 'loaded',
      page: served,
      rows: readObjectRows(merged.items),
      summary: objectsSummary(latest, merged.items.length),
      loadingMore: false,
    });
  }

  objectsSummaryLabel(state: ProtocolObjectsState): string | null {
    return state.kind === 'loaded' ? state.summary : null;
  }

  objectKindLabel(row: ProtocolObjectRow, protocolId: string): string | null {
    return protocolId === 'names' && (row.record?.kind === 'name' || row.record?.kind === 'namespace')
      ? row.record.kind : row.kind;
  }

  namesObjectReference(row: ProtocolObjectRow, protocolId: string): string | null {
    return protocolId === 'names' && (row.record?.kind === 'name' || row.record?.kind === 'namespace') &&
      /^[0-9a-f]{64}i(0|[1-9][0-9]{0,9})$/.test(row.id ?? '') ? row.id : null;
  }

  /**
   * One line of an Ordex journal order: its safety class, the protocol its
   * importer advertised (never accepted membership), and when its stored
   * validation was recorded. This read does not re-check it.
   */
  ordexOrderDetail(row: ProtocolObjectRow, protocolId: string): string | null {
    if (protocolId !== 'ordex') {return null;}
    const inspection = row.record.inspection as { safety?: unknown } | undefined;
    const validation = row.record.storedValidation as { checkedAt?: unknown } | undefined;
    const advertised = row.record.advertisedProtocolId;
    const parts = [
      typeof inspection?.safety === 'string' ? inspection.safety : null,
      typeof advertised === 'string' && advertised ? $localize`:@@universe.detail.ordex-advertised:advertised as ${advertised}:protocol:` : null,
      typeof validation?.checkedAt === 'string' ? $localize`:@@universe.detail.ordex-stored-check:stored check ${validation.checkedAt}:time:` : null,
    ].filter((part): part is string => part !== null);
    return parts.length ? parts.join(' · ') : null;
  }

  trackByObject(index: number, row: ProtocolObjectRow): string {
    return row.id ?? `${index}`;
  }

  logoFor(protocol: ExplorerProtocolDefinition): { readonly src: string; readonly tile: 'light' | 'dark' } | null {
    return protocolLogo(protocol.id);
  }

  monogram(protocol: ExplorerProtocolDefinition): string {
    return monogramFor(protocol.displayName || protocol.shortName || protocol.id);
  }

  /** A panel is worth showing while it loads, on a retryable error, or when the index served a page. */
  showFeedPanel(state: { kind: string; page?: { state?: string } } | null): boolean {
    if (!state || state.kind === 'error' || state.kind === 'idle') {return false;}
    if (state.kind !== 'loaded') {return true;}
    return state.page?.state === 'served';
  }

  activitySummaryLabel(state: ProtocolActivityState): string | null {
    return state.kind === 'loaded' ? state.summary : null;
  }

  trackByRow(index: number, row: ProtocolActivityRow): string {
    return row.id ?? `${index}`;
  }

  togglePin(protocolId: string): void {
    this.local.togglePinnedProtocol(protocolId);
  }

  /** The primary label: what the authority can answer for right now. */
  availabilityLabel(availability: ProtocolAvailability): string {
    return availabilityLabel(availability);
  }

  availabilityTone(availability: ProtocolAvailability): string {
    switch (availability) {
      case 'available': return 'proven';
      case 'catching-up': return 'partial';
      case 'degraded': return 'partial';
      default: return 'neutral';
    }
  }

  /** The registry release status, a qualifier beside the availability label. */
  statusLabel(protocol: ExplorerProtocolDefinition): string {
    switch (normalizeReleaseStatus(protocol)) {
      case 'production verified':
      case 'verified read only':
        return $localize`:@@universe.detail.status-live:Readable in this explorer`;
      case 'blocked':
        return $localize`:@@universe.detail.status-blocked:Not readable here yet`;
      case 'intentionally disabled':
        return $localize`:@@universe.detail.status-disabled:Deliberately turned off`;
      default:
        return $localize`:@@universe.detail.status-unknown:Support status unknown`;
    }
  }

  /**
   * Says what is actually missing, so a blocked entry is never a mystery.
   * The current authority state decides, not the release status: a verified
   * reader whose authority is unreachable or behind is still not readable.
   */
  limitation(vm: ProtocolDetailViewModel): string | null {
    if (!vm.onThisChain) {
      return $localize`:@@universe.detail.other-chain:Lives on ${vm.protocol.chain}:chain:. This explorer does not serve that chain.`;
    }
    switch (vm.availability) {
      case 'available':
        return isLiveWhileSyncing(vm.protocol, vm.sourcesByAuthority)
          ? $localize`:@@universe.detail.authority-catching-up:Syncing with the latest blocks. Recent activity may be missing.`
          : null;
      case 'disabled':
        return $localize`:@@universe.detail.disabled:Turned off in this explorer.`;
      case 'unconfigured':
        return $localize`:@@universe.detail.no-authority:Coming soon. Activity appears here once the index goes live.`;
      case 'unreachable':
        return $localize`:@@universe.detail.authority-unreachable:Paused for now. Activity returns when the index is back.`;
      case 'catching-up':
        return $localize`:@@universe.detail.authority-catching-up:Syncing with the latest blocks. Recent activity may be missing.`;
      case 'degraded':
        return $localize`:@@universe.detail.authority-degraded:Syncing. Activity appears once the index reaches the latest block.`;
      case 'unknown':
        if (vm.sourcesByAuthority === null) {
          return $localize`:@@universe.detail.authority-unknown:Status could not be read. Try again shortly.`;
        }
        return $localize`:@@universe.detail.status-unknown-limitation:Not shown in this explorer yet.`;
      default:
        return $localize`:@@universe.detail.adapter-pending:Coming soon.`;
    }
  }

  coverageLabel(protocol: ExplorerProtocolDefinition, registry?: ProtocolsResponse, network?: string): string {
    return protocolCoverageView(protocol, registry, network).functionalLabel;
  }

  registryCoverageLabel(protocol: ExplorerProtocolDefinition): string | null {
    return protocolCoverageView(protocol).historicalLabel;
  }

  liveCount(vm: ProtocolDetailViewModel): number {
    return vm.pulse?.protocolCounts.get(vm.protocol.id) ?? 0;
  }

  trackByEvent(index: number, event: PulseEvent): string {
    return event.txid;
  }
}

/** Whether the registry lists this read. A registry without the list leaves it open, so the read is tried. */
function declaresRead(protocol: ExplorerProtocolDefinition, id: 'activity' | 'objects'): boolean {
  return !Array.isArray(protocol.readOperationDescriptors)
    || protocol.readOperationDescriptors.some((operation) => operation.id === id);
}

/** Matches on id first, then on any alias, so old links keep working, then on what people type. */
export function findProtocol(
  protocols: readonly ExplorerProtocolDefinition[],
  id: string,
): ExplorerProtocolDefinition | null {
  if (!id) {return null;}
  const exact = protocols.find((protocol) => protocol.id === id);
  if (exact) {return exact;}
  const alias = protocols.find((protocol) => (protocol.aliases || []).includes(id));
  if (alias) {return alias;}
  // People type BRC-20 as they write it, and Atomicals without its suffix. Only one answer counts as one.
  const plain = (value: string): string => value.replace(/[-_ .]/g, '');
  const written = protocols.filter((protocol) => plain(protocol.id) === plain(id));
  const family = protocols.filter((protocol) => protocol.id.startsWith(id + '_'));
  return written.length === 1 ? written[0] : !written.length && family.length === 1 ? family[0] : null;
}
