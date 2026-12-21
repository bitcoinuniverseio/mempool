import { Component, ChangeDetectionStrategy, Inject, OnInit, Optional, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { BehaviorSubject, Observable, catchError, combineLatest, exhaustMap, interval, map, of, startWith, switchMap, take, timeout } from 'rxjs';
import { UniverseApiService } from '@app/universe/universe-api.service';
import {
  ExplorerNetwork,
  ExplorerProtocolDefinition,
  ProtocolsResponse,
  SourceEntry,
  SourcesResponse,
} from '@app/universe/universe.types';
import { SeoService } from '@app/services/seo.service';
import { protocolCoverageView } from '../protocol-coverage';
import { protocolLogo } from '../protocol-badge/protocol-badge.component';
import { monogramFor } from '../protocol-strip/protocol-strip.component';
import {
  ProtocolAvailability,
  availabilityLabel,
  hasReadOperations,
  normalizeReleaseStatus,
  protocolAvailability,
  sourceForProtocol,
} from '@app/universe/protocol-availability';
import { SourceHealthRegistryService } from '@app/universe/source-health-registry.service';

export type { ProtocolAvailability } from '@app/universe/protocol-availability';

interface FamilyGroup {
  family: string;
  label: string;
  protocols: ExplorerProtocolDefinition[];
}

export interface DirectoryViewModel {
  loading: boolean;
  error: boolean;
  /** The network the registry request was addressed to; what the copy names. */
  network: ExplorerNetwork;
  registryVersion?: string;
  registry?: ProtocolsResponse;
  groups?: FamilyGroup[];
  otherChainCount?: number;
  liveCount?: number;
  totalCount?: number;
  /** null when the source snapshot could not be read; the page still renders. */
  sourcesByAuthority?: Map<string, SourceEntry> | null;
}

/** How long the page waits for the registry before saying it could not load. */
const REQUEST_TIMEOUT_MS = 20_000;

/** Bound for the auxiliary live-source snapshot so a slow overlay probe never traps /protocols in skeleton state. */
const SOURCE_TIMEOUT_MS = 4_000;

/**
 * How often an open page re-reads the authority snapshot. The overlay probes
 * each authority every 15 to 60 seconds, so a minute keeps the page current
 * without polling faster than the evidence can change.
 */
export const SOURCE_REFRESH_MS = 60_000;

/** The protocols most people come looking for, in that order. */
export const PROTOCOL_PROMINENCE: readonly string[] = [
  'ordinals', 'runes', 'brc20', 'alkanes', 'bitmap', 'rare_sats', 'stamps', 'src20',
  'atomicals_nft', 'arc20', 'tap', 'names', 'dmt', 'realms', 'op_return', 'src101',
];

// display order of protocol families; unknown families sort after the known
// ones and before OTHER
const FAMILY_ORDER = ['ORDINALS', 'RUNES', 'ALKANES', 'STAMPS', 'ATOMICALS', 'OP DATA', 'OTHER'];

@Component({
  selector: 'app-protocol-directory',
  templateUrl: './protocol-directory.component.html',
  styleUrls: ['./protocol-directory.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolDirectoryComponent implements OnInit {
  vm$: Observable<DirectoryViewModel>;
  skeletonRows = new Array(12);
  statusFilter: 'all' | 'readable' | 'unavailable' = 'all';
  private failedLogos = new Set<string>();
  private retry$ = new BehaviorSubject<number>(0);
  private activeNetwork: ExplorerNetwork | null = null;

  constructor(
    private universeApiService: UniverseApiService,
    private seoService: SeoService,
    @Optional() @Inject(PLATFORM_ID) private platformId?: object,
    @Optional() private sourceHealthRegistry?: SourceHealthRegistryService,
  ) { }

  ngOnInit(): void {
    this.seoService.setTitle('Protocols');
    // The registry is the page; the live source snapshot only annotates it, so
    // a failing snapshot must not blank out the directory.
    //
    // Every attempt, including the one a Retry click starts, is its own inner
    // stream: it announces loading, resolves to a page or to the error state,
    // and is cancelled by the next attempt. The error is caught inside the
    // attempt, so the retry stream outlives a failed registry read. Catching
    // it outside completed the whole subscription on the first failure, and
    // the Retry button then emitted to nothing.
    this.vm$ = this.retry$.pipe(
      switchMap(() => this.universeApiService.selectedNetwork$().pipe(
        switchMap((network) => this.attempt(network)),
        // The network stream itself refuses a network the overlay does not serve.
        catchError(() => of(this.errorModel(this.fallbackNetwork()))),
      )),
    );
  }

  /** One read of the registry and the authority snapshot for one network. */
  /**
   * IMPLEMENTATION-HANDOFF [API-05] API-05-DIRECTORY | C-FE-PROTOCOLS | NOT TESTED.
   * Current directory already has a 20 s first-response deadline, inner retry
   * recovery and separate registry/source failure handling. Preserve them.
   * 1. After API-03 corrects authority bindings, exercise all 39 registry rows:
   *    31 Bitcoin and 8 other-chain rows must remain visible in their surfaces.
   *    Verify operation-specific readiness using sources and checkpoints,
   *    rather than promoting historical release declarations to live coverage.
   * 2. Confirm failed/stale source snapshots leave the roster visible with an
   *    honest unavailable/dated state; a served empty page differs from error.
   * 3. Keep a single cancelable refresh attempt on retry/network switch. If the
   *    registry's effective capabilities change, invalidate only that network's
   *    cache and obtain a new snapshot without losing unaffected page state.
   * 4. Extend protocol-directory.component.spec.ts and protocol-detail specs for
   *    deadline, 429/503, unavailable authority, stale checkpoint, retry success
   *    and cross-network late responses. Run targeted npm test then lint/build;
   *    capture actual Signet screenshots/readback for every supported protocol.
   * Dependencies API-02..API-04. Evidence inventory:
   *    frontend-protocol-operation-coverage.csv; all 123 rows remain NOT TESTED.
   * Rollback keeps full registry and typed failure feedback, never hides rows.
   */
  private attempt(network: ExplorerNetwork): Observable<DirectoryViewModel> {
    return combineLatest([
      // A request that hangs is the failure this page had left: the registry
      // never arrived, nothing errored, and the skeleton stayed on screen
      // with nothing subscribed to clear it. The budget turns that into the
      // error state below, which says so and offers a retry.
      this.universeApiService.getProtocols$().pipe(timeout({ first: REQUEST_TIMEOUT_MS })),
      this.sourceSnapshots(),
    ]).pipe(
      map(([response, sources]: [ProtocolsResponse, SourcesResponse | null]): DirectoryViewModel => {
        if (this.activeNetwork !== null && this.activeNetwork !== network) {
          this.sourceHealthRegistry?.resetScope('bitcoin', this.activeNetwork);
        }
        this.activeNetwork = network;
        if (sources && Array.isArray(sources.sources)) {
          this.sourceHealthRegistry?.observeBatch(sources.sources, () => ({
            expectedNetwork: network,
          }));
        }
        const bitcoinProtocols = (response.protocols || []).filter(p => p.chain === 'bitcoin');
        const otherChainCount = (response.protocols || []).length - bitcoinProtocols.length;
        const sourcesByAuthority = this.indexSources(sources);
        return {
          loading: false,
          error: false,
          network,
          registryVersion: response.registryVersion,
          registry: response,
          groups: this.groupByFamily(bitcoinProtocols),
          otherChainCount,
          liveCount: bitcoinProtocols.filter(p => this.isLive(p, sourcesByAuthority)).length,
          totalCount: bitcoinProtocols.length,
          sourcesByAuthority,
        };
      }),
      catchError(() => of(this.errorModel(network))),
      startWith<DirectoryViewModel>({ loading: true, error: false, network }),
    );
  }

  /**
   * The authority snapshot, read once and then again every SOURCE_REFRESH_MS
   * while the page is open in a browser. An open tab used to keep its first
   * snapshot forever: a source that failed or recovered after load stayed as
   * it was until a manual reload. One read at a time (exhaustMap), each with
   * the request budget, and the whole stream is cancelled by the next attempt,
   * a network switch or leaving the page. A failed read is null, so the page
   * says the status is unknown rather than repeating an old answer as current.
   * Server rendering reads once, so the render can settle.
   */
  private sourceSnapshots(): Observable<SourcesResponse | null> {
    const read = (): Observable<SourcesResponse | null> => this.universeApiService.getSources$().pipe(
      take(1),
      timeout({ first: SOURCE_TIMEOUT_MS }),
      catchError(() => of(null)),
    );
    if (!this.platformId || !isPlatformBrowser(this.platformId)) {
      return read();
    }
    return interval(SOURCE_REFRESH_MS).pipe(startWith(-1), exhaustMap(read));
  }

  private errorModel(network: ExplorerNetwork): DirectoryViewModel {
    return { loading: false, error: true, network };
  }

  /** The label network when the overlay refused the selected one. */
  private fallbackNetwork(): ExplorerNetwork {
    try {
      return this.universeApiService.network;
    } catch {
      return 'mainnet';
    }
  }

  /** The Bitcoin network the registry was read from, as the copy names it. */
  networkLabel(network: ExplorerNetwork): string {
    switch (network) {
      case 'signet': return $localize`:@@universe.protocols.network-signet:Bitcoin Signet`;
      case 'testnet': return $localize`:@@universe.protocols.network-testnet:Bitcoin Testnet`;
      case 'testnet4': return $localize`:@@universe.protocols.network-testnet4:Bitcoin Testnet4`;
      case 'regtest': return $localize`:@@universe.protocols.network-regtest:Bitcoin Regtest`;
      default: return $localize`:@@universe.protocols.network-mainnet:Bitcoin mainnet`;
    }
  }

  private indexSources(sources: SourcesResponse | null): Map<string, SourceEntry> | null {
    if (!sources || !Array.isArray(sources.sources)) {
      return null;
    }
    return new Map(sources.sources.map(entry => [entry.authorityId, entry]));
  }

  private normalizeFamily(family: string): string {
    return (family || 'OTHER').toUpperCase().replace(/[_-]+/g, ' ').trim();
  }

/**
 * IMPLEMENTATION-HANDOFF [WP-FE-REG] ANN-FE-REG-DIRECTORY | preparation 2026-10-16
 * F-FE-03; C-FE-REG-HIERARCHY, C-FE-REG-DISCOVERY.
 * Verified: current family grouping is flat and availability comes from the
 * owned registry/source snapshots; labels cannot make missing readers served.
 * Prerequisites: WP-BE-REG, WP-BE-INDEX, WP-FE-REG contract annotation.
 * 1. Keep every required registry row visible and extend the display model to
 * explicit protocol/subprotocol relationships supplied by the registry. Show
 * operation readiness for transaction, block and address reads separately;
 * do not promote historical release labels or source reachability into full
 * functional coverage. Keep unknown and partial states clear.
 * 2. Wire hierarchy links and filters through protocol-directory.component.html
 * and protocol-detail.component.ts/html with the selected network preserved.
 * Retain other-chain navigation and established family order/design tokens.
 * Unknown additive subprotocol IDs remain inspectable without invented names.
 * 3. Test all required protocol/subprotocol rows, unavailable registry versus
 * unavailable sources, catching-up, no reader, exact capability counts, retry
 * and network switching in directory/detail/availability specs.
 * Run npm test -- src/app/universe/protocol-directory/protocol-directory.component.spec.ts
 * src/app/universe/protocol-detail/protocol-detail.component.spec.ts
 * src/app/universe/protocol-availability.spec.ts from frontend/; NOT RUN here.
 * Acceptance: names, bitmap, UNAT and every reconciled required ordinal
 * subprotocol are discoverable and backed by verified owned readers before a
 * served label appears. Rollback rendering and registry compatibly, never hide
 * required rows to improve coverage.
 * Existing API-05 and FE-COVERAGE-01 comments remain historical context.
 * This package supersedes their fixed 39/123 counts wherever the reconciled
 * required protocol/operation roster adds rows. Source: user scope and supplied preparation brief; pinned source at aef1d00038b7c3b438ad6264e1d6b3f13ccf84e7; governing protocol semantics in reports/integrated-protocol-research.json.
 */
  private groupByFamily(protocols: ExplorerProtocolDefinition[]): FamilyGroup[] {
    const groups = new Map<string, FamilyGroup>();
    for (const protocol of protocols) {
      const label = this.normalizeFamily(protocol.family);
      if (!groups.has(label)) {
        groups.set(label, { family: protocol.family, label, protocols: [] });
      }
      groups.get(label).protocols.push(protocol);
    }
    const orderOf = (label: string): number => {
      const index = FAMILY_ORDER.indexOf(label);
      if (index >= 0) {
        return index;
      }
      return FAMILY_ORDER.length; // unknown families before OTHER
    };
    return Array.from(groups.values()).sort((a, b) => {
      const aOrder = a.label === 'OTHER' ? FAMILY_ORDER.length + 1 : orderOf(a.label);
      const bOrder = b.label === 'OTHER' ? FAMILY_ORDER.length + 1 : orderOf(b.label);
      return aOrder - bOrder || a.label.localeCompare(b.label);
    });
  }

  private humanize(value: string): string {
    const cleaned = value.replace(/[_-]+/g, ' ').trim().toLowerCase();
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  private normalizeStatus(protocol: ExplorerProtocolDefinition): string {
    return normalizeReleaseStatus(protocol);
  }

  /**
   * What this protocol can answer for right now.
   *
   * The registry says what a protocol is implemented to do; the source
   * snapshot says whether the authority behind it can answer at all. Those
   * were rendered as two chips of equal weight, so a protocol whose authority
   * was unreachable still led with "Live, read only" and read as working.
   * Availability decides the primary label, and the registry capability is
   * carried underneath it. The rule itself is shared with the detail page.
   */
  availability(
    protocol: ExplorerProtocolDefinition,
    sources: Map<string, SourceEntry> | null,
  ): ProtocolAvailability {
    return protocolAvailability(protocol, sources, {
      tracker: this.sourceHealthRegistry?.tracker ?? null,
      expectedNetwork: this.activeNetwork,
    });
  }

  /** Whether the registry declares a reader beyond the registry entry itself. */
  hasReadOperations(protocol: ExplorerProtocolDefinition): boolean {
    return hasReadOperations(protocol);
  }

  /** True only when the authority behind this protocol can answer right now. */
  isLive(
    protocol: ExplorerProtocolDefinition,
    sources: Map<string, SourceEntry> | null,
  ): boolean {
    return this.availability(protocol, sources) === 'available';
  }

  availabilityLabel(availability: ProtocolAvailability): string {
    return availabilityLabel(availability);
  }

  logoFor(protocol: ExplorerProtocolDefinition): { readonly src: string; readonly tile: 'light' | 'dark' } | null {
    if (this.failedLogos.has(protocol.id)) {
      return null;
    }
    return protocolLogo(protocol.id);
  }

  onLogoError(protocolId: string): void {
    this.failedLogos.add(protocolId);
  }

  monogram(protocol: ExplorerProtocolDefinition): string {
    return monogramFor(protocol.displayName || protocol.shortName || protocol.id);
  }

  availabilityClass(availability: ProtocolAvailability): string {
    switch (availability) {
      case 'available': return 'chip-live';
      case 'catching-up': return 'chip-partial';
      case 'degraded': return 'chip-partial';
      case 'unreachable': return 'chip-unknown';
      case 'not-implemented':
      case 'unconfigured': return 'chip-unknown';
      case 'disabled': return 'chip-disabled';
      default: return 'chip-unknown';
    }
  }

  /**
   * The registry capability, phrased as what the protocol would do once its
   * authority can answer. It is never the primary label.
   */
  capabilityLabel(protocol: ExplorerProtocolDefinition): string {
    switch (this.normalizeStatus(protocol)) {
      case 'production verified': return $localize`:@@universe.protocols.capability-production:Read and verify`;
      case 'verified read only': return $localize`:@@universe.protocols.capability-read-only:Read only`;
      case 'blocked':
        return this.hasReadOperations(protocol)
          ? $localize`:@@universe.protocols.capability-unverified:Read only, not verified`
          : $localize`:@@universe.protocols.capability-blocked:Not implemented`;
      case 'intentionally disabled': return $localize`:@@universe.protocols.capability-disabled:Disabled`;
      case '': return $localize`:@@universe.protocols.capability-unknown:Capability unknown`;
      default: return this.humanize(this.normalizeStatus(protocol));
    }
  }

  /**
   * IMPLEMENTATION-HANDOFF [FE-COVERAGE-01] | all protocol/operation coverage rows.
   * Verified: shared labels now keep historical registry declarations separate
   * from functional coverage, which stays unverified in the current contract.
   * The pinned manifest has 123 descriptors and seven historical complete rows.
   * Prerequisite: backend acceptance schema and evidence gate (BE work packages).
   * 1. Add a typed, network/revision-bound acceptance summary to universe.types.ts
   *    after its backend contract is agreed; keep runtime readiness independent.
   * 2. Derive completion from passed/applicable operation counts with evidence,
   *    never from source ready, a checkpoint, HTTP 200, or a historical string.
   *    Missing evidence and a zero/unknown denominator must remain unverified.
   * 3. Share derivation with ProtocolDetailComponent.coverageLabel; expose failed,
   *    blocked and untested counts without dropping any of the 39 roster IDs.
   * 4. Extend directory/detail/availability specs for historical complete plus
   *    NOT TESTED, stale authority plus accepted reads, revision/network mismatch,
   *    and a fully evidenced denominator. Run npm test -- in frontend with those
   *    three spec paths, then AOT and desktop/mobile theme checks for UI changes.
   * Acceptance requires real supported Signet/Testnet readback evidence, separate
   * from these unit checks. No production config/migration is changed here.
   * Roll back frontend and backend contract versions together if incompatible.
   */
  coverageLabel(protocol: ExplorerProtocolDefinition, registry?: ProtocolsResponse, network?: string): string {
    return protocolCoverageView(protocol, registry, network).functionalLabel;
  }

  coverageKnown(protocol: ExplorerProtocolDefinition, registry?: ProtocolsResponse, network?: string): boolean {
    return protocolCoverageView(protocol, registry, network).functionalKnown;
  }

  registryCoverageLabel(protocol: ExplorerProtocolDefinition): string | null {
    return protocolCoverageView(protocol).historicalLabel;
  }

  sourceFor(
    protocol: ExplorerProtocolDefinition,
    sources: Map<string, SourceEntry> | null,
  ): SourceEntry | null {
    return sourceForProtocol(protocol, sources);
  }

  /**
   * The evidence behind the primary label: where the authority has reached,
   * how far behind that is, and when it was last checked. Without this a
   * reader has to take the label on trust.
   */
  sourceDetail(source: SourceEntry | null): string | null {
    if (!source) return null;
    const parts: string[] = [];
    if (source.checkpoint) {
      parts.push($localize`:@@universe.protocols.detail-height:Indexed to block ${source.checkpoint.heightAtomic}:height:`);
    }
    const lag = source.lagBlocks;
    if (lag && lag !== '0') {
      parts.push($localize`:@@universe.protocols.detail-lag:${lag}:lag: blocks behind the chain tip`);
    } else if (lag === null && source.checkpoint) {
      // A null lag is unknown, never zero: the overlay could not compare the
      // checkpoint with the chain tip.
      parts.push($localize`:@@universe.protocols.detail-lag-unknown:Distance to the chain tip unknown`);
    }
    if (source.consecutiveFailures) {
      if (source.consecutiveFailures === 1) {
        parts.push($localize`:@@universe.protocols.detail-failure-single:1 check failed`);
      } else {
        parts.push(
          source.consecutiveFailures === 1
            ? $localize`:@@universe.protocols.detail-failure-one:1 check failed in a row`
            : $localize`:@@universe.protocols.detail-failures:${source.consecutiveFailures}:failures: checks failed in a row`
        );
      }
    }
    return parts.length ? parts.join(' \u00b7 ') : null;
  }

  /** When this authority was last asked, as epoch seconds, or null. */
  checkedAtSeconds(source: SourceEntry | null): number | null {
    if (!source?.checkedAt) return null;
    const at = Date.parse(source.checkedAt);
    return Number.isFinite(at) ? Math.floor(at / 1000) : null;
  }

  /**
   * When this authority last answered ready with a usable checkpoint, as epoch
   * seconds, or null. Shown apart from the check time: a source checked a
   * moment ago may not have been good for hours.
   */
  lastGoodSeconds(source: SourceEntry | null): number | null {
    if (!source?.lastSuccessAt || source.lastSuccessAt === source.checkedAt) return null;
    const at = Date.parse(source.lastSuccessAt);
    return Number.isFinite(at) ? Math.floor(at / 1000) : null;
  }

  /**
   * Re-reads the registry and the authority snapshot, cancelling any attempt
   * in flight. The memoized registry is dropped first, so the retry reaches
   * the overlay instead of replaying the copy it is retrying.
   */
  onRetry(): void {
    this.universeApiService.invalidateProtocols('bitcoin');
    this.retry$.next(this.retry$.value + 1);
  }

  setStatusFilter(filter: 'all' | 'readable' | 'unavailable'): void {
    this.statusFilter = filter;
  }

  /**
   * One grid, no family headings: the protocols people know lead, then the
   * rest by how close they are to readable. The filter chips narrow it.
   */
  filteredGroups(vm: DirectoryViewModel): FamilyGroup[] {
    if (!vm.groups) {
      return [];
    }
    const sources = vm.sourcesByAuthority ?? null;
    const all = vm.groups.flatMap((group) => group.protocols);
    const shown = this.statusFilter === 'all'
      ? all
      : all.filter((protocol) => this.isLive(protocol, sources) === (this.statusFilter === 'readable'));
    const known = (protocol: ExplorerProtocolDefinition): number => {
      const index = PROTOCOL_PROMINENCE.indexOf(protocol.id);
      return index >= 0 ? index : PROTOCOL_PROMINENCE.length;
    };
    const protocols = shown
      .map((protocol, i) => ({ protocol, i, k: known(protocol), r: this.rank(protocol, sources) }))
      .sort((a, b) => a.k - b.k || a.r - b.r || a.i - b.i)
      .map((entry) => entry.protocol);
    return protocols.length ? [{ family: 'all', label: '', protocols }] : [];
  }

  /** Lower is closer to readable; a protocol with no source sorts last. */
  private rank(protocol: ExplorerProtocolDefinition, sources: Map<string, SourceEntry> | null): number {
    switch (this.availability(protocol, sources)) {
      case 'available': return 0;
      case 'catching-up': return 1;
      case 'degraded': return 2;
      case 'unreachable': return 3;
      case 'unknown': return 4;
      default: return 5;
    }
  }

  /** Whether the tile should be demoted: nothing behind it can answer yet. */
  isSoon(protocol: ExplorerProtocolDefinition, sources: Map<string, SourceEntry> | null): boolean {
    return this.rank(protocol, sources) >= 5;
  }

  trackByProtocol(index: number, protocol: ExplorerProtocolDefinition): string {
    return protocol.id;
  }

  trackByGroup(index: number, group: FamilyGroup): string {
    return group.label;
  }
}
