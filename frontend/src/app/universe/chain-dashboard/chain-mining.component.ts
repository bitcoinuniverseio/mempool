import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
} from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { Observable, map } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { ChainDashboardService } from '@app/universe/chain-dashboard/chain-dashboard.service';
import { ChainTimelineComponent } from '@app/universe/chain-dashboard/chain-timeline.component';
import {
  ChainTimelineReading,
  readChainTimeline,
} from '@app/universe/chain-dashboard/chain-timeline';
import {
  formatNetworkRate,
  formatSeconds,
} from '@app/universe/chain-dashboard/chain-dashboard-format';
import { readCandidateBuckets } from '@app/universe/multichain-explorer/candidate-buckets';
import { ChainPoolsRankingComponent } from '@app/universe/chain-graphs/chain-pools-ranking.component';
import { poolLogoPath } from '@app/universe/chain-graphs/pool-logo';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

import {
  ChainProfile,
  ExactNumber,
  chainProfile,
  formatAtomicAmount,
  formatElapsed,
  formatExactInteger,
} from '@app/universe/multichain-explorer/multichain-view';
import {
  ChainBlockSummary,
  ExplorerChain,
  ExplorerNetwork,
} from '@app/universe/universe.types';
import { resolveChainNetwork } from '@app/universe/chain-network';
import { StateService } from '@app/services/state.service';

interface MiningViewModel {
  readonly timeline: ChainTimelineReading | null;
  readonly networkRate: ExactNumber | null;
  readonly target: ExactNumber | null;
  readonly observed: ExactNumber | null;
  readonly subsidy: ExactNumber | null;
  readonly meanFees: ExactNumber | null;
  readonly recentBlocks: readonly ChainBlockSummary[];
  readonly viewError: string | null;
}

/** An amount to four figures; the exact one stays in the tooltip. */
function shortAmount(atomic: string | null, precision: number): ExactNumber | null {
  const exact = formatAtomicAmount(atomic, precision);
  if (!exact) {
    return null;
  }
  const amount = Number(atomic) / 10 ** precision;
  const display = amount.toLocaleString('en-US', amount >= 1000
    ? { maximumFractionDigits: 0 }
    : { maximumSignificantDigits: 4 });
  return { display, exact: `${exact.display}` };
}

/**
 * A chain's mining page: its blocks, the few numbers a visitor wants, who
 * mines them, and the latest ten.
 */
@Component({
  selector: 'app-chain-mining',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, ChainTimelineComponent, ChainPoolsRankingComponent],
  templateUrl: './chain-mining.component.html',
  styleUrls: ['./chain-mining.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainMiningComponent implements OnInit {
  readonly chain: Exclude<ExplorerChain, 'bitcoin'>;
  readonly profile: ChainProfile;
  /** The configured network of this chain, named in the not-offered notice. */
  readonly networkLabel: string;
  /** Why this chain is not read at all: its configured network is invalid. */
  readonly networkConfigError: string | null;
  vm$: Observable<MiningViewModel>;

  constructor(
    private readonly router: Router,
    private readonly data: ChainDashboardService,
    private readonly seo: SeoService,
    private readonly state: StateService
  ) {
    this.chain =
      router.url.split(/[?#]/, 1)[0].split('/').filter(Boolean)[0] === 'dogecoin'
        ? 'dogecoin'
        : 'zcash';
    this.profile = chainProfile(this.chain);
    const resolved = resolveChainNetwork(this.chain, (this.state.network || 'mainnet') as ExplorerNetwork, this.state.env);
    this.networkLabel = resolved.network ?? '';
    this.networkConfigError = resolved.reason;
  }

  ngOnInit(): void {
    this.seo.setTitle(
      $localize`:@@universe.mining.title:${this.profile.name}:CHAIN: mining`
    );
    this.seo.setDescription(
      $localize`:@@universe.mining.meta:${this.profile.name}:CHAIN: mining pools, block rewards and mining power, live.`
    );
    this.vm$ = this.data.dashboard$(this.chain).pipe(
      map((dashboard) => {
        const view = dashboard.view;
        const buckets = view?.buckets
          ? readCandidateBuckets(view.buckets, this.profile.precision, this.profile.ticker)
          : null;
        const summary = view?.mining ?? null;
        return {
          timeline: readChainTimeline(
            view?.recentBlocks ?? null,
            buckets,
            view?.buckets ?? null,
            this.profile.precision,
            Date.now()
          ),
          networkRate: summary
            ? formatNetworkRate(summary.networkRateDecimal, summary.hashrateUnit)
            : null,
          target: formatSeconds(summary?.targetBlockSecondsAtomic ?? null),
          observed: formatSeconds(summary?.observedIntervalSecondsDecimal ?? null),
          subsidy: shortAmount(summary?.subsidyAtomic ?? null, this.profile.precision),
          meanFees: shortAmount(summary?.meanFeesAtomic ?? null, this.profile.precision),
          recentBlocks: (view?.recentBlocks?.blocks ?? []).slice(0, 10),
          viewError: dashboard.error,
        };
      })
    );
  }

  ago(block: ChainBlockSummary): string | null {
    return formatElapsed(block.time, Date.now());
  }

  poolLogo(block: ChainBlockSummary): string | null {
    return poolLogoPath(block.miner.poolId);
  }

  heightFormatted(block: ChainBlockSummary): ExactNumber | null {
    return formatExactInteger(block.heightAtomic);
  }

  txCountFormatted(block: ChainBlockSummary): ExactNumber | null {
    return formatExactInteger(block.txCountAtomic);
  }

  rewardFormatted(block: ChainBlockSummary): ExactNumber | null {
    return formatAtomicAmount(block.rewardAtomic, this.profile.precision);
  }

  trackByHash(_index: number, block: ChainBlockSummary): string {
    return block.hash;
  }
}
