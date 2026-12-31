import { formatNumber } from '@angular/common';
import { describe, expect, it } from 'vitest';
import { amountDigits } from './amount-digits';

const shown = (satoshis: number, digits: string): string => formatNumber(satoshis / 100_000_000, 'en-US', amountDigits(satoshis, digits));

describe('amountDigits', () => {
  it('never shows an amount that is there as zero', () => {
    expect(shown(168_000, '1.2-2')).toBe('0.0017');
    expect(shown(-168_000, '1.2-2')).toBe('-0.0017');
    expect(shown(1, '1.2-3')).toBe('0.00000001');
    expect(shown(40_000_000, '1.0-0')).toBe('0.4');
  });

  it('leaves every other amount as asked', () => {
    expect(shown(0, '1.2-2')).toBe('0.00');
    expect(shown(500_000, '1.2-2')).toBe('0.01');
    expect(shown(312_500_000, '1.2-3')).toBe('3.125');
    expect(amountDigits(undefined, '1.2-2')).toBe('1.2-2');
    expect(amountDigits(1, '1.8-8')).toBe('1.8-8');
  });
});
