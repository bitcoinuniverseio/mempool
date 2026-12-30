import { describe, expect, it } from 'vitest';
import { framesOf, runsOf } from './mining-template-frames';

const t = (id: string, minute: number, height: number, fees: number, extra = {}) => ({ template_id: id, source_id: 'a', height, tx_count: 5,
  total_fees_sats: fees, total_weight: null, estimated_weight: 1_000_000, observed_at_utc: `2026-12-23T08:${String(minute).padStart(2, '0')}:00Z`, ...extra });

describe('next block frames', () => {
  it('puts the oldest first and never mixes two sources', () => {
    const frames = framesOf([t('new', 9, 2, 50), t('other', 8, 2, 999, { source_id: 'b' }), t('old', 7, 1, 100)], 'a');
    expect(frames.map(f => f.id)).toEqual(['old', 'new']);
    expect(frames.map(f => f.bar)).toEqual([100, 50]);
  });
  it('reads a measured weight first, then an estimate, and does not invent one', () => {
    const [measured, estimated, none] = framesOf([t('m', 1, 1, 1, { total_weight: 4_000_000 }), t('e', 2, 1, 1), t('n', 3, 1, 1, { estimated_weight: null })], 'a');
    expect([measured.full, estimated.full, none.full]).toEqual([100, 25, null]);
  });
  it('keeps a block with no fees visible', () => {
    expect(framesOf([t('z', 1, 1, 0)], 'a')[0].bar).toBe(3);
  });
  it('groups neighbours that build the same block', () => {
    expect(runsOf(framesOf([t('a', 1, 7, 1), t('b', 2, 7, 1), t('c', 3, 8, 1)], 'a'))).toEqual([{ height: 7, count: 2 }, { height: 8, count: 1 }]);
    expect(runsOf([])).toEqual([]);
  });
});
