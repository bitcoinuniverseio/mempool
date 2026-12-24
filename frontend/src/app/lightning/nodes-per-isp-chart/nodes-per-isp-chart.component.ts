import { Subject as ScopeSubject } from 'rxjs';
import { lightningReadScope } from '../lightning-read-scope';
import { ChangeDetectionStrategy, Component, OnInit, HostBinding, NgZone, Input , OnDestroy } from '@angular/core';
import { Router } from '@angular/router';
import { EChartsOption, PieSeriesOption } from '@app/graphs/echarts';
import { combineLatest, map, Observable, startWith, Subject, tap } from 'rxjs';
import { originalChartColors as chartColors } from '@app/app.constants';
import { ApiService } from '@app/services/api.service';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { isMobile } from '@app/shared/common.utils';
import { download } from '@app/shared/graphs.utils';
import { AmountShortenerPipe } from '@app/shared/pipes/amount-shortener.pipe';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { chartChrome } from '@app/shared/chart-theme';

@Component({
  selector: 'app-nodes-per-isp-chart',
  templateUrl: './nodes-per-isp-chart.component.html',
  styleUrls: ['./nodes-per-isp-chart.component.scss'],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodesPerISPChartComponent implements OnDestroy, OnInit {
  @Input() height: number = 300;
  @Input() widget: boolean = false;

  isLoading = true;
  chartOptions: EChartsOption = {};
  loadError: string | null = null;
  private readonly retry$ = new ScopeSubject<void>();
  private readonly destroy$ = new ScopeSubject<void>();
  private destroyed = false;
  chartInitOptions = {
    renderer: 'svg',
  };
  timespan = '';
  sortBy = 'capacity';
  showUnknown = false;
  chartInstance = undefined;
  indexingInProgress = false;

  @HostBinding('attr.dir') dir = 'ltr';

  nodesPerAsObservable$: Observable<any>;
  sortBySubject = new Subject<boolean>();
  showUnknownSubject = new Subject<boolean>();

  constructor(
    private apiService: ApiService,
    private seoService: SeoService,
    private amountShortenerPipe: AmountShortenerPipe,
    private router: Router,
    private zone: NgZone,
    public stateService: StateService,
  ) {
  }

  retry(): void { if (!this.destroyed && this.loadError && !this.isLoading) { this.retry$.next(); } }
  ngOnDestroy(): void { this.destroyed = true; this.destroy$.next(); this.destroy$.complete(); this.retry$.complete(); }

  ngOnInit(): void {
    if (!this.widget) {
      this.seoService.setTitle($localize`:@@8573a1576789bd2c4faeaed23037c4917812c6cf:Lightning Nodes Per ISP`);
      this.seoService.setDescription($localize`:@@meta.description.lightning.nodes-per-isp:Browse the top 100 ISPs hosting Lightning nodes along with stats like total number of nodes per ISP, aggregate BTC capacity per ISP, and more`);
    }

    this.nodesPerAsObservable$ = lightningReadScope(combineLatest([
      this.sortBySubject.pipe(startWith(true)),
    ]), this.stateService.networkChanged$, this.retry$, this.destroy$, (selectedFilters) => {
          this.sortBy = selectedFilters[0] ? 'capacity' : 'node-count';
          return this.apiService.getNodesPerIsp()
            .pipe(
              tap(() => {
                this.isLoading = false;
              }),
              map(data => {
                let nodeCount = 0;
                let totalCapacity = 0;

                for (let i = 0; i < data.ispRanking.length; ++i) {
                  nodeCount += data.ispRanking[i][4];
                  totalCapacity += data.ispRanking[i][2];
                  data.ispRanking[i][5] = i;
                }
                for (let i = 0; i < data.ispRanking.length; ++i) {
                  data.ispRanking[i][6] = Math.round(data.ispRanking[i][4] / nodeCount * 10000) / 100;
                  data.ispRanking[i][7] = Math.round(data.ispRanking[i][2] / totalCapacity * 10000) / 100;
                }

                if (selectedFilters[0] === true) {
                  data.ispRanking.sort((a, b) => b[7] - a[7]);
                } else {
                  data.ispRanking.sort((a, b) => b[6] - a[6]);
                }

                for (let i = 0; i < data.ispRanking.length; ++i) {
                  data.ispRanking[i][5] = i + 1;
                }

                this.prepareChartOptions(data.ispRanking);

                this.indexingInProgress = !data.ispRanking.length;

                return {
                  taggedISP: data.ispRanking.length,
                  clearnetCapacity: data.clearnetCapacity,
                  unknownCapacity: data.unknownCapacity,
                  torCapacity: data.torCapacity,
                  ispRanking: data.ispRanking.slice(0, 100),
                };
              })
            );
        }, () => { this.loadError = null; this.isLoading = true; this.chartOptions = {}; if (!this.chartInstance?.isDisposed?.()) { this.chartInstance?.clear(); }   this.indexingInProgress = false; },
      () => { this.loadError = 'Lightning ISP ranking is unavailable from the selected source. Retry when it is available.'; },
      () => { this.isLoading = false; }
      );

    if (this.widget) {
      this.sortBySubject.next(false);
    }
  }

  generateChartSerieData(ispRanking): PieSeriesOption[] {
    let shareThreshold = 0.4;
    if (this.widget && isMobile() || isMobile()) {
      shareThreshold = 1;
    } else if (this.widget) {
      shareThreshold = 0.75;
    }

    const data: object[] = [];
    let totalShareOther = 0;
    let nodeCountOther = 0;
    let capacityOther = 0;

    let edgeDistance: string | number = '10%';
    if (isMobile() && this.widget) {
      edgeDistance = 0;
    } else if (isMobile() && !this.widget || this.widget) {
      edgeDistance = 10;
    }

    ispRanking.forEach((isp) => {
      if ((this.sortBy === 'capacity' ? isp[7] : isp[6]) < shareThreshold) {
        totalShareOther += this.sortBy === 'capacity' ? isp[7] : isp[6];
        nodeCountOther += isp[4];
        capacityOther += isp[2];
        return;
      }
      data.push({
        value: this.sortBy === 'capacity' ? isp[7] : isp[6],
        name: isp[1].replace('&', '') + (isMobile() || this.widget ? `` : ` (${this.sortBy === 'capacity' ? isp[7] : isp[6]}%)`),
        label: {
          overflow: 'truncate',
          width: isMobile() ? 75 : this.widget ? 125 : 250,
          color: 'var(--tooltip-grey)',
          alignTo: 'edge',
          edgeDistance: edgeDistance,
        },
        tooltip: {
          show: !isMobile(),
          backgroundColor: chartChrome().surface,
          borderRadius: 4,
          shadowColor: chartChrome().markBorder,
          textStyle: {
            color: 'var(--tooltip-grey)',
          },
          borderColor: chartChrome().markBorder,
          formatter: () => {
            const nodeCount = isp[4].toString();
            return `<b style="color: var(--u-text-primary)">${isp[1]} (${this.sortBy === 'capacity' ? isp[7] : isp[6]}%)</b><br>` +
              $localize`${nodeCount} nodes` + `<br>` +
              $localize`${this.amountShortenerPipe.transform(isp[2] / 100000000, 2)} BTC`
            ;
          }
        },
        data: isp[0],
      } as PieSeriesOption);
    });

    // 'Other'
    data.push({
      itemStyle: {
        color: chartChrome().label,
      },
      value: totalShareOther,
      name: $localize`Other (${totalShareOther.toFixed(2) + '%'})`,
      label: {
        overflow: 'truncate',
        color: 'var(--tooltip-grey)',
        alignTo: 'edge',
        edgeDistance: edgeDistance
      },
      tooltip: {
        backgroundColor: chartChrome().surface,
        borderRadius: 4,
        shadowColor: chartChrome().markBorder,
        textStyle: {
          color: 'var(--tooltip-grey)',
        },
        borderColor: chartChrome().markBorder,
        formatter: () => {
          const nodeCount = nodeCountOther.toString();
          return `<b style="color: var(--u-text-primary)">` + $localize`Other (${totalShareOther.toFixed(2) + '%'})` + `</b><br>` +
            $localize`${nodeCount} nodes` + `<br>` +
            $localize`${this.amountShortenerPipe.transform(capacityOther / 100000000, 2)} BTC`;
        }
      },
      data: 9999 as any,
    } as PieSeriesOption);

    return data;
  }

  prepareChartOptions(ispRanking): void {
    let pieSize = ['20%', '80%']; // Desktop
    if (isMobile() && !this.widget) {
      pieSize = ['15%', '60%'];
    }

    this.chartOptions = {
      color: chartColors.filter((color) => color != '#5E35B1'), // Remove color that looks like Tor
      tooltip: {
        trigger: 'item',
        textStyle: {
          align: 'left',
        }
      },
      series: [
        {
          zlevel: 0,
          minShowLabelAngle: 0.9,
          name: 'Lightning nodes',
          type: 'pie',
          radius: pieSize,
          data: this.generateChartSerieData(ispRanking),
          labelLine: {
            lineStyle: {
              width: 2,
            },
            length: isMobile() ? 1 : 20,
            length2: isMobile() ? 1 : undefined,
          },
          label: {
            fontSize: 14,
          },
          itemStyle: {
            borderRadius: 1,
            borderWidth: 1,
            borderColor: chartChrome().markBorder,
          },
          emphasis: {
            itemStyle: {
              shadowBlur: 40,
              shadowColor: chartChrome().markBorder,
            },
            labelLine: {
              lineStyle: {
                width: 4,
              }
            }
          }
        }
      ],
    };
  }

  onChartInit(ec): void {
    if (this.destroyed || this.chartInstance === ec) {
      return;
    }
    this.chartInstance = ec;

    this.chartInstance.on('click', (e) => {
      if (e.data.data === 9999 || e.data.data === null) { // "Other" or Tor
        return;
      }
      this.zone.run(() => {
        const url = new RelativeUrlPipe(this.stateService).transform(`/lightning/nodes/isp/${e.data.data}`);
        this.router.navigate([url]);
      });
    });
  }

  onSaveChart(): void {
    if (this.destroyed || this.isLoading || this.loadError || !this.chartInstance || this.chartInstance.isDisposed?.() || !this.chartOptions.series) { return; }
    const now = new Date();
    this.chartOptions.backgroundColor = 'var(--active-bg)';
    this.chartInstance.setOption(this.chartOptions);
    download(this.chartInstance.getDataURL({
      pixelRatio: 2,
      excludeComponents: ['dataZoom'],
    }), `ln-nodes-per-as-${this.timespan}-${Math.round(now.getTime() / 1000)}.svg`);
    this.chartOptions.backgroundColor = 'none';
    this.chartInstance.setOption(this.chartOptions);
  }

  onGroupToggleStatusChanged(e): void {
    this.sortBySubject.next(e);
  }
}

