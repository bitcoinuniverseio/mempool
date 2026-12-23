import { ChangeDetectionStrategy, Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subject, Subscription, catchError, combineLatest, defer, map, merge, of, startWith, switchMap, take, tap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { ZcashPrivacySummary } from '@app/universe/universe.types';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TrendChart, compactZec, trendChart } from './zcash-trend';

interface PrivacyViewModel {
  readonly kind: 'loading' | 'ready' | 'error';
  readonly summary?: ZcashPrivacySummary;
  readonly message?: string;
}

interface PoolRow {
  readonly id: string;
  readonly name: string;
  readonly note: string;
  readonly amount: string;
  readonly exact: string;
  readonly share: string;
}

const PRIVATE_ORDER = ['ironwood', 'orchard', 'sapling', 'sprout'];
const NOTES: Readonly<Record<string, string>> = {
  ironwood: $localize`:@@universe.zcash.pool-ironwood:Private, newest`,
  orchard: $localize`:@@universe.zcash.pool-orchard:Private`,
  sapling: $localize`:@@universe.zcash.pool-sapling:Private, closing`,
  sprout: $localize`:@@universe.zcash.pool-sprout:Private, retired`,
  transparent: $localize`:@@universe.zcash.pool-public:Anyone can see these`,
  lockbox: $localize`:@@universe.zcash.pool-lockbox:Held for development`,
  fdldf: $localize`:@@universe.zcash.pool-fdldf:Held for legal costs`,
};

@Component({
  selector: 'app-zcash-privacy',
  templateUrl: './zcash-privacy.component.html',
  styleUrls: ['../product-page.scss', './zcash-privacy.component.scss'],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZcashPrivacyComponent implements OnInit, OnDestroy {
  private readonly retries = new Subject<void>();
  private subscription?: Subscription;
  private readonly state = new BehaviorSubject<PrivacyViewModel>({ kind: 'loading' });
  readonly vm$: Observable<PrivacyViewModel> = this.state.asObservable();

  /** Drawn when it arrives. The page is complete without it. */
  readonly trend$: Observable<TrendChart | null>;
  /** The date under the pointer, or null for the latest one. */
  marked: number | null = null;
  allUpgrades = false;

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    private network: StateService,
  ) {
    this.seo.setTitle('Zcash privacy');
    this.trend$ = defer(() => combineLatest([this.api.getZcashPrivateTrend$(), this.state])).pipe(
      map(([trend, view]) => trendChart(trend, view.summary)), catchError(() => of(null)));
  }

  ngOnInit(): void {
    this.subscription = merge(this.retries, this.network.networkChanged$).pipe(startWith(null), switchMap(() => {
      this.state.next({kind: 'loading'});
      return defer(() => this.api.getZcashPrivacySummary$()).pipe(take(1), tap(summary => {
        if (!validZcashSummary(summary)) throw Error('Malformed Zcash pool evidence');
        this.state.next({kind: 'ready', summary});
      }), catchError(err => {
        this.state.next({kind: 'error', message: loadFailureMessage(classifyLoadFailure(err))});
        return of(null);
      }));
    })).subscribe();
  }

  retry(): void {this.retries.next();}
  ngOnDestroy(): void {this.subscription?.unsubscribe(); this.retries.complete(); this.state.complete();}
  zec(value: string): string {const amount = BigInt(value); return `${amount / 100000000n}.${(amount % 100000000n).toString().padStart(8, '0')}`;}
  short(value: string): string {return compactZec(value);}
  share(summary: ZcashPrivacySummary): string {return Number(summary.shieldedPercentage).toFixed(1);}

  /** Private pools first, newest first, then everything else from large to small. */
  rows(summary: ZcashPrivacySummary): PoolRow[] {
    const rank = (id: string): number => {const at = PRIVATE_ORDER.indexOf(id); return at < 0 ? PRIVATE_ORDER.length : at;};
    return summary.pools.filter(pool => BigInt(pool.balanceZat) > 0n)
      .sort((a, b) => rank(a.id) - rank(b.id) || (BigInt(b.balanceZat) > BigInt(a.balanceZat) ? 1 : -1))
      .map(pool => ({
        id: pool.id,
        name: pool.id === 'transparent' ? $localize`:@@universe.zcash.pool-public-name:Public` : pool.id === 'fdldf' ? $localize`:@@universe.zcash.pool-fdldf-name:Legal fund` : pool.name,
        note: NOTES[pool.id] ?? '',
        amount: compactZec(pool.balanceZat),
        exact: pool.balanceZec + ' ZEC',
        share: Number(pool.percentageOfSupply) < 0.1 ? '<0.1' : Number(pool.percentageOfSupply).toFixed(1),
      }));
  }

  byId(_: number, row: PoolRow): string {return row.id;}
  weight(summary: ZcashPrivacySummary, id: string): number {return Number(summary.pools.find(pool => pool.id === id)?.percentageOfSupply ?? 0);}

  /** Newest first. An upgrade without a date has not happened. */
  upgrades(summary: ZcashPrivacySummary) {
    return summary.upgrades.filter(upgrade => upgrade.activationHeight !== null && upgrade.activationHeight <= summary.tipHeight).slice().reverse();
  }

  mark(event: PointerEvent, chart: TrendChart): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (box.width > 0) this.marked = chart.nearest((event.clientX - box.left) / box.width);
  }

  step(event: KeyboardEvent, chart: TrendChart): void {
    const last = chart.points.length - 1;
    const from = this.marked ?? last;
    const next = {ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: last}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    this.marked = Math.min(last, Math.max(0, next));
  }
}

