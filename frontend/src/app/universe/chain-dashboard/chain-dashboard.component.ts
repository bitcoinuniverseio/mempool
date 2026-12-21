import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
} from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { Observable, combineLatest, map, startWith } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import {
  ChainDashboardService,
  ChainDashboardState,
  ChainPendingState,
} from '@app/universe/chain-dashboard/chain-dashboard.service';
import { withImmediateFallback } from '@app/universe/chain-dashboard/coalesced-refresh';
import { explorerChainFromUrl } from '@app/universe/universe-chain-routing';
import {
  ChainTimelineComponent,
} from '@app/universe/chain-dashboard/chain-timeline.component';
import {
  ChainLensComponent,
} from '@app/universe/chain-dashboard/chain-lens.component';
import {
  ChainTimelineReading,
  readChainTimeline,
} from '@app/universe/chain-dashboard/chain-timeline';
import {
  LensItem,
  readLensItems,
} from '@app/universe/chain-dashboard/chain-lens';
import {
  formatDifficulty,
  formatFeePerKb,
  formatNetworkRate,
  formatSeconds,
} from '@app/universe/chain-dashboard/chain-dashboard-format';
import {
  CandidateBucketsReading,
  readCandidateBuckets,
} from '@app/universe/multichain-explorer/candidate-buckets';
import {
  ChainProfile,
  CoverageReading,
  ExactNumber,
  ProtocolReading,
  ReadCapability,
  SourceDetail,
  StatusReading,
  availabilityLabel,
  chainProfile,
  formatAtomicAmount,
  formatElapsed,
  formatExactInteger,
  readCapabilities,
  readHistoryCoverage,
  readNotReadyReasons,
  readProtocolCoverage,
  readSourceDetails,
  readStatusRail,
} from '@app/universe/multichain-explorer/multichain-view';
import { ChainReasonReading, describeChainReasons } from '@app/universe/multichain-explorer/chain-reasons';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TrackAddressComponent } from '@app/universe/track-address/track-address.component';

import {
  ChainBlockSummary,
  ChainCapabilityEnvelope,
  ChainDashboardView,
  ChainSubsystemHealth,
  ExplorerChain,
  ExplorerNetwork,
  FeeRecommendationsView,
} from '@app/universe/universe.types';
import { resolveChainNetwork } from '@app/universe/chain-network';
import { ChainShowcaseComponent } from '@app/universe/chain-showcase/chain-showcase.component';
import { StateService } from '@app/services/state.service';

interface FeeLevelReading {
  readonly label: string;
  readonly amount: ExactNumber;
  readonly basis: string;
}

interface DashboardViewModel {
  readonly capability: ChainCapabilityEnvelope | null;
  readonly rail: readonly StatusReading[];
  readonly notReady: readonly ChainReasonReading[] | null;
  readonly reads: readonly ReadCapability[];
  readonly coverage: readonly CoverageReading[];
  readonly protocols: readonly ProtocolReading[];
  readonly sourceDetails: readonly SourceDetail[];
  readonly view: ChainDashboardView | null;
  readonly viewError: string | null;
  readonly timeline: ChainTimelineReading | null;
  readonly buckets: CandidateBucketsReading | null;
  readonly fees: FeeRecommendationsView | null;
  readonly feeLevels: readonly FeeLevelReading[];
  readonly zcashFee: {
    readonly typical: ExactNumber | null;
    readonly marginal: ExactNumber | null;
    readonly paidSharePercent: string | null;
  } | null;
  readonly mining: {
    readonly difficulty: ExactNumber | null;
    readonly networkRate: ExactNumber | null;
    readonly algorithm: string;
    readonly target: ExactNumber | null;
    readonly observed: ExactNumber | null;
    readonly subsidy: ExactNumber | null;
    readonly meanFees: ExactNumber | null;
    readonly mergedMining: boolean;
  } | null;
  readonly mempool: {
    readonly txCount: ExactNumber | null;
    readonly totalSize: ExactNumber | null;
    readonly totalFees: ExactNumber | null;
    readonly arrivalRate: string | null;
  } | null;
  readonly recentBlocks: readonly ChainBlockSummary[];
  readonly recent: readonly LensItem[];
  readonly pendingPayload: Record<string, unknown> | null;
  readonly pendingError: string | null;
  readonly pendingLoading: boolean;
  readonly pendingStale: boolean;
  readonly pendingObservedAge: string | null;
  readonly viewLoading: boolean;
  readonly subsystems: readonly SubsystemReading[];
  /** True when the dashboard shown is the retained last-good one. */
  readonly viewStale: boolean;
  /** When the dashboard document was produced by the overlay. */
  readonly viewObserved: string | null;
  /** The same, as an elapsed phrase; null when the time cannot be read. */
  readonly viewObservedAge: string | null;
}

