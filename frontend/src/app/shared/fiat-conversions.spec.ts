import { describe, expect, it } from 'vitest';
import {
  FiatConversionsEnvelope,
  hasValidFiatRate,
  resolveValidFiatRate,
} from './fiat-conversions';

/** Exact disabled WebSocket conversions envelope reproduced in EXP-WEB-106 (§12). */
const LIVE_DISABLED_ENVELOPE: FiatConversionsEnvelope = {
  time: 0,
  USD: -1,
  EUR: -1,
  GBP: -1,
  CAD: -1,
  CHF: -1,
  AUD: -1,
  JPY: -1,
  state: 'disabled',
  observedAt: 1787911200,
  ageSeconds: 9798129,
};

describe('fiat-conversions (EXP-WEB-106)', () => {
  it('rejects the live disabled WebSocket envelope despite positive numeric metadata (observedAt, ageSeconds)', () => {
    expect(resolveValidFiatRate(LIVE_DISABLED_ENVELOPE, 'USD', '')).toBeNull();
    expect(hasValidFiatRate(LIVE_DISABLED_ENVELOPE, 'USD', 'mainnet')).toBe(false);
    expect(resolveValidFiatRate(LIVE_DISABLED_ENVELOPE, 'observedAt', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate(LIVE_DISABLED_ENVELOPE, 'ageSeconds', 'mainnet')).toBeNull();
  });

  it('requires the selected currency itself to be positive, not some other currency', () => {
    const partial = { time: 1790000000, USD: -1, EUR: 85000, state: 'ready', ageSeconds: 10 };
    expect(resolveValidFiatRate(partial, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate(partial, 'EUR', 'mainnet')).toBe(85000);
  });

  it('rejects stale reconnect envelopes, invalid numbers, and wrong networks', () => {
    const freshTime = Math.floor(Date.now() / 1000);
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000, state: 'stale', ageSeconds: 30 }, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000, state: 'ready', ageSeconds: 9798129 }, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate({ time: 0, USD: 95000, state: 'ready', ageSeconds: 5 }, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: Number.NaN }, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: Number.POSITIVE_INFINITY }, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: 0 }, 'USD', 'mainnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: '95000' }, 'USD', 'mainnet')).toBeNull();
    // Testnet / signet / liquidtestnet reject unnetworked mainnet rates; explicit network mismatch rejected
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000 }, 'USD', 'testnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000 }, 'USD', 'signet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000 }, 'USD', 'liquidtestnet')).toBeNull();
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000, network: 'mainnet' }, 'USD', 'liquid')).toBeNull();
    // Liquid mainnet accepts matching Liquid or unnetworked fresh BTC-pegged rates
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000, network: 'liquid', state: 'ready', ageSeconds: 15 }, 'USD', 'liquid')).toBe(95000);
    expect(resolveValidFiatRate({ time: freshTime, USD: 95000, state: 'ready', ageSeconds: 15 }, 'USD', 'liquid')).toBe(95000);
  });

  it('recovers cleanly once a valid enabled fresh envelope arrives', () => {
    const recovered = {
      time: Math.floor(Date.now() / 1000),
      USD: 98250.5,
      EUR: 91200,
      state: 'ready',
      observedAt: Math.floor(Date.now() / 1000),
      ageSeconds: 12,
    };
    expect(resolveValidFiatRate(recovered, 'USD', '')).toBe(98250.5);
    expect(hasValidFiatRate(recovered, 'EUR', 'mainnet')).toBe(true);
  });
});
