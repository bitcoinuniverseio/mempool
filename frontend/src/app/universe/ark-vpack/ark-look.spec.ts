import { describe, expect, it } from 'vitest';
import { exitSummary, sats, waits } from './ark-look';

describe('leaving Ark in plain numbers', () => {
  it('turns blocks into time', () => {
    expect([0, 6, 9, 144, 216, 1008].map(waits)).toEqual(['No wait', 'About 60 minutes', 'About 2 hours', 'About 24 hours', 'About 2 days', 'About 7 days']);
    expect([null, undefined, -1, 'x'].map(waits)).toEqual(Array(4).fill('Not known'));
  });
  it('shows only what the plan really says', () => {
    expect(exitSummary({ stages: [{}, {}], additional_fee_required_sats: 900, leaf_sweep: { recovery_amount_sats: 5000, fee_sats: 100, script_csv_delay: { unit: 'blocks', value: 144 }, unsigned_psbt: 'cHNi' } }))
      .toEqual({ gets: 5000, fee: 100, extra: 900, sends: 3, wait: 'About 24 hours', psbt: 'cHNi' });
    expect(exitSummary({ stages: [{}], leaf_sweep: null })).toEqual({ gets: null, fee: null, extra: null, sends: 1, wait: 'Not known', psbt: null });
    expect(exitSummary({ leaf_sweep: { script_csv_delay: { unit: 'seconds', value: 512 } } }).wait).toBe('Not known');
    expect([sats(null), sats(0), sats(1), sats(1234)]).toEqual(['Not known', '0 sats', '1 sat', '1,234 sats']);
  });
});
