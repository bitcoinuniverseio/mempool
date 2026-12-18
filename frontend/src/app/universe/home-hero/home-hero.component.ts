import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Observable, combineLatest, interval, map, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';

interface HeroStats {
  readonly difficultyChange: number | null;
  readonly retargetAt: number | null;
  readonly height: number | null;
  readonly fee: number | null;
  readonly unconfirmed: number | null;
  readonly pool: { readonly name: string; readonly slug: string } | null;
  readonly minutesAgo: number | null;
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

export interface HeroWhy {
  readonly label: string;
  readonly body: string;
  readonly link: string;
  readonly icon: 'live' | 'asset' | 'wallet' | 'agent';
}

export const HERO_WHY: readonly HeroWhy[] = [
  { label: 'Blocks', body: 'Every block and fee, as it happens', link: '/blocks', icon: 'live' },
  { label: 'Assets', body: 'Inscriptions, Runes and more', link: '/protocols', icon: 'asset' },
  { label: 'Portfolio', body: 'Track wallets. No account needed', link: '/portfolio', icon: 'wallet' },
  { label: 'AI agents', body: 'Plug in your AI tools', link: '/agents', icon: 'agent' },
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
        map(blocks => blocks.reduce((top, b) => (!top || b.height > top.height ? b : top), null)),
        startWith(null),
      ),
      interval(30000).pipe(startWith(0)),
    ]).pipe(
      map(([da, height, fee, unconfirmed, tip]) => ({
        difficultyChange: da && Number.isFinite(da.difficultyChange) ? da.difficultyChange : null,
        retargetAt: da && da.estimatedRetargetDate ? da.estimatedRetargetDate : null,
        height,
        fee,
        unconfirmed,
        pool: tip?.extras?.pool?.slug ? { name: tip.extras.pool.name, slug: tip.extras.pool.slug } : null,
        minutesAgo: tip?.timestamp ? Math.max(0, Math.floor((Date.now() / 1000 - tip.timestamp) / 60)) : null,
      })),
    );
  }

  trackByLabel(_: number, item: { label?: string; id?: string }): string {
    return item.label || item.id || '';
  }
}