/**
 * One subsystem row, read. The chip keeps the overlay's word for the state
 * with unknown evidence shown as Not stated rather than borrowed as an
 * outage, and the reasons behind anything short of ready are listed beside
 * it, each attributed to the protocol it belongs to where the row is an
 * aggregate.
 */
export interface SubsystemReading {
  readonly id: string;
  readonly label: string;
  readonly state: string;
  readonly stateLabel: string;
  readonly tone: 'proven' | 'partial' | 'unavailable' | 'neutral';
  readonly observed: string | null;
  readonly reasons: readonly ChainReasonReading[];
}

/** Bitcoin's four-level fee vocabulary, reused so the panels read alike. */
const FEE_LEVEL_LABELS: Record<string, string> = {
  none: $localize`:@@universe.dash.fee-none:Cheapest`,
  low: $localize`:@@universe.dash.fee-low:Slow`,
  medium: $localize`:@@universe.dash.fee-medium:Normal`,
  high: $localize`:@@universe.dash.fee-high:Fast`,
};

const PROTOCOL_LOGOS: Record<string, string> = {
  doginals: '/resources/universe/protocols/doginals.svg',
  drc20: '/resources/universe/protocols/drc20.svg',
  'doge-tap': '/resources/universe/protocols/tap-doge.svg',
  tap_doge: '/resources/universe/protocols/tap-doge.svg',
  zerdinals: '/resources/universe/protocols/zerdinals.svg',
  zrunes: '/resources/universe/protocols/zrunes.svg',
  zrc20: '/resources/universe/protocols/zrc20.svg',
};

const FEE_BASIS_LABELS: Record<string, string> = {
  'node-estimate': $localize`:@@universe.dash.basis-node:from our node's fee estimator`,
  'mempool-quantile': $localize`:@@universe.dash.basis-mempool:from the current pending set`,
  'recent-blocks': $localize`:@@universe.dash.basis-blocks:from recent confirmed blocks`,
  'relay-floor': $localize`:@@universe.dash.basis-floor:the relay floor`,
  'zip317-conventional': $localize`:@@universe.dash.basis-zip317:the ZIP-317 conventional fee rule`,
};

