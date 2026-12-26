// Import tree-shakeable echarts
import * as echarts from 'echarts/core';
import { LineChart, LinesChart, BarChart, TreemapChart, PieChart, ScatterChart, GaugeChart, CustomChart, TreeChart } from 'echarts/charts';
import { TitleComponent, TooltipComponent, GridComponent, LegendComponent, GeoComponent, DataZoomComponent, VisualMapComponent, MarkLineComponent, GraphicComponent } from 'echarts/components';
import { SVGRenderer, CanvasRenderer } from 'echarts/renderers';
// Typescript interfaces
import type { EChartsCoreOption } from 'echarts/core';
import type { TreemapSeriesOption, LineSeriesOption, PieSeriesOption } from 'echarts/charts';


echarts.use([
  SVGRenderer, CanvasRenderer,
  TitleComponent, TooltipComponent, GridComponent,
  LegendComponent, GeoComponent, DataZoomComponent,
  VisualMapComponent, MarkLineComponent,
  LineChart, LinesChart, BarChart, TreemapChart, PieChart, ScatterChart, GaugeChart,
  CustomChart, GraphicComponent, TreeChart
]);
export { echarts, EChartsCoreOption as EChartsOption, TreemapSeriesOption, LineSeriesOption, PieSeriesOption };

// ngx-echarts ignores the first ResizeObserver callback after insertion. A chart that starts
// hidden (for example behind [hidden] while data loads) is drawn at a fallback width and, when
// it is revealed inside that first callback, never resizes. This init keeps every chart's drawn
// size in step with its element.
type ChartInit = typeof echarts.init;

export function fitChartToElement(dom: HTMLElement, chart: ReturnType<ChartInit>): void {
  if (typeof window === 'undefined' || !('ResizeObserver' in window)) {
    return;
  }
  let frame = 0;
  const observer = new ResizeObserver(() => {
    if (frame) {
      return;
    }
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      if (chart.isDisposed()) {
        observer.disconnect();
        return;
      }
      const width = dom.clientWidth;
      const height = dom.clientHeight;
      if (width > 0 && height > 0 && (width !== chart.getWidth() || height !== chart.getHeight())) {
        chart.resize();
      }
    });
  });
  observer.observe(dom);
}

/**
 * Legends sit above the plot. ECharts 6 moved its default to the bottom, which
 * drew them across the zoom slider on every chart that has one.
 */
const CHART_DEFAULTS = { legend: { top: 0, bottom: null } };

export const fittedEcharts = {
  init: ((dom: HTMLElement, theme?: string | object | null, opts?: Parameters<ChartInit>[2]) => {
    const chart = echarts.init(dom, theme ?? CHART_DEFAULTS, opts);
    fitChartToElement(dom, chart);
    return chart;
  }) as ChartInit,
};
