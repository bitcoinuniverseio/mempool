import { AfterViewChecked, ChangeDetectionStrategy, Component, ElementRef, HostBinding, Input, OnChanges, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, map, shareReplay, switchMap } from 'rxjs';
import { HubArtComponent } from '@app/universe/hub/hub-art.component';
import {
  ChainShowcaseService, ShowcaseArt, ShowcaseChain, ShowcaseCollection, ShowcaseReading, ShowcaseToken,
} from './chain-showcase.service';

interface ChainLook {
  readonly name: string;
  readonly coin: string;
  readonly logo: string;
  readonly title: string;
  readonly lede: string;
  readonly accent: string;
  readonly accentRgb: string;
  readonly accentSoft: string;
  readonly accentHover: string;
  readonly protocols: ReadonlyArray<{ readonly id: string; readonly name: string; readonly logo: string | null }>;
  readonly tokenTabs: ReadonlyArray<{ readonly kind: 'tokens' | 'runes'; readonly label: string; readonly logo: string }>;
  readonly artTitle: string;
}

const LOOKS: Record<ShowcaseChain, ChainLook> = {
  zcash: {
    name: 'Zcash',
    coin: 'ZEC',
    logo: '/resources/universe/chains/zcash.png',
    title: $localize`:@@mempool.show.zcash-title:Everything built on\u00a0Zcash.`,
    lede: $localize`:@@mempool.show.lede:Collections, tokens and art, live.`,
    accent: '#f4b728',
    accentRgb: '244, 183, 40',
    accentSoft: '#fbe3a6',
    accentHover: '#ffc94d',
    protocols: [
      { id: 'zerdinals', name: 'Zordinals', logo: '/resources/universe/protocols/zerdinals.svg' },
      { id: 'zrc20', name: 'ZRC-20', logo: '/resources/universe/protocols/zrc20.svg' },
      { id: 'zrunes', name: 'ZRunes', logo: '/resources/universe/protocols/zrunes.svg' },
    ],
    tokenTabs: [
      { kind: 'tokens', label: 'ZRC-20', logo: '/resources/universe/protocols/zrc20.svg' },
      { kind: 'runes', label: 'ZRunes', logo: '/resources/universe/protocols/zrunes.svg' },
    ],
    artTitle: $localize`:@@mempool.show.fresh:Fresh on chain`,
  },
  dogecoin: {
    name: 'Dogecoin',
    coin: 'DOGE',
    logo: '/resources/universe/chains/dogecoin.png',
    title: $localize`:@@mempool.show.doge-title:Everything built on\u00a0Dogecoin.`,
    lede: $localize`:@@mempool.show.lede:Collections, tokens and art, live.`,
    accent: '#d9b23b',
    accentRgb: '217, 178, 59',
    accentSoft: '#f3e2a4',
    accentHover: '#ebc655',
    protocols: [
      { id: 'doginals', name: 'Doginals', logo: '/resources/universe/protocols/doginals.svg' },
      { id: 'drc20', name: 'DRC-20', logo: '/resources/universe/protocols/drc20.svg' },
      { id: 'doge-tap', name: 'TAP', logo: '/resources/universe/protocols/tap-doge.svg' },
      { id: 'dunes', name: 'Dunes', logo: null },
    ],
    tokenTabs: [
      { kind: 'tokens', label: 'DRC-20', logo: '/resources/universe/protocols/drc20.svg' },
    ],
    artTitle: $localize`:@@mempool.show.traded:Just traded`,
  },
};

interface OrbitItem {
  readonly key: string;
  readonly label: string;
  readonly image: string | null;
  readonly link: string | null;
  readonly href: string | null;
}

/** Collections with real artwork lead; the rest keep their order after them. */
export function artFirst<T extends { readonly collections: readonly ShowcaseCollection[] } | null | undefined>(reading: T): T {
  if (!reading) {return reading;}
  const withArt = reading.collections.filter(c => c.image);
  // With enough real artwork, the row needs no letter tiles at all.
  const collections = withArt.length >= 5 ? withArt : [...withArt, ...reading.collections.filter(c => !c.image)];
  return { ...reading, collections };
}

