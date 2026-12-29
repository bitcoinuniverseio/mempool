import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { echarts } from '@app/graphs/echarts';
import { registerWorldMap } from '@app/graphs/world-map';
import { chartChrome, linearGradient } from '@app/shared/chart-theme';

const [first, second, third] = chartChrome().series;
const stops = [{ offset: 0, color: first }, { offset: 0.5, color: second + 'aa' }, { offset: 1, color: third + '00' }];

function draw(gradient: unknown): string {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 400, height: 200 });
  chart.setOption({
    animation: false,
    color: [gradient, '#123456'],
    xAxis: { type: 'category', data: ['a', 'b', 'c'] },
    yAxis: {},
    legend: { data: ['line', 'bar'] },
    series: [
      { name: 'line', type: 'line', data: [1, 5, 2], areaStyle: { color: gradient } },
      { name: 'bar', type: 'bar', data: [2, 3, 4], itemStyle: { color: gradient } },
    ],
  } as any);
  const svg = chart.renderToSVGString();
  chart.dispose();
  // Ids and class names count up with every chart drawn in the process: number them by first use.
  const seen = new Map<string, number>();
  return svg.replace(/zr\d*-(cls-|[a-z])?\d+/g, id => `id${seen.get(id) ?? (seen.set(id, seen.size), seen.size - 1)}`);
}

describe('the charting library loads only when a chart is drawn', () => {
  it.each([[0, 0, 0, 1], [0, 0, 0, 0.65], [0, 0.75, 0, 1]])('draws the plain gradient %s,%s to %s,%s exactly like the library one', (x, y, x2, y2) => {
    const plain = draw(linearGradient(x, y, x2, y2, stops));
    expect(plain).toContain('<linearGradient');
    expect(plain).toBe(draw(new echarts.graphic.LinearGradient(x, y, x2, y2, stops)));
  });

  it('registers the world map before passing it on', async () => {
    const world = { type: 'FeatureCollection', features: [] };
    expect(await firstValueFrom(registerWorldMap(of(world)))).toBe(world);
    expect(echarts.getMap('world')).toBeTruthy();
  });

  it('no page imports the library itself', () => {
    const app = join(process.cwd(), 'src/app');
    const direct = (readdirSync(app, { recursive: true }) as string[])
      .filter(file => file.endsWith('.ts') && !file.endsWith('.spec.ts') && file !== join('graphs', 'echarts.ts'))
      .filter(file => /^import \{[^}]*\b(echarts|fittedEcharts|fitChartToElement)\b[^}]*\} from '@app\/graphs\/echarts'/m.test(readFileSync(join(app, file), 'utf8')));
    expect(direct).toEqual([]);
  });
});
