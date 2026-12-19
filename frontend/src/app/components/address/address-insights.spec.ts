import { describe, expect, it } from 'vitest';
import { addressInsights } from './address-insights';

const base = { tx_count: 0, funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0 };

describe('addressInsights', () => {
  it('describes a holder that has never spent', () => {
    const now = 1_800_000_000;
    const out = addressInsights({ ...base, tx_count: 67963, funded_txo_count: 67963, funded_txo_sum: 5_786_409_587 }, base, now - 3600, now);
    expect(out.map(i => i.text)).toEqual(['Never spent', 'Last active 1 h ago', 'Paid 67,963 times']);
  });

  it('puts incoming payments first and notices an emptied address', () => {
    const out = addressInsights(
      { ...base, tx_count: 2, funded_txo_count: 1, funded_txo_sum: 5000, spent_txo_count: 1, spent_txo_sum: 5000 },
      { ...base, tx_count: 1 }, null, 0);
    expect(out.map(i => i.text)).toEqual(['Payment on the way', 'Empty now']);
  });

  it('says nothing before the numbers arrive', () => {
    expect(addressInsights(undefined, undefined, null, 0)).toEqual([]);
  });
});
