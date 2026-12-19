import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Observable, combineLatest, interval, map, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';

export interface SettledBlock {
  readonly height: number;
  readonly poolName: string | null;
  readonly poolSlug: string | null;
  readonly minutesAgo: number | null;
}

interface HeroStats {
  readonly difficultyChange: number | null;
  readonly retargetAt: number | null;
  readonly height: number | null;
  readonly fee: number | null;
  readonly unconfirmed: number | null;
  /** The three newest blocks, newest first. */
  readonly settled: readonly SettledBlock[];
}

export interface HeroChain {
  readonly id: 'bitcoin' | 'dogecoin' | 'zcash';
  readonly name: string;
  readonly logo: string;
  readonly link: string;
}

export interface HeroExample {
  readonly label: string;
  readonly link: string;
  readonly kind: 'block' | 'tx' | 'address' | 'asset';
}

export const HERO_CHAINS: readonly HeroChain[] = [
  { id: 'bitcoin', name: 'Bitcoin', logo: '/resources/universe/chains/bitcoin.svg', link: '/' },
  { id: 'dogecoin', name: 'Dogecoin', logo: '/resources/universe/chains/dogecoin.png', link: '/dogecoin' },
  { id: 'zcash', name: 'Zcash', logo: '/resources/universe/chains/zcash.png', link: '/zcash' },
];

export const HERO_EXAMPLES: readonly HeroExample[] = [
  { label: 'Genesis block', link: '/block/000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f', kind: 'block' },
  { label: 'First payment', link: '/tx/f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16', kind: 'tx' },
  { label: 'Satoshi’s address', link: '/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', kind: 'address' },
  { label: 'Runes', link: '/protocols/runes', kind: 'asset' },
];

// Teal for the cheap bulk of a block, a few warmer cells for the urgent ones,
// matching the fee colours used on the block strip below.
const CELL_COLOURS = ['#007565', '#007962', '#007d5d', '#008056', '#00834f', '#008645', '#18883a', '#a87300', '#c85300'];
export const FORMING_CELLS: readonly { readonly colour: string; readonly delay: string }[] =
  Array.from({ length: 36 }, (_, i) => {
    const row = Math.floor(i / 6);
    const warm = (i * 7) % 36 < 4;
    const colour = warm ? CELL_COLOURS[7 + (i % 2)] : CELL_COLOURS[(i * 5 + row) % 7];
    // Fill from the bottom row up, like a block filling with transactions.
    const order = (5 - row) * 6 + (i % 6);
    return { colour, delay: `${order * 90}ms` };
  });

export interface HeroWhy {
  readonly label: string;
  readonly body: string;
  readonly link: string;
  readonly icon: 'live' | 'asset' | 'wallet' | 'agent';
  /** Real marks that preview what is inside: protocol logos or chain logos. */
  readonly logos?: readonly { readonly src: string; readonly tile?: 'light' | 'dark' }[];
}

export const HERO_WHY: readonly HeroWhy[] = [
  { label: 'Blocks', body: 'Live fees and blocks', link: '/blocks', icon: 'live' },
  {
    label: 'Assets', body: 'Ordinals, Runes, BRC-20', link: '/protocols', icon: 'asset',
    logos: [
      { src: '/resources/universe/protocols/ordinals.svg', tile: 'dark' },
      { src: '/resources/universe/protocols/runes.png', tile: 'dark' },
      { src: '/resources/universe/protocols/brc20.png', tile: 'light' },
    ],
  },
  {
    label: 'Portfolio', body: 'Free. No account.', link: '/portfolio', icon: 'wallet',
    logos: [
      { src: '/resources/universe/chains/bitcoin.svg' },
      { src: '/resources/universe/chains/dogecoin.png' },
      { src: '/resources/universe/chains/zcash.png' },
    ],
  },
  { label: 'AI agents', body: 'Connect your AI', link: '/agents', icon: 'agent' },
];

/**
 * The first thing a visitor sees on the home page: what this is, the four
 * numbers people come for, the chains it covers and one-click examples.
 */
@Component({
  selector: 'app-home-hero',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './home-hero.component.html',
  styleUrls: ['./home-hero.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeHeroComponent implements OnInit {
  readonly chains = HERO_CHAINS;
  readonly examples = HERO_EXAMPLES;
  readonly why = HERO_WHY;
  stats$: Observable<HeroStats>;

  constructor(private stateService: StateService) {}

  ngOnInit(): void {
    this.stats$ = combineLatest([
      this.stateService.difficultyAdjustment$.pipe(startWith(null)),
      this.stateService.chainTip$.pipe(map(h => (h > 0 ? h : null)), startWith(null)),
      this.stateService.recommendedFees$.pipe(map(f => (f ? f.fastestFee : null)), startWith(null)),
      this.stateService.mempoolInfo$.pipe(map(m => (m ? m.size : null)), startWith(null)),
      this.stateService.blocks$.pipe(
        map(blocks => [...blocks].sort((x, y) => y.height - x.height).slice(0, 3)),
        startWith([]),
      ),
      interval(30000).pipe(startWith(0)),
    ]).pipe(
      map(([da, height, fee, unconfirmed, newest]) => ({
        difficultyChange: da && Number.isFinite(da.difficultyChange) ? da.difficultyChange : null,
        retargetAt: da && da.estimatedRetargetDate ? da.estimatedRetargetDate : null,
        height,
        fee,
        unconfirmed,
        settled: newest.map(b => ({
          height: b.height,
          poolName: b.extras?.pool?.name || null,
          poolSlug: b.extras?.pool?.slug || null,
          minutesAgo: b.timestamp ? Math.max(0, Math.floor((Date.now() / 1000 - b.timestamp) / 60)) : null,
        })),
      })),
    );
  }

  /** Cells of the forming block, each with a fee colour and a fill delay. */
  readonly cells = FORMING_CELLS;
  /** Pending transactions drifting toward the forming block. */
  readonly drops = [0, 1, 2, 3, 4, 5, 6, 7];

  trackByHeight(_: number, block: SettledBlock): number {
    return block.height;
  }

  trackByLabel(_: number, item: { label?: string; id?: string }): string {
    return item.label || item.id || '';
  }
}