@Component({
  selector: 'app-chain-dashboard',
  standalone: true,
  imports: [RelativeUrlPipe,
    CommonModule,
    RouterModule,
    ChainTimelineComponent,
    ChainLensComponent,
    TrackAddressComponent,
    ChainShowcaseComponent,
  ],
  templateUrl: './chain-dashboard.component.html',
  styleUrls: ['./chain-dashboard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainDashboardComponent implements OnInit {
  readonly chain: Exclude<ExplorerChain, 'bitcoin'>;
  readonly profile: ChainProfile;
  /** The configured network of this chain, named in the not-offered notice. */
  readonly networkLabel: string;
  /** Why this chain is not read at all: its configured network is invalid. */
  readonly networkConfigError: string | null;
  vm$: Observable<DashboardViewModel>;

  constructor(
    private readonly router: Router,
    private readonly data: ChainDashboardService,
    private readonly seo: SeoService,
    private readonly state: StateService
  ) {
    const detected = explorerChainFromUrl(router.url);
    this.chain = detected === 'dogecoin' ? 'dogecoin' : 'zcash';
    this.profile = chainProfile(this.chain);
    const resolved = resolveChainNetwork(this.chain, (this.state.network || 'mainnet') as ExplorerNetwork, this.state.env);
    this.networkLabel = resolved.network ?? '';
    this.networkConfigError = resolved.reason;
  }

  ngOnInit(): void {
    this.seo.setTitle(
      $localize`:@@universe.dash.title:${this.profile.name}:CHAIN: dashboard`
    );
    this.seo.setDescription(
      $localize`:@@universe.dash.meta:${this.profile.name}:CHAIN: blocks, pending transactions, fees, difficulty, and mining, from Bitcoin Universe's own node and indexers.`
    );
    const initialDashboard: ChainDashboardState = {
      view: null,
      error: null,
      loading: true,
      stale: false,
      observedAt: null,
    };
    const initialPending: ChainPendingState = {
      payload: null,
      error: null,
      loading: true,
      stale: false,
      observedAt: null,
    };
    this.vm$ = combineLatest([
      withImmediateFallback(this.data.dashboard$(this.chain), initialDashboard),
      withImmediateFallback(this.data.pending$(this.chain), initialPending),
      withImmediateFallback(this.data.capability$(this.chain), null),
    ]).pipe(
      map(([dashboard, pending, capability]) =>
        this.viewModel(
          capability,
          dashboard.view,
          dashboard.error,
          pending.payload,
          pending.error,
          dashboard.stale === true,
          dashboard.loading === true,
          pending.loading === true,
          pending.stale === true,
          pending.observedAt ?? null,
        )
      )
    );
  }

  retryDashboard(): void {
    this.data.retryDashboard?.(this.chain);
  }

  retryPending(): void {
    this.data.retryPending?.(this.chain);
  }

  private viewModel(
    capability: ChainCapabilityEnvelope | null,
    view: ChainDashboardView | null,
    viewError: string | null,
    pendingPayload: Record<string, unknown> | null,
    pendingError: string | null,
    viewStale = false,
    viewLoading = false,
    pendingLoading = false,
    pendingStale = false,
    pendingObserved: string | null = null,
  ): DashboardViewModel {
    const now = Date.now();
    const buckets = view?.buckets
      ? readCandidateBuckets(view.buckets, this.profile.precision, this.profile.ticker)
      : null;
    const timeline = readChainTimeline(
      view?.recentBlocks ?? null,
      buckets,
      view?.buckets ?? null,
      this.profile.precision,
      now
    );
    const fees = view?.fees ?? null;
    const feeLevels: FeeLevelReading[] =
      fees && fees.kind === 'fee-per-kilobyte'
        ? fees.levels
            .map((level) => {
              const amount = formatFeePerKb(level.amountDecimal, this.profile.precision);
              return amount
                ? {
                    label: FEE_LEVEL_LABELS[level.id] ?? level.id,
                    amount,
                    basis: FEE_BASIS_LABELS[level.basis] ?? level.basis,
                  }
                : null;
            })
            .filter((level): level is FeeLevelReading => level !== null)
        : [];
    const zcashFee =
      fees && fees.kind === 'zip-317'
        ? {
            typical: formatAtomicAmount(
              fees.typicalConventionalFeeAtomic,
              this.profile.precision
            ),
            marginal: formatExactInteger(fees.marginalFeeAtomic),
            paidSharePercent:
              fees.paidShareDecimal !== null
                ? (Number(fees.paidShareDecimal) * 100).toFixed(0)
                : null,
          }
        : null;
    const mining = view?.mining
      ? {
          difficulty: formatDifficulty(view.mining.difficultyDecimal),
          networkRate: formatNetworkRate(
            view.mining.networkRateDecimal,
            view.mining.hashrateUnit
          ),
          algorithm: view.mining.algorithm,
          target: formatSeconds(view.mining.targetBlockSecondsAtomic),
          observed: formatSeconds(view.mining.observedIntervalSecondsDecimal),
          subsidy: formatAtomicAmount(view.mining.subsidyAtomic, this.profile.precision),
          meanFees: formatAtomicAmount(view.mining.meanFeesAtomic, this.profile.precision),
          mergedMining: view.mining.mergedMining.supported,
        }
      : null;
    const mempool = view?.mempool
      ? {
          txCount: formatExactInteger(view.mempool.txCountAtomic),
          totalSize: formatExactInteger(view.mempool.totalSizeBytesAtomic),
          totalFees: formatAtomicAmount(
            view.mempool.totalFeesAtomic,
            this.profile.precision
          ),
          arrivalRate: view.mempool.arrivalRatePerSecondDecimal,
        }
      : null;
    const items = readLensItems(pendingPayload);
    const recent = [...items]
      .sort((a, b) => (b.firstSeenAt ?? '').localeCompare(a.firstSeenAt ?? ''))
      .slice(0, 8);
    return {
      capability,
      rail: readStatusRail(capability, this.profile, now),
      notReady: readNotReadyReasons(capability),
      reads: readCapabilities(capability),
      coverage: readHistoryCoverage(capability),
      protocols: readProtocolCoverage(capability, this.profile),
      sourceDetails: readSourceDetails(capability),
      view,
      viewError,
      timeline,
      buckets,
      fees,
      feeLevels,
      zcashFee,
      mining,
      mempool,
      recentBlocks: (view?.recentBlocks?.blocks ?? []).slice(0, 8),
      recent,
      pendingPayload,
      pendingError,
      pendingLoading,
      pendingStale,
      pendingObservedAge: formatElapsed(pendingObserved, now),
      viewLoading,
      subsystems: (view?.subsystems ?? []).map((row) => this.subsystemReading(row, now)),
      viewStale,
      viewObserved: view?.observedAt ?? null,
      viewObservedAge: formatElapsed(view?.observedAt ?? null, now),
    };
  }

  private subsystemReading(row: ChainSubsystemHealth, now: number): SubsystemReading {
    const state = row.availability ?? row.state;
    const tone =
      state === 'ready' ? 'proven' : state === 'degraded' ? 'partial' : state === 'unavailable' ? 'unavailable' : 'neutral';
    const reasons = [
      ...row.reasonIds,
      ...(row.lastFailureKind && !row.reasonIds.some((id) => id.endsWith(row.lastFailureKind as string)) ? ['latest-refresh-failed:' + row.lastFailureKind] : []),
      ...(row.stale === true && state === 'ready' ? ['authority-observation-stale'] : []),
    ];
    return {
      id: row.id,
      label: this.subsystemLabel(row.id),
      state,
      stateLabel: availabilityLabel(state),
      tone,
      observed: formatElapsed(row.observedAt ?? null, now),
      reasons: describeChainReasons([...new Set(reasons)]),
    };
  }

  /** "3 minutes ago" for a block, or null when its time cannot be read. */
  ago(block: ChainBlockSummary): string | null {
    return formatElapsed(block.time, Date.now());
  }

  /** The pool's logo when we carry one; a missing file falls back in poolLogoMissing. */
  poolLogo(block: ChainBlockSummary): string {
    const id = block.miner.poolId;
    return id && /^[a-z0-9-]+$/.test(id) ? `/resources/mining-pools/${id}.svg` : '/resources/mining-pools/unknown.svg';
  }

  poolLogoMissing(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/default.svg')) {
      img.src = '/resources/mining-pools/default.svg';
    }
  }

  /** Plain status words for a protocol tile: no indexer vocabulary. */
  protocolStatus(tone: string): string {
    switch (tone) {
      case 'proven': return $localize`:@@universe.dash.protocol-live:Live`;
      case 'partial': return $localize`:@@universe.dash.protocol-limited:Limited`;
      case 'pending': return $localize`:@@universe.dash.protocol-starting:Starting`;
      case 'unavailable': return $localize`:@@universe.dash.protocol-paused:Paused`;
      default: return $localize`:@@universe.dash.protocol-listed:Listed`;
    }
  }

  protocolLogo(protocolId: string): string | null {
    return PROTOCOL_LOGOS[protocolId] ?? PROTOCOL_LOGOS[protocolId.replace(/-/g, '_')] ?? null;
  }

  onProtocolLogoError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (img) {
      img.style.display = 'none';
    }
  }

  /** ab12cd34…ef56: enough to recognise, short enough for a phone. */
  shortId(txid: string): string {
    return txid.length > 14 ? `${txid.slice(0, 8)}…${txid.slice(-4)}` : txid;
  }

  /** The one fee a visitor needs: Zcash's typical transaction, or Dogecoin's normal rate. */
  headlineFee(vm: DashboardViewModel): { display: string; unit: string } | null {
    if (vm.zcashFee?.typical) {
      return { display: vm.zcashFee.typical.display, unit: this.profile.ticker };
    }
    const level = vm.feeLevels.find((l) => l.label === FEE_LEVEL_LABELS.medium) ?? vm.feeLevels[0];
    return level ? { display: level.amount.display, unit: `${this.profile.ticker}/kB` } : null;
  }

  feesFormatted(block: ChainBlockSummary): ExactNumber | null {
    return formatAtomicAmount(block.feesAtomic, this.profile.precision);
  }

  heightFormatted(block: ChainBlockSummary): ExactNumber | null {
    return formatExactInteger(block.heightAtomic);
  }

  txCountFormatted(block: ChainBlockSummary): ExactNumber | null {
    return formatExactInteger(block.txCountAtomic);
  }

  feeFormatted(item: LensItem): ExactNumber | null {
    return formatAtomicAmount(item.feeExact, this.profile.precision);
  }

  subsystemLabel(id: string): string {
    const labels: Record<string, string> = {
      'core-node': $localize`:@@universe.dash.sub-core:Core node`,
      'confirmed-history': $localize`:@@universe.dash.sub-confirmed:Confirmed history`,
      'address-history': $localize`:@@universe.dash.sub-address:Address history`,
      mempool: $localize`:@@universe.dash.sub-mempool:Pending set`,
      'mining-analytics': $localize`:@@universe.dash.sub-mining:Mining analytics`,
      'historical-statistics': $localize`:@@universe.dash.sub-history:Historical statistics`,
      'protocol-indexers': $localize`:@@universe.dash.sub-protocols:Protocol indexers`,
    };
    return labels[id] ?? id;
  }

  trackById(_index: number, item: { id: string }): string {
    return item.id;
  }

  trackByCode(_index: number, item: { code: string }): string {
    return item.code;
  }

  trackByProtocol(_index: number, item: { protocolId: string }): string {
    return item.protocolId;
  }

  trackByHash(_index: number, block: ChainBlockSummary): string {
    return block.hash;
  }

  trackByTxid(_index: number, item: LensItem): string {
    return item.txid;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
