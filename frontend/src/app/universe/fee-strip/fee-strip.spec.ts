import { describe, expect, it } from 'vitest';
import { Recommendedfees } from '@interfaces/websocket.interface';
import { feeSteps, paymentCost } from './fee-strip.component';

const fees = (fastestFee: number, halfHourFee: number, hourFee: number, economyFee: number): Recommendedfees =>
  ({ fastestFee, halfHourFee, hourFee, economyFee, minimumFee: 0.1 });

describe('paymentCost', () => {
  it('prices an everyday payment in dollars', () => {
    expect(paymentCost(10, 100_000)).toBe('$1.41');
  });
  it('never shows a real cost as free', () => {
    expect(paymentCost(0.1, 1_000)).toBe('<$0.01');
  });
  it('falls back to sats without a price', () => {
    expect(paymentCost(10, null)).toBe('1,410 sats');
  });
});

describe('feeSteps', () => {
  it('lists four speeds when all differ', () => {
    expect(feeSteps(fees(4, 3, 2, 1), null).map(s => s.key)).toEqual(['next', 'soon', 'hour', 'later']);
  });
  it('shows one price once, as the faster speed', () => {
    expect(feeSteps(fees(2, 2, 1, 1), null).map(s => s.key)).toEqual(['next', 'hour']);
  });
});
