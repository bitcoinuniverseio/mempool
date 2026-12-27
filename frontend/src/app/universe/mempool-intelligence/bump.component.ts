import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Observable, Subscription, combineLatest, distinctUntilChanged, filter, of, startWith } from 'rxjs';
import { Recommendedfees } from '@interfaces/websocket.interface';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { BumpPlan } from './mempool-intelligence.types';
import { BumpFileComponent } from './bump-file.component';
import {
  laneSpots,
  MAX_TARGET,
  readTarget,
  Recommendation,
  recommend,
  TARGET_PRESETS,
  warningsFor,
} from './bump-view';
import { formatFeerate, formatSats, formatVsize, shorten } from './cluster-format';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** How long the full price check may take before the simple answer is shown. */
export const ESTIMATE_AFTER_MS = 2500;

/** How long the three speeds may take before the page points to typing one. */
export const SPEEDS_LATE_MS = 8000;

const SPEEDS = [
  { key: 'next', label: $localize`:@@mempool.bump.speed-next:Next block`, hint: $localize`:@@mempool.bump.speed-next-hint:about 10 min` },
  { key: 'half', label: $localize`:@@mempool.bump.speed-half:Soon`, hint: $localize`:@@mempool.bump.speed-half-hint:about 30 min` },
  { key: 'hour', label: $localize`:@@mempool.bump.speed-hour:Within an hour`, hint: $localize`:@@mempool.bump.speed-hour-hint:about 1 hour` },
];

/**
 * What it would cost to make an unconfirmed transaction confirm sooner.
 *
 * The page prices both routes and says which is cheaper, or which is closed
 * and why. For a wallet without a "Speed up" button it can also make the
 * unsigned file (bump-file.component.ts). It never signs and never sends.
 *
 * The target rate lives in the query string, so a plan can be linked to and
 * a reload does not lose it.
 */
