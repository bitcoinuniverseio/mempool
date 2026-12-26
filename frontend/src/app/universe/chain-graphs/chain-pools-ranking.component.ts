import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  BehaviorSubject,
  Observable,
  catchError,
  combineLatest,
  map,
  of,
  startWith,
  switchMap,
} from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { poolLogoPath } from '@app/universe/chain-graphs/pool-logo';
import { seriesColor } from '@app/shared/chart-theme';
import {
  ChainProfile,
  ExactNumber,
  chainProfile,
  formatExactInteger,
} from '@app/universe/multichain-explorer/multichain-view';
import { ExplorerChain, MiningPoolsView } from '@app/universe/universe.types';

interface PoolRankingRow {
  readonly poolId: string;
  readonly name: string;
  readonly blocks: ExactNumber | null;
  readonly sharePercent: number;
  readonly unknown: boolean;
  readonly logo: string | null;
  readonly color: string;
}

type PoolsStatus = 'loading' | 'error' | 'empty' | 'ready';

interface PoolsVm {
  readonly status: PoolsStatus;
  readonly rows: readonly PoolRankingRow[];
  readonly leader: PoolRankingRow | null;
  /** The shares as a CSS conic gradient. */
  readonly donut: string;
  readonly window: string;
}

const POOL_WINDOWS = ['24h', '3d', '1w', '1m'] as const;

/**
 * Who mined the recent blocks: a donut of shares and a ranked list with each
 * pool's logo. Blocks nothing identified stay under Unknown, in a muted
 * colour. Drawn in plain CSS, so the mining page can use it without loading
 * the chart library.
 */
@Component({
  selector: 'app-chain-pools-ranking',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './chain-pools-ranking.component.html',
  styleUrls: ['./chain-pools-ranking.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainPoolsRankingComponent implements OnInit {
  readonly chain: Exclude<ExplorerChain, 'bitcoin'>;
  readonly profile: ChainProfile;
  readonly windows = POOL_WINDOWS;

  /** False when another page embeds the ranking and names itself. */
  @Input() ownPage = true;

  vm$: Observable<PoolsVm>;

  private readonly window$ = new BehaviorSubject<string>('24h');
  private readonly retry$ = new BehaviorSubject<number>(0);

  constructor(
    router: Router,
    private readonly api: UniverseApiService,
    private readonly seo: SeoService
  ) {
    this.chain =
      router.url.split(/[?#]/, 1)[0].split('/').filter(Boolean)[0] === 'dogecoin'
        ? 'dogecoin'
        : 'zcash';
    this.profile = chainProfile(this.chain);
  }

  ngOnInit(): void {
    if (this.ownPage) {
      this.seo.setTitle(
        $localize`:@@universe.graphs.pools-title:${this.profile.name}:CHAIN: mining pools`
      );
    }
    this.vm$ = combineLatest([this.window$, this.retry$]).pipe(
      switchMap(([window]) =>
        this.api.getChainMiningPools$(this.chain, window).pipe(
          map((view) => this.buildVm(view, window)),
          catchError(() =>
            of(this.emptyVm('error', window))
          ),
          startWith(this.emptyVm('loading', window))
        )
      )
    );
  }

  setWindow(window: string): void {
    if (window !== this.window$.value) {
      this.window$.next(window);
    }
  }

  retry(): void {
    this.retry$.next(this.retry$.value + 1);
  }

  trackByPool(_index: number, row: PoolRankingRow): string {
    return row.poolId;
  }

  private emptyVm(status: PoolsStatus, window: string): PoolsVm {
    return { status, rows: [], leader: null, donut: '', window };
  }

  private buildVm(view: MiningPoolsView, window: string): PoolsVm {
    if (!view.pools.length) {
      return this.emptyVm('empty', window);
    }
    let colorIndex = 0;
    const rows = view.pools.map((pool) => {
      const unknown = pool.poolId === 'unknown';
      return {
        poolId: pool.poolId,
        name: unknown
          ? $localize`:@@universe.graphs.pool-unknown:Unknown`
          : pool.name,
        blocks: formatExactInteger(pool.blocksAtomic),
        sharePercent: Math.min(100, Math.max(0, Number(pool.shareDecimal) * 100)),
        unknown,
        logo: poolLogoPath(pool.poolId),
        color: unknown ? 'var(--u-text-faint)' : seriesColor(colorIndex++),
      };
    }).sort((a, b) => Number(a.unknown) - Number(b.unknown));
    let start = 0;
    const stops = rows.map((row) => {
      const end = start + row.sharePercent;
      const stop = `${row.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`;
      start = end;
      return stop;
    });
    return {
      status: 'ready',
      rows,
      leader: rows.find((row) => !row.unknown) ?? null,
      donut: `conic-gradient(${stops.join(', ')})`,
      window,
    };
  }
}
