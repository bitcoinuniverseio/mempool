import { describe, expect, it } from 'vitest';
import { BlockSample, formatDuration, intervalBars } from './mining-analysis';

const block = (height: number, time: number, txCount = 10): BlockSample =>
  ({ height: String(height), time, txCount, sizeBytes: null, minerName: null });

describe('interval bars', () => {
  it('draws one bar per gap, oldest first, on a scale that reaches twice the target', () => {
    const { bars, targetPercent } = intervalBars([block(3, 900), block(2, 300, 1), block(1, 0)], 600);
    expect(bars.map((bar) => [bar.height, bar.seconds, bar.percent, bar.empty])).toEqual([
      ['2', 300, 25, true], ['3', 600, 50, false],
    ]);
    expect(targetPercent).toBe(50);
  });

  it('grows the scale for a slow block and leaves out a gap that runs backwards', () => {
    const { bars, targetPercent } = intervalBars([block(3, 2400), block(2, 0), block(1, 50)], 600);
    expect(bars.map((bar) => bar.percent)).toEqual([100]);
    expect(targetPercent).toBe(25);
    expect(intervalBars([], 600).bars).toEqual([]);
  });
});

describe('durations', () => {
  it('reads the way a person says them', () => {
    expect([19, 60, 570, 3600, 3840].map(formatDuration)).toEqual(['19\u00a0s', '1\u00a0min', '9\u00a0min 30\u00a0s', '1\u00a0h', '1\u00a0h 4\u00a0min']);
    expect(formatDuration(null)).toBe('-');
    expect(formatDuration(71)).toBe('1\u00a0min 11\u00a0s');
  });
});