@Component({
  selector: 'app-bump',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, FormsModule, RouterModule, BumpFileComponent],
  templateUrl: './bump.component.html',
  styleUrls: ['./bump-answer.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BumpComponent implements OnInit, OnDestroy {
  txid = '';
  target: number | null = null;
  /** What is in the box, which may not yet be a rate. */
  targetInput = '';
  plan: BumpPlan | null = null;
  recommendation: Recommendation | null = null;
  warnings: string[] = [];
  error: string | null = null;
  loading = false;

  readonly presets = TARGET_PRESETS;
  /** Live rates for three familiar speeds; the fastest is picked for you on arrival. */
  speeds: { key: string; label: string; hint: string; rate: number }[] = [];
  /** The same three speeds by name, shown while their rates are on the way. */
  readonly expected = SPEEDS;
  speedsLate = false;
  private lateTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * When the full plan cannot be priced, the transaction's own size and fee
   * still answer the main question: is it already fast enough, and roughly
   * how much more would it take.
   */
  estimate: { rate: number; extraSats: number; replaceable: boolean } | null = null;
  private estimateSubscription: Subscription | null = null;
  private slow: ReturnType<typeof setTimeout> | null = null;
  private feesSubscription: Subscription | null = null;
  readonly maxTarget = MAX_TARGET;

  private routeSubscription: Subscription | null = null;
  private planSubscription: Subscription | null = null;

  /** The rate this page chose by itself, until somebody picks one. */
  private followed: number | null = null;

  constructor(
    private api: UniverseApiService,
    private seo: SeoService,
    private route: ActivatedRoute,
    private router: Router,
    private cd: ChangeDetectorRef,
    private network: StateService,
    private electrs?: ElectrsApiService,
  ) {}

  ngOnInit(): void {
    this.seo.setTitle($localize`:@@mempool.bump.title:Speed up`);
    this.routeSubscription = combineLatest([this.route.paramMap,this.route.queryParamMap,this.network.networkChanged$.pipe(startWith(this.network.network),distinctUntilChanged())]).subscribe(([params,query]) => {
      this.clearPlan();
      this.txid = params.get('txid') ?? '';
      this.readQueryTarget(query.get('targetFeerate'));
    });
    this.lateTimer = setTimeout(() => { this.speedsLate = true; this.cd.markForCheck(); }, SPEEDS_LATE_MS);
    const fees$: Observable<Recommendedfees | null> = this.network.recommendedFees$ ?? of(null);
    this.feesSubscription = fees$.pipe(filter((fees): fees is Recommendedfees => !!fees)).subscribe(fees => {
      const rates = [fees.fastestFee, fees.halfHourFee, fees.hourFee];
      const seen = new Set<number>();
      // When the mempool is quiet the three speeds share one rate; show it once.
      this.speeds = SPEEDS
        .map((speed, i) => ({ ...speed, rate: Math.min(MAX_TARGET, Math.max(1, Math.ceil(Number(rates[i]) || 1))) }))
        .filter(speed => !seen.has(speed.rate) && !!seen.add(speed.rate));
      this.followNextBlock();
      this.cd.markForCheck();
    });
  }

  /**
   * With no rate in the address, aim for the next block, and keep aiming for
   * it as fees move. Picking a speed ends that.
   */
  private followNextBlock(): void {
    const next = this.speeds[0]?.rate;
    const untouched = this.target === null && !this.error && !this.route.snapshot?.queryParamMap?.get('targetFeerate');
    // A half-typed rate belongs to the person typing it.
    const following = this.followed !== null && this.target === this.followed && String(this.targetInput) === String(this.target);
    if (!next || next === this.target || !(untouched || following)) { return; }
    this.followed = next;
    this.router.navigate([], { relativeTo: this.route, queryParams: { targetFeerate: next }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    this.planSubscription?.unsubscribe();
    this.feesSubscription?.unsubscribe();
    if (this.lateTimer !== null) { clearTimeout(this.lateTimer); }
    this.dropEstimate();
  }

  private readQueryTarget(raw: string | null): void {
    const parsed = readTarget(raw);
    if (parsed === null) {
      // No rate is a real state, not an error: the page asks for one rather
      // than choosing a rate on somebody's behalf.
      this.target = null;
      this.targetInput=raw||'';
      this.plan = null;
      this.recommendation = null;
      this.warnings = [];
      this.error = raw ? $localize`:@@mempool.bump.bad-target:Type a number from 1 up.` : null;
      this.cd.markForCheck();
      return;
    }
    this.target = parsed;
    this.targetInput = String(parsed);
    this.load();
  }

  trackBySpeed(_: number, speed: { key: string }): string { return speed.key; }

  isSpeedRate(rate: number): boolean { return this.speeds.some(speed => speed.rate === rate); }

  /** Puts the rate in the address, which is what then triggers the load. */
  choose(rate: number): void {
    this.followed = null;
    this.clearPlan();
    if(rate===this.target){this.targetInput=String(rate);this.load();return;}
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { targetFeerate: rate },
      queryParamsHandling: 'merge',
    });
  }

  submitTyped(): void {
    this.clearPlan();
    const parsed = readTarget(this.targetInput);
    if (parsed === null) {
      this.error = $localize`:@@mempool.bump.bad-typed:Type a number from 1 to ${this.maxTarget}:max:.`;
      return;
    }
    this.choose(parsed);
  }

  private load(): void {
    this.clearPlan();
    if (!this.txid || this.target === null) { return; }
    if(!/^[0-9a-f]{64}$/i.test(this.txid)){this.error=$localize`:@@mempool.bump.bad-txid:Enter a complete transaction ID.`;return;}
    this.loading = true;
    this.error = null;
    this.planSubscription?.unsubscribe();
    // A price check that hangs must not keep the simple answer back.
    this.slow = setTimeout(() => this.loadEstimate(), ESTIMATE_AFTER_MS);
    this.planSubscription = this.api.getBumpPlan$(this.txid, this.target).subscribe({
      next: (plan) => {
        if(!plan || plan.txid!==this.txid || plan.targetFeerate!==this.target || typeof plan.alreadyAtTarget!=='boolean' ||
          typeof plan.rbf?.available!=='boolean' || typeof plan.cpfp?.available!=='boolean' || !Array.isArray(plan.rbf.evictedTxids)) {
          this.loading=false;this.error=$localize`:@@mempool.bump.unavailable:Not available right now.`;this.cd.markForCheck();return;
        }
        this.dropEstimate();
        this.plan = plan;
        this.recommendation = recommend(plan);
        this.warnings = plan.alreadyAtTarget ? [] : warningsFor(plan);
        this.loading = false;
        this.cd.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.plan = null;
        this.recommendation = null;
        this.warnings = [];
        this.error = $localize`:@@mempool.bump.failed:We could not price this payment.`;
        if (!this.estimate) { this.loadEstimate(); } else { this.error = null; }
        this.cd.markForCheck();
      },
    });
  }

  private dropEstimate(): void {
    if (this.slow !== null) { clearTimeout(this.slow); this.slow = null; }
    this.estimateSubscription?.unsubscribe(); this.estimateSubscription = null; this.estimate = null;
  }

  private loadEstimate(): void {
    if (this.slow !== null) { clearTimeout(this.slow); this.slow = null; }
    const txid = this.txid, target = this.target;
    if (!this.electrs || !txid || target === null) { return; }
    this.estimateSubscription?.unsubscribe();
    this.estimateSubscription = this.electrs.getTransaction$(txid).subscribe({
      next: tx => {
        if (txid !== this.txid || target !== this.target || !tx || tx.status?.confirmed) { return; }
        const vsize = Number(tx.weight) / 4, fee = Number(tx.fee);
        if (!(vsize > 0) || !Number.isFinite(fee) || fee < 0) { return; }
        this.estimate = {
          rate: Math.round((fee / vsize) * 100) / 100,
          extraSats: Math.max(0, Math.ceil(target * vsize - fee)),
          replaceable: (tx.vin || []).some(vin => typeof vin.sequence === 'number' && vin.sequence < 0xfffffffe),
        };
        this.error = null;
        this.cd.markForCheck();
      },
      error: () => undefined,
    });
  }

  clearPlan(): void {this.dropEstimate();this.planSubscription?.unsubscribe();this.planSubscription=null;this.plan=null;this.recommendation=null;this.warnings=[];this.error=null;this.loading=false;this.cd.markForCheck();}

  /** The answer in one place, from the full plan or from the simpler estimate. */
  get state(): { fast: boolean; rate: number; target: number; at: number; goalAt: number } | null {
    const target = this.plan?.targetFeerate ?? this.target;
    const rate = this.plan?.currentFeerate ?? this.estimate?.rate;
    if (rate === undefined || target === null) { return null; }
    const fast = this.plan ? this.plan.alreadyAtTarget : this.estimate!.extraSats === 0;
    return { fast, rate, target, ...laneSpots(rate, target) };
  }

  laneLabel(rate: number, target: number): string {
    return $localize`:@@mempool.bump.lane:It pays ${this.plain(rate)}:rate: sat/vB. This speed needs ${this.plain(target)}:target: sat/vB.`;
  }

  sats(value: number | null): string {
    return value === null ? $localize`:@@mempool.bump.unknown:unknown` : formatSats(value);
  }

  vsize(value: number | null): string {
    return value === null ? $localize`:@@mempool.bump.unknown2:unknown` : formatVsize(value);
  }

  rate(value: number): string {
    return formatFeerate(value);
  }

  /** A rate for the picture: at most two decimals, and none that are zero. */
  plain(value: number): string {
    return String(Math.round(value * 100) / 100);
  }

  short(value: string): string {
    return shorten(value);
  }

  trackByIndex(index: number): number {
    return index;
  }
}
