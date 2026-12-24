import { Subject as ScopeSubject } from 'rxjs';
import { lightningReadScope } from '../lightning-read-scope';
import { ChangeDetectionStrategy, Component, Inject, Input, LOCALE_ID, OnInit, HostBinding, OnChanges, SimpleChanges , OnDestroy } from '@angular/core';
import { echarts, EChartsOption, LineSeriesOption } from '@app/graphs/echarts';
import { Observable } from 'rxjs';
import { map, startWith, tap } from 'rxjs/operators';
import { formatNumber } from '@angular/common';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { StorageService } from '@app/services/storage.service';
import { MiningService } from '@app/services/mining.service';
import { download } from '@app/shared/graphs.utils';
import { SeoService } from '@app/services/seo.service';
import { LightningApiService } from '@app/lightning/lightning-api.service';
import { AmountShortenerPipe } from '@app/shared/pipes/amount-shortener.pipe';
import { isMobile } from '@app/shared/common.utils';
import { StateService } from '@app/services/state.service';
import { chartChrome, chartDataZoomStyle, rampStops } from '@app/shared/chart-theme';

@Component({
  selector: 'app-nodes-networks-chart',
  templateUrl: './nodes-networks-chart.component.html',
  styleUrls: ['./nodes-networks-chart.component.scss'],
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
export class NodesNetworksChartComponent implements OnDestroy, OnInit, OnChanges {
  @Input() height: number = 150;
  @Input() right: number | string = 45;
  @Input() left: number | string = 45;
  @Input() widget = false;

  miningWindowPreference: string;
  radioGroupForm: UntypedFormGroup;

  chartOptions: EChartsOption = {};
  loadError: string | null = null;
  private readonly retry$ = new ScopeSubject<void>();
  private readonly destroy$ = new ScopeSubject<void>();
  private destroyed = false;
  chartInitOptions = {
    renderer: 'svg',
  };

  @HostBinding('attr.dir') dir = 'ltr';

  nodesNetworkObservable$: Observable<any>;
  isLoading = true;
  formatNumber = formatNumber;
  timespan = '';
  chartInstance: any = undefined;

  chartData: any;
  maxYAxis: number;

  constructor(
    @Inject(LOCALE_ID) public locale: string,
    private seoService: SeoService,
    private lightningApiService: LightningApiService,
    private formBuilder: UntypedFormBuilder,
    private storageService: StorageService,
    private miningService: MiningService,
    public stateService: StateService,
    private amountShortenerPipe: AmountShortenerPipe,
  ) {
  }

  retry(): void { if (!this.destroyed && this.loadError && !this.isLoading) { this.retry$.next(); } }
  ngOnDestroy(): void { this.destroyed = true; this.destroy$.next(); this.destroy$.complete(); this.retry$.complete(); }

  ngOnInit(): void {
    let firstRun = true;

    if (this.widget) {
      this.miningWindowPreference = '3y';
    } else {
      this.seoService.setTitle($localize`:@@b420668a91f8ebaf6e6409c4ba87f1d45961d2bd:Lightning Nodes Per Network`);
      this.seoService.setDescription($localize`:@@meta.description.lightning.nodes-network:See the number of Lightning network nodes visualized over time by network: clearnet only (IPv4, IPv6), darknet (Tor, I2p, cjdns), and both.`);
      this.miningWindowPreference = this.miningService.getDefaultTimespan('all');
    }
    this.radioGroupForm = this.formBuilder.group({ dateSpan: this.miningWindowPreference });
    this.radioGroupForm.controls.dateSpan.setValue(this.miningWindowPreference);

    this.nodesNetworkObservable$ = lightningReadScope(this.radioGroupForm.get('dateSpan').valueChanges.pipe(startWith(this.miningWindowPreference)),
      this.stateService.networkChanged$, this.retry$, this.destroy$, (timespan) => {
        this.timespan = timespan;
        if (!this.widget && !firstRun) {
          this.storageService.setValue('lightningWindowPreference', timespan);
        }
        firstRun = false;
        this.miningWindowPreference = timespan;
        this.isLoading = true;
        return this.lightningApiService.cachedRequest(this.lightningApiService.listStatistics$, 250, timespan)
          .pipe(
            tap((response:any) => {
              const data = response.body;
              this.chartData = {
                tor_nodes: data.map(val => [val.added * 1000, val.tor_nodes]),
                clearnet_nodes: data.map(val => [val.added * 1000, val.clearnet_nodes]),
                unannounced_nodes: data.map(val => [val.added * 1000, val.unannounced_nodes]),
                clearnet_tor_nodes: data.map(val => [val.added * 1000, val.clearnet_tor_nodes]),
              };
              this.maxYAxis = 0;
              for (const day of data) {
                this.maxYAxis = Math.max(this.maxYAxis, day.tor_nodes + day.clearnet_nodes + day.unannounced_nodes + day.clearnet_tor_nodes);
              }
              this.maxYAxis = Math.ceil(this.maxYAxis / 3000) * 3000;
              this.prepareChartOptions(this.chartData, this.maxYAxis);
              this.isLoading = false;
            }),
            map((response) => {
              return {
                days: parseInt(response.headers.get('x-total-count'), 10),
              };
            }),
          );
      }, () => { this.loadError = null; this.isLoading = true; this.chartOptions = {}; if (!this.chartInstance?.isDisposed?.()) { this.chartInstance?.clear(); } this.chartData = undefined; this.maxYAxis = undefined;  },
      () => { this.loadError = 'Lightning node network history is unavailable from the selected source. Retry when it is available.'; },
      () => { this.isLoading = false; }
    );
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.height && this.chartData && this.maxYAxis != null) {
      this.prepareChartOptions(this.chartData, this.maxYAxis);
    }
  }

  prepareChartOptions(data, maxYAxis): void {
    let title: object;
    if (!this.widget && data.tor_nodes.length === 0) {
      title = {
        textStyle: {
          color: chartChrome().label,
          fontSize: 15
        },
        text: $localize`:@@af1176facd00a0580509fb2900ab0cf7f9b39ae7:Indexing in progress`,
        left: 'center',
        top: 'center',
      };
    } else if (this.widget && data.tor_nodes.length > 0) {
      title = {
        textStyle: {
          color: chartChrome().label,
          fontSize: 11
        },
        text: $localize`:@@b420668a91f8ebaf6e6409c4ba87f1d45961d2bd:Lightning Nodes Per Network`,
        left: 'center',
        top: 0,
        zlevel: 10,
      };
    }

    const series: LineSeriesOption[] = [
      {
        zlevel: 1,
        yAxisIndex: 0,
        name: $localize`:@@e5d8bb389c702588877f039d72178f219453a72d:Unknown`,
        showSymbol: false,
        symbol: 'none',
        data: data.unannounced_nodes,
        type: 'line',
        lineStyle: {
          width: 2,
        },
        areaStyle: {
          opacity: 0.5,
        },
        stack: 'Total',
        color: new echarts.graphic.LinearGradient(0, 0.75, 0, 1, rampStops('a', 'AA')),

        smooth: false,
      },
      {
        zlevel: 1,
        yAxisIndex: 0,
        name: $localize`Clearnet and Darknet`,
        showSymbol: false,
        symbol: 'none',
        data: data.clearnet_tor_nodes,
        type: 'line',
        lineStyle: {
          width: 2,
        },
        areaStyle: {
          opacity: 0.5,
        },
        stack: 'Total',
        color: new echarts.graphic.LinearGradient(0, 0.75, 0, 1, rampStops('b', 'AA')),
        smooth: false,
      },
      {
        zlevel: 1,
        yAxisIndex: 0,
        name: $localize`Clearnet Only (IPv4, IPv6)`,
        showSymbol: false,
        symbol: 'none',
        data: data.clearnet_nodes,
        type: 'line',
        lineStyle: {
          width: 2,
        },
        areaStyle: {
          opacity: 0.5,
        },
        stack: 'Total',
        color: new echarts.graphic.LinearGradient(0, 0.75, 0, 1, rampStops('c', 'AA')),
        smooth: false,
      },
      {
        zlevel: 1,
        yAxisIndex: 0,
        name: $localize`Darknet Only (Tor, I2P, cjdns)`,
        showSymbol: false,
        symbol: 'none',
        data: data.tor_nodes,
        type: 'line',
        lineStyle: {
          width: 2,
        },
        areaStyle: {
          opacity: 0.5,
        },
        stack: 'Total',
        color: new echarts.graphic.LinearGradient(0, 0.75, 0, 1, rampStops('a', 'AA')),
        smooth: false,
      },
    ];

    this.chartOptions = {
      title: title,
      animation: false,
      grid: {
        height: this.widget ? ((this.height || 120) - 60) : undefined,
        top: this.widget ? 20 : 40,
        bottom: this.widget ? 0 : 70,
        right: (isMobile() && this.widget) ? 35 : this.right,
        left: (isMobile() && this.widget) ? 40 :this.left,
      },
      tooltip: {
        show: !isMobile() || !this.widget,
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
        formatter: (ticks): string => {
          let total = 0;
          const date = new Date(ticks[0].data[0]).toLocaleDateString(this.locale, { year: 'numeric', month: 'short', day: 'numeric' });
          let tooltip = `<b style="color: var(--u-text-primary); margin-left: 2px">${date}</b><br>`;

          for (const tick of ticks.reverse()) {
            if (tick.seriesName.indexOf('ignored') !== -1) {
              continue;
            }
            if (tick.seriesIndex === 0) { // Tor
              tooltip += `${tick.marker} ${tick.seriesName}: ${formatNumber(tick.data[1], this.locale, '1.0-0')}`;
            } else if (tick.seriesIndex === 1) { // Clearnet
              tooltip += `${tick.marker} ${tick.seriesName}: ${formatNumber(tick.data[1], this.locale, '1.0-0')}`;
            } else if (tick.seriesIndex === 2) { // Unannounced
              tooltip += `${tick.marker} ${tick.seriesName}: ${formatNumber(tick.data[1], this.locale, '1.0-0')}`;
            } else if (tick.seriesIndex === 3) { // Tor + Clearnet
              tooltip += `${tick.marker} ${tick.seriesName}: ${formatNumber(tick.data[1], this.locale, '1.0-0')}`;
            }
            tooltip += `<br>`;
            total += tick.data[1];
          }
          tooltip += `<b>Total:</b> ${formatNumber(total, this.locale, '1.0-0')} nodes`;

          return tooltip;
        }
      },
      xAxis: data.tor_nodes.length === 0 ? undefined : {
        type: 'time',
        splitNumber: (isMobile() || this.widget) ? 5 : 10,
        axisLabel: {
          hideOverlap: true,
        }
      },
      legend: this.widget || data.tor_nodes.length === 0 ? undefined : {
        padding: 10,
        data: [
          {
            name: $localize`Darknet Only (Tor, I2P, cjdns)`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
          {
            name: $localize`Clearnet Only (IPv4, IPv6)`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
          {
            name: $localize`Clearnet and Darknet`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
          {
            name: $localize`:@@e5d8bb389c702588877f039d72178f219453a72d:Unknown`,
            inactiveColor: chartChrome().label,
            textStyle: {
              color: chartChrome().label,
            },
            icon: 'roundRect',
          },
        ],
        selected: this.widget ? undefined : JSON.parse(this.storageService.getValue('nodes_networks_legend'))  ?? {
          '$localize`Darknet Only (Tor, I2P, cjdns)`': true,
          '$localize`Clearnet Only (IPv4, IPv6)`': true,
          '$localize`Clearnet and Darknet`': true,
          '$localize`:@@e5d8bb389c702588877f039d72178f219453a72d:Unknown`': true,
        }
      },
      yAxis: data.tor_nodes.length === 0 ? undefined : [
        {
          type: 'value',
          position: 'left',
          axisLabel: {
            color: chartChrome().label,
            formatter: (val: number): string => {
              if (this.widget) {
                return `${this.amountShortenerPipe.transform(val, 0)}`;
              } else {
                return `${formatNumber(Math.round(val), this.locale, '1.0-0')}`;
              }
            }
          },
          splitLine: {
            lineStyle: {
              type: 'dotted',
              color: 'var(--transparent-fg)',
              opacity: 0.25,
            },
          },
          min: 0,
          interval: 3000,
        },
        {
          type: 'value',
          position: 'right',
          axisLabel: {
            color: chartChrome().label,
            formatter: (val: number): string => {
              if (this.widget) {
                return `${this.amountShortenerPipe.transform(val, 0)}`;
              } else {
                return `${formatNumber(Math.round(val), this.locale, '1.0-0')}`;
              }
            }
          },
          splitLine: {
            lineStyle: {
              type: 'dotted',
              color: 'var(--transparent-fg)',
              opacity: 0.25,
            },
          },
          min: 0,
          interval: 3000,
        }
      ],
      series: data.tor_nodes.length === 0 ? [] : series.concat(series.map((serie) => {
        // We create dummy duplicated series so when we use the data zoom, the y axis
        // both scales properly
        const invisibleSerie = {...serie};
        invisibleSerie.name = 'ignored' + Math.random().toString();
        invisibleSerie.stack = 'ignored';
        invisibleSerie.yAxisIndex = 1;
        invisibleSerie.lineStyle = {
          opacity: 0,
        };
        invisibleSerie.areaStyle = {
          opacity: 0,
        };
        return invisibleSerie;
      })),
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

    if (isMobile() && this.chartOptions.legend) {
      // @ts-ignore
      this.chartOptions.legend.left = 50;
    }
  }

  onChartInit(ec): void {
    if (this.destroyed || this.chartInstance === ec) {
      return;
    }

    this.chartInstance = ec;

    this.chartInstance.on('legendselectchanged', (e) => {
      this.storageService.setValue('nodes_networks_legend', JSON.stringify(e.selected));
    });
  }

  onSaveChart(): void {
    if (this.destroyed || this.isLoading || this.loadError || !this.chartInstance || this.chartInstance.isDisposed?.() || !this.chartOptions.series) { return; }
    // @ts-ignore
    const prevBottom = this.chartOptions.grid.bottom;
    const now = new Date();
    // @ts-ignore
    this.chartOptions.grid.bottom = 40;
    this.chartOptions.backgroundColor = 'var(--active-bg)';
    this.chartInstance.setOption(this.chartOptions);
    download(this.chartInstance.getDataURL({
      pixelRatio: 2,
      excludeComponents: ['dataZoom'],
    }), `lightning-nodes-per-network-${Math.round(now.getTime() / 1000)}.svg`);
    // @ts-ignore
    this.chartOptions.grid.bottom = prevBottom;
    this.chartOptions.backgroundColor = 'none';
    this.chartInstance.setOption(this.chartOptions);
  }
}
