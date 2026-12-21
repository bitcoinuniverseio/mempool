import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, Input, LOCALE_ID, OnDestroy, OnInit, HostBinding } from '@angular/core';
import { echarts, EChartsOption } from '@app/graphs/echarts';
import { BehaviorSubject, Subscription, combineLatest, fromEvent } from 'rxjs';
import { debounceTime, distinctUntilChanged, map, startWith } from 'rxjs/operators';
import { ApiService } from '@app/services/api.service';
import { SeoService } from '@app/services/seo.service';
import { formatNumber } from '@angular/common';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { selectPowerOfTen } from '@app/bitcoin.utils';
import { StorageService } from '@app/services/storage.service';
import { MiningService } from '@app/services/mining.service';
import { download } from '@app/shared/graphs.utils';
import { ActivatedRoute } from '@angular/router';
import { StateService } from '@app/services/state.service';
import { seoDescriptionNetwork } from '@app/shared/common.utils';
import { AmountShortenerPipe } from '@app/shared/pipes/amount-shortener.pipe';
import { chartChrome, chartDataZoomStyle, rampStops } from '@app/shared/chart-theme';
import { LoadState, trackedLoadState } from '@app/shared/load-state';

interface HashrateSummary {
  blockCount: number;
  currentDifficulty: number;
  currentHashrate: number;
  /** Number of hashrate samples, so an empty range is not read as a failure. */
  hashrateCount: number;
}

