import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { BlockExtended } from '@interfaces/node-api.interface';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { emptyBlockStats, formatDuration, intervalBars, intervalStats, poolShares } from './mining-analysis';

/**
 * The Bitcoin mining module.
 *
 * Recent blocks, measured. The window is thirty blocks and every statistic
 * names it: intervals against the ten minute target, blocks that found only
 * their subsidy, pool shares with unknowns kept visible as unknown. The
 * numbers are descriptive statistics over a stated sample; they are not
 * claims about any pool's private behaviour, and the page does not dress
 * them up as one.
 */

@Component({
  selector: 'app-universe-bitcoin-mining',
  standalone: true,
  imports: [CommonModule, AsyncPipe, RouterLink, RelativeUrlPipe],
    templateUrl: './bitcoin-mining.component.html',
    styleUrls: ['./mining-lab.styles.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BitcoinMiningComponent {
  private readonly electrsApi = inject(ElectrsApiService);

  readonly WINDOW = 30;
  readonly TARGET_SECONDS = 600;

  readonly stats$ = this.electrsApi.listBlocks$().pipe(
    catchError(() => of<BlockExtended[]>([])),
    map((blocks) => {
      const samples = blocks.slice(0, this.WINDOW).map((block) => ({
        height: String(block.height),
        time: block.timestamp,
        txCount: block.tx_count,
        sizeBytes: block.size ?? null,
        minerName: block.extras?.pool?.name ?? null,
      }));
      const slugs = new Map(blocks.map((block) => [block.extras?.pool?.name, block.extras?.pool?.slug]));
      const byHeight = new Map(blocks.map((block) => [String(block.height), block]));
      const { bars, targetPercent } = intervalBars(samples, this.TARGET_SECONDS);
      return {
        intervals: intervalStats(samples, this.TARGET_SECONDS),
        empty: emptyBlockStats(samples),
        targetPercent,
        // Newest first in the document and laid out from the right, so a phone
        // that has to scroll starts on the latest block.
        bars: [...bars].reverse().map((bar) => {
          const pool = byHeight.get(bar.height)?.extras?.pool;
          return {
            ...bar,
            id: byHeight.get(bar.height)?.id ?? bar.height,
            slug: pool?.slug ?? 'default',
            label: `${bar.height}: ${formatDuration(bar.seconds)}${pool?.name ? ', ' + pool.name : ''}`,
          };
        }),
        pools: poolShares(samples).map((share) => ({ ...share, slug: slugs.get(share.name) ?? 'default' })),
        window: samples.length,
      };
    }),
  );

  readonly duration = formatDuration;

  trackByHeight(_index: number, bar: { height: string }): string {
    return bar.height;
  }

  useDefaultLogo(event: Event): void {
    const image = event.target as HTMLImageElement;
    const fallback = '/resources/mining-pools/default.svg';
    if (image.getAttribute('src') !== fallback) { image.setAttribute('src', fallback); }
  }
}