export function validZcashSummary(value: ZcashPrivacySummary): boolean {
  const genesis: Record<string, string> = {mainnet: '00040fe8ec8471911baa1db1266ea15dd06b4a8a5c453883c000b031973dce08', testnet: '05a60a92d99d85997cce3b87616c089f6124d7342af37106edc76126334a2c38'};
  if (!value || value.schema !== 'zcash-node-accounting-v1' || !['mainnet', 'testnet'].includes(value.network) || !Number.isSafeInteger(value.tipHeight) || value.tipHeight < 0
    || !value.source || value.source.genesis !== genesis[value.network] || !['zcashd', 'zebra'].includes(value.source.implementation) || !/^[0-9a-f]{64}$/.test(value.source.tipHash) || !/^[0-9a-f]{8}$/.test(value.source.branchId) || !/^[0-9a-f]{8}$/.test(value.source.nextBranchId) || !Number.isFinite(Date.parse(value.source.observedAt))
    || !/^(0|[1-9][0-9]{0,15})$/.test(value.nodeAccountedSupplyZat) || !/^(0|[1-9][0-9]{0,15})$/.test(value.totalShieldedSupplyZat)
    || value.totalCirculatingSupplyZat !== null || value.historyStatus !== 'unavailable' || value.recentFlows !== null || !Array.isArray(value.pools) || !Array.isArray(value.upgrades)) return false;
  const ids = new Set<string>(); let total = 0n; let shielded = 0n;
  for (const upgrade of value.upgrades) {
    if (!upgrade || typeof upgrade.name !== 'string' || !/^0x[0-9a-f]{8}$/.test(upgrade.branchId) || upgrade.activationHeight !== null && (!Number.isSafeInteger(upgrade.activationHeight) || upgrade.activationHeight < 0)
      || !Array.isArray(upgrade.features) || upgrade.features.some(feature => typeof feature !== 'string') || upgrade.network !== value.network || upgrade.observation !== false) return false;
  }
  for (const pool of value.pools) {
    if (!pool || typeof pool.id !== 'string' || !/^[a-z][a-z0-9_-]{0,23}$/.test(pool.id) || ids.has(pool.id) || !/^(0|[1-9][0-9]{0,15})$/.test(pool.balanceZat) || pool.txCount !== null) return false;
    ids.add(pool.id); const amount = BigInt(pool.balanceZat); total += amount;
    if (pool.balanceZec !== `${amount / 100000000n}.${(amount % 100000000n).toString().padStart(8, '0')}` || typeof pool.shielded !== 'boolean' || pool.shielded !== ['sprout', 'sapling', 'orchard', 'ironwood'].includes(pool.id) || pool.monitored !== null && typeof pool.monitored !== 'boolean' || !/^\d{1,3}\.\d{2}$/.test(pool.percentageOfSupply)) return false;
    if (['sprout', 'sapling', 'orchard', 'ironwood'].includes(pool.id)) shielded += amount;
  }
  const supply = BigInt(value.nodeAccountedSupplyZat);
  const percentage = (amount: bigint) => {const hundredths = supply === 0n ? 0n : amount * 10000n / supply; return `${hundredths / 100n}.${(hundredths % 100n).toString().padStart(2, '0')}`;};
  if (value.shieldedPercentage !== percentage(shielded) || value.pools.some(pool => pool.percentageOfSupply !== percentage(BigInt(pool.balanceZat)))) return false;
  return /^\d{1,3}\.\d{2}$/.test(value.shieldedPercentage) && ['transparent', 'sprout', 'sapling', 'orchard', 'lockbox'].every(id => ids.has(id)) && (value.source.implementation !== 'zebra' || ids.has('ironwood'))
    && total === BigInt(value.nodeAccountedSupplyZat) && shielded === BigInt(value.totalShieldedSupplyZat);
}
