import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitChartToElement } from '@app/graphs/echarts';

describe('fitChartToElement', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setup(drawnWidth: number) {
    let callback: () => void = () => undefined;
    const Observer = class {
      constructor(cb: () => void) { callback = cb; }
      observe(): void { /* noop */ }
      disconnect(): void { /* noop */ }
    };
    vi.stubGlobal('ResizeObserver', Observer);
    vi.stubGlobal('window', { ResizeObserver: Observer, requestAnimationFrame: (fn: (t: number) => void) => { fn(0); return 1; } });
    const dom = { clientWidth: 320, clientHeight: 200 } as HTMLElement;
    const chart = { isDisposed: () => false, getWidth: () => drawnWidth, getHeight: () => 200, resize: vi.fn() };
    fitChartToElement(dom, chart as any);
    return { fire: () => callback(), chart };
  }

  it('resizes a chart drawn at a fallback width', () => {
    const { fire, chart } = setup(100);
    fire();
    expect(chart.resize).toHaveBeenCalledTimes(1);
  });

  it('leaves a chart that already fits alone', () => {
    const { fire, chart } = setup(320);
    fire();
    expect(chart.resize).not.toHaveBeenCalled();
  });
});