const TOKEN_ROWS = 10;

/**
 * Zcash's and Dogecoin's own first screen: their collections, tokens,
 * art and protocols, with real artwork, in the same shape as
 * Bitcoin's. `part` splits it around the block cubes: the stage goes above
 * them, the sections below. Live block stats are projected into the stage.
 */
@Component({
  selector: 'app-chain-showcase',
  standalone: true,
  imports: [CommonModule, RouterModule, HubArtComponent],
  templateUrl: './chain-showcase.component.html',
  styleUrls: ['../hub/universe-showcase.component.scss', './chain-showcase.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChainShowcaseComponent implements OnChanges, AfterViewChecked {
  /** Words the template chooses between. */
  readonly say = {
    noTokens: $localize`:@@mempool.show.no-tokens:No tokens yet.`,
    tokensOff: $localize`:@@mempool.show.tokens-off:Tokens are not loading right now.`,
    newTab: $localize`:@@mempool.show.new-tab: (opens a new tab)`,
  };
  @Input({ required: true }) chain!: ShowcaseChain;
  @Input() part: 'all' | 'stage' | 'sections' = 'all';
  @ViewChild('rail') rail?: ElementRef<HTMLElement>;

  @HostBinding('style.--stage-accent') get accent(): string { return this.look.accent; }
  @HostBinding('style.--stage-accent-rgb') get accentRgb(): string { return this.look.accentRgb; }
  @HostBinding('style.--stage-accent-soft') get accentSoft(): string { return this.look.accentSoft; }
  @HostBinding('style.--stage-accent-hover') get accentHover(): string { return this.look.accentHover; }

  look: ChainLook = LOOKS.zcash;
  readonly skeleton = Array.from({ length: 5 });
  /** As many as the rows that come, so the list keeps its height. */
  readonly rowSkeleton = Array.from({ length: TOKEN_ROWS });
  readonly artSkeleton = Array.from({ length: 24 });

  private readonly chain$ = new BehaviorSubject<ShowcaseChain>('zcash');
  readonly tab$ = new BehaviorSubject<'tokens' | 'runes'>('tokens');

  readonly data$: Observable<ShowcaseReading> = this.chain$.pipe(
    switchMap(chain => this.showcase.showcase$(chain)),
    map(artFirst),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly orbit$: Observable<{ inner: OrbitItem[]; outer: OrbitItem[] }> = this.data$.pipe(
    map(data => {
      const inner: OrbitItem[] = this.look.protocols.filter(p => p.logo).map(p => ({
        key: 'p-' + p.id, label: p.name, image: p.logo, link: this.protocolLink(p.id), href: null,
      }));
      const outer: OrbitItem[] = [];
      for (const c of data?.collections || []) {
        if (c.image && outer.length < 12) {
          outer.push({ key: 'c-' + c.id, label: c.name, image: c.image, link: null, href: this.collectionHref(c) });
        }
      }
      for (const a of data?.art || []) {
        if (outer.length >= 12) {break;}
        outer.push({ key: 'a-' + a.id, label: a.label || this.artLabel(a), image: a.image, link: this.inscriptionLink(a), href: null });
      }
      return { inner, outer };
    }),
  );

  readonly tokens$: Observable<{ kind: 'tokens' | 'runes'; rows: ShowcaseToken[] | null | undefined }> = this.tab$.pipe(
    switchMap(kind => this.data$.pipe(map(data => ({
      kind,
      rows: data === undefined ? undefined : data === null ? null : (kind === 'runes' ? data.runes : data.tokens).slice(0, TOKEN_ROWS),
    })))),
  );

  constructor(private showcase: ChainShowcaseService) {}

  ngOnChanges(): void {
    this.look = LOOKS[this.chain] || LOOKS.zcash;
    if (this.chain$.value !== this.chain) {
      this.tab$.next('tokens');
      this.chain$.next(this.chain);
    }
  }

  retry(): void {
    this.showcase.forget(this.chain);
    this.chain$.next(this.chain);
  }

  selectTab(kind: 'tokens' | 'runes'): void {
    this.tab$.next(kind);
  }

  /** The arrows only show when there is something to scroll to. */
  ngAfterViewChecked(): void {
    const el = this.rail?.nativeElement;
    el?.parentElement?.classList.toggle('fits', el.scrollWidth <= el.clientWidth + 1);
  }

  /** Free lines under a short list where it has two columns. */
  wideRoom(rows: number): number { return Math.ceil(TOKEN_ROWS / 2) - Math.ceil(rows / 2); }

  tokensLink(kind: string): string[] {
    return ['/' + this.chain, 'protocols', kind === 'runes' ? 'zrunes' : (this.chain === 'zcash' ? 'zrc20' : 'drc20')];
  }

  scrollRail(direction: 1 | -1): void {
    const el = this.rail?.nativeElement;
    if (!el) {return;}
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' });
  }

  scrollTo(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protocolLink(id: string): string {
    return `/${this.chain}/protocols/${id}`;
  }

  /** Zcash collections are read by our own indexer; Doginals collections open on the chain's marketplace. */
  collectionHref(c: ShowcaseCollection): string | null {
    return c.market || c.website || null;
  }

  collectionLink(c: ShowcaseCollection): string | null {
    return this.chain === 'zcash' ? this.protocolLink('zerdinals') : null;
  }

  /** The name as it is: the router encodes it, whatever characters it holds. */
  tokenReference(t: ShowcaseToken): string {
    return t.protocol === 'zrunes' ? t.id : t.tick;
  }

  tokenHref(t: ShowcaseToken): string | null {
    if (this.chain === 'zcash') {return null;}
    return `https://doggy.market/drc-20/${encodeURIComponent(t.id)}`;
  }

  inscriptionLink(a: ShowcaseArt): string {
    return `/${this.chain}/tx/${a.id.replace(/i\d+$/, '')}`;
  }

  artLabel(a: ShowcaseArt): string {
    if (a.label) {return a.label;}
    if (a.number !== null && a.number !== undefined) {return `#${this.count(a.number)}`;}
    return a.height ? $localize`:@@mempool.show.block:Block ${this.count(a.height)}:INTERPOLATION:` : $localize`:@@mempool.show.inscription:Inscription`;
  }

  count(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {return '?';}
    const abs = Math.abs(value);
    if (abs >= 1e9) {return (value / 1e9).toFixed(abs >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';}
    if (abs >= 1e6) {return (value / 1e6).toFixed(abs >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';}
    if (abs >= 1e4) {return (value / 1e3).toFixed(abs >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';}
    return Math.round(value).toLocaleString('en-US');
  }

  coin(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {return '?';}
    if (value >= 1000) {return this.count(value);}
    if (value >= 1) {return value.toLocaleString('en-US', { maximumFractionDigits: 2 });}
    if (value >= 0.01) {return value.toLocaleString('en-US', { maximumFractionDigits: 4 });}
    if (value >= 0.0001) {return value.toLocaleString('en-US', { maximumSignificantDigits: 2 });}
    if (value <= 0) {return '0';}
    // Tiny meme-token prices: 0.0₁₀52 instead of 5.2e-11 (subscript = count of zeros).
    let zeros = Math.max(0, -Math.floor(Math.log10(value)) - 1);
    let scaled = Math.round(value * Math.pow(10, zeros + 2));
    if (scaled >= 100) { zeros -= 1; scaled = Math.round(scaled / 10); }
    const digits = String(scaled).padStart(2, '0').slice(0, 2).replace(/0$/, '');
    const sub = String(zeros).split('').map((d) => '₀₁₂₃₄₅₆₇₈₉'[+d]).join('');
    return `0.0${sub}${digits}`;
  }

  percent(value: number | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {return '';}
    const pct = value * 100;
    return `${pct > 0 ? '+' : ''}${Math.abs(pct) >= 10 ? pct.toFixed(0) : pct.toFixed(1)}%`;
  }

  trackKey(_: number, item: { key: string }): string { return item.key; }
  trackId(_: number, item: { id: string }): string { return item.id; }
}
