import { ChangeDetectionStrategy, ChangeDetectorRef, Component, HostListener, OnInit, OnDestroy } from '@angular/core';
import { Observable, Subscription, combineLatest, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { BlockExtended } from '@interfaces/node-api.interface';
import { WebsocketService } from '@app/services/websocket.service';
import { MempoolInfo, FeeEstimateSnapshot } from '@interfaces/websocket.interface';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { ThemeService } from '@app/services/theme.service';
import { hasValidFiatRate } from '@app/shared/fiat-conversions';

@Component({
  selector: 'app-clock',
  templateUrl: './clock.component.html',
  styleUrls: ['./clock.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClockComponent implements OnInit, OnDestroy {
  hideStats: boolean = false;
  /** Kiosk controls: shown on arrival and on any movement, then fade so the clock stays clean. */
  hideControls: boolean = false;
  idle: boolean = false;
  isFullscreen: boolean = false;
  canFullscreen: boolean = typeof document !== 'undefined' && !!document.documentElement?.requestFullscreen;
  get kioskUrls(): { home: string; mempool: string; mined: string } {
    const url = (path: string) => this.relativeUrlPipe?.transform(path) ?? path;
    return { home: url('/'), mempool: url('/clock/mempool/0'), mined: url('/clock/mined/0') };
  }
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  mode: 'mempool' | 'mined' = 'mined';
  blockIndex: number;
  pageSubscription: Subscription;
  querySubscription: Subscription;
  blocksSubscription: Subscription;
  feeEstimate$: Observable<FeeEstimateSnapshot>;
  mempoolInfo$: Observable<MempoolInfo>;
  /** True only when this deployment has a price; the clock hides the price corner otherwise. */
  priceAvailable$: Observable<boolean>;
  blocks: BlockExtended[] = [];
  clockSize: number = 300;
  chainWidth: number = 384;
  chainHeight: number = 60;
  blockStyle;
  blockSizerStyle;
  wrapperStyle;
  limitWidth: number;
  limitHeight: number;

  gradientColors = {
    '': ['var(--mainnet-alt)', 'var(--primary)'],
    liquid: ['var(--liquid)', 'var(--testnet-alt)'],
    'liquidtestnet': ['var(--liquidtestnet)', 'var(--liquidtestnet-alt)'],
    testnet: ['var(--testnet)', 'var(--testnet-alt)'],
    testnet4: ['var(--testnet)', 'var(--testnet-alt)'],
    signet: ['var(--signet)', 'var(--signet-alt)'],
    regtest: ['var(--regtest)', 'var(--regtest-alt)'],
  };

  constructor(
    public stateService: StateService,
    private websocketService: WebsocketService,
    private route: ActivatedRoute,
    private router: Router,
    private relativeUrlPipe: RelativeUrlPipe,
    private cd: ChangeDetectorRef,
    private themeService: ThemeService,
  ) {
    this.querySubscription = this.route.queryParams.subscribe((params) => {
      this.hideStats = params && params.stats === 'false';
      this.hideControls = params && params.controls === 'false';
      this.limitWidth = Number.parseInt(params.width) || null;
      this.limitHeight = Number.parseInt(params.height) || null;
    });
  }

  ngOnInit(): void {
    this.resizeCanvas();
    this.wake();
    const rates$: Observable<Record<string, number> | null> = this.stateService.conversions$ ?? of(null);
    const currency$: Observable<string> = this.stateService.fiatCurrency$ ?? of('USD');
    this.priceAvailable$ = combineLatest([rates$, currency$]).pipe(
      map(([rates, currency]: [Record<string, unknown> | null, string]) => hasValidFiatRate(rates, currency, this.stateService.network)),
      distinctUntilChanged(),
    );
    this.websocketService.want(['blocks', 'stats', 'mempool-blocks']);

    this.blocksSubscription = this.stateService.blocks$
      .subscribe((blocks) => {
        this.blocks = blocks.slice(0, 16);
        if (this.blocks[this.blockIndex]) {
          this.blockStyle = this.getStyleForBlock(this.blocks[this.blockIndex]);
        }
        this.cd.markForCheck();
      });

    /**
     * IMPLEMENTATION-HANDOFF [API-05] API-05-FEES-CLOCK | F-FE-001 | FAIL.
     * This is the second consumer of the same unqualified fee replay used by
     * FeesBoxComponent; clock.component.html renders fastestFee with no age.
     * 1. Migrate the fee display to StateService.feeEstimate$ and the exact
     *    API-05-FEES-CONTRACT; retain the clock layout and numeric units.
     * 2. Render stale/unavailable/syncing state with original observation and
     *    clear another network's snapshot immediately. Share recovery with the
     *    main feed; do not open another socket or poll from the clock.
     * 3. Add PROPOSED NEW clock.component.spec.ts for cached init, disconnect,
     *    empty indicators, network switch and valid recovery; include responsive
     *    clock rendering after the shared fee-estimate tests. Run targeted
     *    npm test, frontend lint/build and actual Signet consumer readback.
     * Prerequisites API-01..API-04 plus producer/state changes in API-05.
     * Evidence: frontend-source-reproductions.json and FeesBox source path.
     * Rollback producer and every fee consumer together; no stale bare replay.
     */
    this.feeEstimate$ = this.stateService.feeEstimate$;
    this.mempoolInfo$ = this.stateService.mempoolInfo$;

    this.pageSubscription = this.route.paramMap.pipe(
      switchMap((params: ParamMap) => {
        const rawMode: string = params.get('mode');
        const mode = rawMode === 'mempool' ? 'mempool' : 'mined';
        const rawIndex = params.get('index') ?? '';
        const parsedIndex = /^\d+$/.test(rawIndex) ? Number(rawIndex) : NaN;
        const index = Number.isSafeInteger(parsedIndex) && parsedIndex >= 0 ? parsedIndex : 0;
        if (mode !== rawMode || rawIndex !== String(index)) {
          this.router.navigate([this.relativeUrlPipe.transform('/clock'), mode, index], {
            replaceUrl: true, queryParamsHandling: 'preserve', preserveFragment: true,
          });
        }
        return of({
          mode,
          index,
        });
      }),
      tap((page: { mode: 'mempool' | 'mined', index: number }) => {
        this.mode = page.mode;
        this.blockIndex = page.index;
        if (this.blocks[this.blockIndex]) {
          this.blockStyle = this.getStyleForBlock(this.blocks[this.blockIndex]);
        }
        this.cd.markForCheck();
      })
    ).subscribe();
  }

  @HostListener('document:mousemove')
  @HostListener('document:touchstart')
  @HostListener('document:keydown')
  wake(): void {
    if (this.idle) { this.idle = false; this.cd.markForCheck(); }
    if (this.idleTimer) { clearTimeout(this.idleTimer); }
    this.idleTimer = setTimeout(() => { this.idle = true; this.cd.markForCheck(); }, 3500);
  }

  @HostListener('document:fullscreenchange')
  onFullscreenChange(): void {
    this.isFullscreen = typeof document !== 'undefined' && !!document.fullscreenElement;
    this.cd.markForCheck();
  }

  toggleFullscreen(): void {
    if (typeof document === 'undefined') { return; }
    const done = document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
    done?.catch?.(() => undefined);
  }

  cycleTheme(): void {
    this.themeService?.cycleTheme();
    this.cd.markForCheck();
  }

  ngOnDestroy(): void {
    if (this.idleTimer) { clearTimeout(this.idleTimer); }
    this.querySubscription?.unsubscribe();
    this.pageSubscription?.unsubscribe();
    this.blocksSubscription?.unsubscribe();
  }

  /** Retain a valid requested index; missing observed data is not block zero. */
  get selectedBlock(): BlockExtended | null {
    if (this.mode === 'mempool') {
      const configured = this.stateService.env.MEMPOOL_BLOCKS_AMOUNT;
      const capacity = Number.isSafeInteger(configured) && configured > 0 ? configured : 8;
      if (this.blockIndex >= capacity) {return null;}
      return this.blocks[0] ?? null;
    }
    return this.blocks[this.blockIndex] ?? null;
  }

  retryFees(): void {
    if (this.stateService.feeEstimate$.value.status === 'syncing') {return;}
    this.websocketService.reconnectWebsocket();
  }

  getStyleForBlock(block: BlockExtended): { background: string } {
    const greenBackgroundHeight = 100 - (block.weight / this.stateService.env.BLOCK_WEIGHT_UNITS) * 100;

    return {
      background: `repeating-linear-gradient(
        var(--secondary),
        var(--secondary) ${greenBackgroundHeight}%,
        ${this.gradientColors[''][0]} ${Math.max(greenBackgroundHeight, 0)}%,
        ${this.gradientColors[''][1]} 100%
      )`,
    };
  }

  @HostListener('window:resize', ['$event'])
  resizeCanvas(): void {
    const windowWidth = this.limitWidth || window.innerWidth || 800;
    const windowHeight = this.limitHeight || window.innerHeight || 800;
    this.chainWidth = windowWidth;
    this.chainHeight = Math.max(60, windowHeight / 8);
    this.clockSize = Math.min(800, windowWidth, windowHeight - (1.4 * this.chainHeight));
    const size = Math.ceil(this.clockSize / 75) * 75;
    const margin = (this.clockSize - size) / 2;
    this.blockSizerStyle = {
      transform: `translate(${margin}px, ${margin}px)`,
      width: `${size}px`,
      height: `${size}px`,
    };
    this.wrapperStyle = {
      '--clock-width': `${this.clockSize}px`,
      '--chain-height': `${this.chainHeight}px`,
      'width': this.limitWidth ? `${this.limitWidth}px` : undefined,
      'height': this.limitHeight ? `${this.limitHeight}px` : undefined,
    };
    this.cd.markForCheck();
  }
}