@Component({
  selector: 'app-hashrate-chart',
  templateUrl: './hashrate-chart.component.html',
  styleUrls: ['./hashrate-chart.component.scss'],
  styles: [`
    .loadingGraphs {
      position: absolute;
      top: 50%;
      left: calc(50% - 15px);
      z-index: 99;
    }
  `],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HashrateChartComponent implements OnInit, OnDestroy {
  @Input() tableOnly = false;
  @Input() widget = false;
  @Input() height: number = 300;
  @Input() right: number | string = 45;
  @Input() left: number | string = 75;

  miningWindowPreference: string;
  radioGroupForm: UntypedFormGroup;

  chartOptions: EChartsOption = {};
  chartInitOptions = {
    renderer: 'svg',
  };

  @HostBinding('attr.dir') dir = 'ltr';

  state: LoadState<HashrateSummary> = { status: 'loading' };
  formatNumber = formatNumber;
  timespan = '';
  chartInstance: any = undefined;
  network = '';

  private retry$ = new BehaviorSubject<number>(0);
  private subscriptions: Subscription[] = [];
  /** The last body rendered, so a resize can redraw without a refetch. */
  private lastBody: any = null;

  constructor(
    @Inject(LOCALE_ID) public locale: string,
    private cd: ChangeDetectorRef,
    private seoService: SeoService,
    private apiService: ApiService,
    private formBuilder: UntypedFormBuilder,
    private storageService: StorageService,
    private miningService: MiningService,
    private route: ActivatedRoute,
    private amountShortenerPipe: AmountShortenerPipe,
    public stateService: StateService
  ) {
  }

  ngOnInit(): void {
    this.stateService.networkChanged$.subscribe((network) => this.network = network);

    let firstRun = true;

    if (this.widget) {
      this.miningWindowPreference = '1y';
    } else {
      this.seoService.setTitle($localize`:@@3510fc6daa1d975f331e3a717bdf1a34efa06dff:Hashrate & Difficulty`);
      this.seoService.setDescription($localize`:@@meta.description.bitcoin.graphs.hashrate:See hashrate and difficulty for the Bitcoin${seoDescriptionNetwork(this.network)} network visualized over time.`);
      this.miningWindowPreference = this.miningService.getDefaultTimespan('3m');
    }
    this.radioGroupForm = this.formBuilder.group({ dateSpan: this.miningWindowPreference });
    this.radioGroupForm.controls.dateSpan.setValue(this.miningWindowPreference);

    this.subscriptions.push(
      this.route.fragment.subscribe((fragment) => {
        if (['1m', '3m', '6m', '1y', '2y', '3y', 'all'].indexOf(fragment) > -1) {
          this.radioGroupForm.controls.dateSpan.setValue(fragment, { emitEvent: false });
        }
      }),
    );

    const dateSpan$ = this.radioGroupForm.get('dateSpan').valueChanges.pipe(
      startWith(this.radioGroupForm.controls.dateSpan.value),
      distinctUntilChanged(),
      map((timespan: string) => {
        if (!this.widget && !firstRun) {
          this.storageService.setValue('miningWindowPreference', timespan);
        }
        this.timespan = timespan;
        firstRun = false;
        this.miningWindowPreference = timespan;
        return timespan;
      }),
    );

    // The tip and the range each used to start their own request, so a page
    // load fired two. One combined trigger fires one, and the debounce
    // coalesces the burst of tips around a new block.
    const chainTip$ = this.stateService.chainTip$.pipe(
      distinctUntilChanged(),
      debounceTime(1000),
      startWith(0),
    );

    const trigger$ = combineLatest([dateSpan$, chainTip$, this.retry$]).pipe(
      map(([timespan, tip, attempt]) => timespan + ':' + tip + ':' + attempt),
    );

    this.subscriptions.push(
      trackedLoadState(
        trigger$,
        (key) => this.apiService.getHistoricalHashrate$(key.split(':')[0]).pipe(
          map((response: any) => this.summarise(response)),
        ),
        { isEmpty: (summary) => summary.hashrateCount === 0 },
      ).subscribe((state) => {
        this.state = state;
        this.cd.markForCheck();
        if (this.hashrates) {
          this.scheduleChartResize();
        }
      }),
    );

    // A resize only changes how the same numbers are drawn, so it redraws from
    // the last body instead of asking the backend again.
    this.subscriptions.push(
      fromEvent(window, 'resize').pipe(debounceTime(200)).subscribe(() => {
        if (this.lastBody) {
          this.renderChart(this.lastBody);
          this.cd.markForCheck();
        }
      }),
    );
  }

  ngOnDestroy(): void {
    for (const subscription of this.subscriptions) {
      subscription.unsubscribe();
    }
    this.subscriptions = [];
  }

  /** The summary currently on screen, fresh or stale, or null when there is none. */
  get hashrates(): HashrateSummary | null {
    return this.state.status === 'data' || this.state.status === 'stale' ? this.state.value : null;
  }

  onRetry(): void {
    this.retry$.next(this.retry$.value + 1);
  }

  /** Draws the response and reduces it to the numbers the header shows. */
  private summarise(response: any): HashrateSummary {
    const data = response.body;
    this.lastBody = data;
    this.renderChart(data);
    return {
      blockCount: parseInt(response.headers.get('x-total-count'), 10),
      currentDifficulty: data.currentDifficulty,
      currentHashrate: data.currentHashrate,
      hashrateCount: Array.isArray(data.hashrates) ? data.hashrates.length : 0,
    };
  }

  private renderChart(data: any): void {
    // always include the latest difficulty
    if (data.difficulty.length && data.difficulty[data.difficulty.length - 1].difficulty !== data.currentDifficulty) {
      data.difficulty.push({
        timestamp: Date.now() / 1000,
        difficulty: data.currentDifficulty
      });
    }

    // We generate duplicated data point so the tooltip works nicely
    const diffFixed = [];
    let diffIndex = 1;
    let hashIndex = 0;
    while (hashIndex < data.hashrates.length) {
      if (diffIndex >= data.difficulty.length) {
        while (hashIndex < data.hashrates.length) {
          diffFixed.push({
            timestamp: data.hashrates[hashIndex].timestamp,
            difficulty: data.difficulty.length > 0 ?  data.difficulty[data.difficulty.length - 1].difficulty : null
          });
          ++hashIndex;
        }
        diffIndex++;
        break;
      }

      while (hashIndex < data.hashrates.length && diffIndex < data.difficulty.length &&
        data.hashrates[hashIndex].timestamp <= data.difficulty[diffIndex].time
      ) {
        diffFixed.push({
          timestamp: data.hashrates[hashIndex].timestamp,
          difficulty: data.difficulty[diffIndex - 1].difficulty
        });
        ++hashIndex;
      }
      ++diffIndex;
    }

    while (diffIndex <= data.difficulty.length) {
      diffFixed.push({
        timestamp: data.difficulty[diffIndex - 1].time,
        difficulty: data.difficulty[diffIndex - 1].difficulty
      });
      diffIndex++;
    }

    const maResolution = 15;
    const hashrateMa = [];
    for (let i = maResolution - 1; i < data.hashrates.length; ++i) {
      let avg = 0;
      for (let y = maResolution - 1; y >= 0; --y) {
        avg += data.hashrates[i - y].avgHashrate;
      }
      avg /= maResolution;
      hashrateMa.push([data.hashrates[i].timestamp * 1000, avg]);
    }

    this.prepareChartOptions({
      hashrates: data.hashrates.map(val => [val.timestamp * 1000, val.avgHashrate]),
      difficulty: diffFixed.map(val => [val.timestamp * 1000, val.difficulty]),
      hashrateMa: hashrateMa,
    });
  }

  prepareChartOptions(data) {
    let title: object;
    if (data.hashrates.length === 0) {
      title = {
        textStyle: {
          color: 'grey',
          fontSize: 15
        },
        text: $localize`:@@23555386d8af1ff73f297e89dd4af3f4689fb9dd:Indexing blocks`,
        left: 'center',
        top: 'center'
      };
    }

    this.chartOptions = {
      title: title,
      animation: false,
      color: [
        new echarts.graphic.LinearGradient(0, 0, 0, 0.65, rampStops('scale', '99')),
        chartChrome().series[3],
        new echarts.graphic.LinearGradient(0, 0, 0, 0.65, rampStops('scale')),
      ],
      grid: {
        height: (this.widget && this.height) ? this.height - 30 : undefined,
        top: this.widget ? 20 : 40,
        bottom: this.widget ? 30 : 70,
        right: this.right,
        left: this.left,
      },
      tooltip: {
        show: !this.isMobile() || !this.widget,
        trigger: 'axis',
        axisPointer: {
          type: 'line'
        },
        backgroundColor: chartChrome().surface,
        borderRadius: 4,
        shadowColor: chartChrome().markBorder,
        textStyle: {
          color: 'var(--tooltip-grey)',
          align: 'left',
        },
        borderColor: chartChrome().markBorder,
        formatter: (ticks) => {
          let hashrateString = '';
          let difficultyString = '';
          let hashrateStringMA = '';

          for (const tick of ticks) {
            if (tick.seriesIndex === 0) { // Hashrate
              hashrateString = `${tick.marker} ${tick.seriesName}: ${this.amountShortenerPipe.transform(tick.data[1], 3, 'H/s', false, true)}<br>`;
            } else if (tick.seriesIndex === 1) { // Difficulty
              const difficulty = tick.data[1];
              if (difficulty === null) {
                difficultyString = `${tick.marker} ${tick.seriesName}: No data<br>`;
              } else {
                difficultyString = `${tick.marker} ${tick.seriesName}: ${this.amountShortenerPipe.transform(tick.data[1], 2, '', false)}<br>`;
              }
            } else if (tick.seriesIndex === 2) { // Hashrate MA
              hashrateStringMA = `${tick.marker} ${tick.seriesName}: ${this.amountShortenerPipe.transform(tick.data[1], 3, 'H/s', false, true)}<br>`;
            }
          }

          const date = new Date(ticks[0].data[0]).toLocaleDateString(this.locale, { year: 'numeric', month: 'short', day: 'numeric' });

          return `
            <b style="color: white; margin-left: 2px">${date}</b><br>
            <span>${difficultyString}</span>
            <span>${hashrateString}</span>
            <span>${hashrateStringMA}</span>
          `;
        }
      },
      xAxis: data.hashrates.length === 0 ? undefined : {
        type: 'time',
        splitNumber: (this.isMobile() || this.widget) ? 5 : 10,
        axisLabel: {
          hideOverlap: true,
        }
      },
      legend: (this.widget || data.hashrates.length === 0) ? undefined : {
        data: [
          {
            name: $localize`:@@79a9dc5b1caca3cbeb1733a19515edacc5fc7920:Hashrate`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
          {
            name: $localize`:@@25148835d92465353fc5fe8897c27d5369978e5a:Difficulty`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
          {
            name: $localize`Hashrate (MA)`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
        ],
        selected: JSON.parse(this.storageService?.getValue('hashrate_difficulty_legend') || 'null') ?? {
          '$localize`:@@79a9dc5b1caca3cbeb1733a19515edacc5fc7920:Hashrate`': true,
          '$localize`::Difficulty`': this.network === '',
          '$localize`Hashrate (MA)`': true,
        },
      },
      yAxis: data.hashrates.length === 0 ? undefined : [
        {
          min: (value) => {
            const selectedPowerOfTen: any = selectPowerOfTen(value.min);
            const newMin = Math.floor(value.min / selectedPowerOfTen.divider / 10);
            return newMin * selectedPowerOfTen.divider * 10;
          },
          max: (value) => {
            return value.max;
          },
          type: 'value',
          axisLabel: {
            color: chartChrome().label,
            formatter: (val): string => {
              return this.amountShortenerPipe.transform(val, 3, 'H/s', false, true).toString();
            },
            showMinLabel: false,
            showMaxLabel: false,
          },
          splitLine: {
            lineStyle: {
              type: 'dotted',
              color: 'var(--transparent-fg)',
              opacity: 0.25,
            }
          },
        },
        {
          type: 'value',
          position: 'right',
          min: (value) => {
            const firstYAxisMin = this.chartInstance.getModel().getComponent('yAxis', 0).axis.scale.getExtent()[0];
            if (firstYAxisMin === Infinity) {
              return value.min;
            }
            const selectedPowerOfTen: any = selectPowerOfTen(firstYAxisMin);
            const newMin = Math.floor(firstYAxisMin / selectedPowerOfTen.divider / 10);
            return 600 / 2 ** 32 * newMin * selectedPowerOfTen.divider * 10;
          },
          max: (value) => {
            const firstYAxisMax = this.chartInstance.getModel().getComponent('yAxis', 0).axis.scale.getExtent()[1];
            const scaledMax = 600 / 2 ** 32 * firstYAxisMax;
            return Math.max(scaledMax, value.max);
          },
          axisLabel: {
            color: chartChrome().label,
            formatter: (val): string => {
              if (this.stateService.network === 'signet') {
                return `${val}`;
              }
              return this.amountShortenerPipe.transform(val, 3, '', false, true).toString();
            },
            showMinLabel: false,
            showMaxLabel: false,
          },
          splitLine: {
            show: false,
          }
        }
      ],
      series: data.hashrates.length === 0 ? [] : [
        {
          zlevel: 0,
          yAxisIndex: 0,
          name: $localize`:@@79a9dc5b1caca3cbeb1733a19515edacc5fc7920:Hashrate`,
          showSymbol: false,
          symbol: 'none',
          data: data.hashrates,
          type: 'line',
          lineStyle: {
            width: 1,
          },
        },
        {
          zlevel: 1,
          yAxisIndex: 1,
          name: $localize`:@@25148835d92465353fc5fe8897c27d5369978e5a:Difficulty`,
          showSymbol: false,
          symbol: 'none',
          data: data.difficulty,
          type: 'line',
          lineStyle: {
            width: 2,
            type: 'dashed',
          }
        },
        {
          zlevel: 2,
          name: $localize`Hashrate (MA)`,
          showSymbol: false,
          symbol: 'none',
          data: data.hashrateMa,
          type: 'line',
          smooth: true,
          lineStyle: {
            width: 3,
          }
        }
      ],
      dataZoom: this.widget ? null : [{
        type: 'inside',
        realtime: true,
        zoomLock: true,
        maxSpan: 100,
        minSpan: 5,
        moveOnMouseMove: false,
      }, {
        showDetail: false,
        show: true,
        type: 'slider',
        ...chartDataZoomStyle(),
        brushSelect: false,
        realtime: true,
        left: 20,
        right: 15,
        selectedDataBackground: {
          lineStyle: {
            color: chartChrome().markBorder,
            opacity: 0.45,
          },
          areaStyle: {
            opacity: 0,
          }
        },
      }],
    };
  }

  onChartInit(ec) {
    this.chartInstance = ec;

    this.chartInstance.on('legendselectchanged', (e) => {
      this.storageService.setValue('hashrate_difficulty_legend', JSON.stringify(e.selected));
    });
    this.scheduleChartResize();
  }

  private scheduleChartResize(): void {
    if (!this.stateService.isBrowser) {
      return;
    }
    const resize = () => {
      if (this.chartInstance && !this.chartInstance.isDisposed?.()) {
        this.chartInstance.resize();
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(resize);
    } else {
      resize();
    }
  }

  isMobile() {
    return (window.innerWidth <= 767.98);
  }

  onSaveChart() {
    // @ts-ignore
    const prevBottom = this.chartOptions.grid.bottom;
    const now = new Date();
    // @ts-ignore
    this.chartOptions.grid.bottom = 30;
    this.chartOptions.backgroundColor = 'var(--active-bg)';
    this.chartInstance.setOption(this.chartOptions);
    download(this.chartInstance.getDataURL({
      pixelRatio: 2,
      excludeComponents: ['dataZoom'],
    }), `hashrate-difficulty-${this.timespan}-${Math.round(now.getTime() / 1000)}.svg`);
    // @ts-ignore
    this.chartOptions.grid.bottom = prevBottom;
    this.chartOptions.backgroundColor = 'none';
    this.chartInstance.setOption(this.chartOptions);
  }
}
