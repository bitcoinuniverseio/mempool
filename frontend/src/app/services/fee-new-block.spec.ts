import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeeEstimateState } from './fee-estimate';

const start = Date.parse('2026-12-27T04:00:00Z');
const tip = (height: number): { height: number; hash: string } => ({ height, hash: height.toString(16).padStart(64, '0') });
const fees = { fastestFee: 3, halfHourFee: 2, hourFee: 1, economyFee: 1, minimumFee: 1 };
const estimate = (status: 'ready' | 'syncing', height: number, observedAt = start): Record<string, unknown> => ({
  schemaVersion: 'universe-fee-estimate-v1', chain: 'bitcoin', network: 'mainnet', status, observedAt: new Date(observedAt).toISOString(),
  tip: tip(height), values: status === 'ready' ? fees : null, reason: status === 'ready' ? null : 'node-checkpoint-unverified',
});

describe('fees around a new block', () => {
  let state: FeeEstimateState;
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(start + 20_000); state = new FeeEstimateState(); });
  afterEach(() => { state.destroy(); vi.useRealTimers(); });
  const now = (): string => state.snapshot$.value.status;

  it('come back with the new block, although the node was not asked again', () => {
    state.accept(estimate('ready', 100)); state.accept(estimate('syncing', 100));
    expect(now()).toBe('syncing');
    state.accept(estimate('ready', 101));
    expect(now()).toBe('ready');
    expect(state.snapshot$.value.observedAt).toBe(new Date(start).toISOString());
  });

  it('keep the age of the question to the node', () => {
    state.accept(estimate('ready', 100)); state.accept(estimate('syncing', 100)); state.accept(estimate('ready', 101));
    vi.advanceTimersByTime(99_999); expect(now()).toBe('ready');
    vi.advanceTimersByTime(1); expect(now()).toBe('stale');
  });

  it.each([['the same block', 100], ['an older block', 99]])('do not come back as a repeated answer for %s', (_name, height) => {
    state.accept(estimate('ready', 100)); state.accept(estimate('syncing', 100)); state.accept(estimate('ready', height));
    expect(now()).toBe('syncing');
  });

  it('do not come back from an older question, whatever its block', () => {
    state.accept(estimate('ready', 100)); state.accept(estimate('syncing', 100)); state.accept(estimate('ready', 101, start - 1));
    expect(now()).toBe('syncing');
  });

  it('do not come back by asking again', () => {
    state.accept(estimate('ready', 100)); state.retry(); state.accept(estimate('ready', 100));
    expect(now()).toBe('syncing');
  });
});
