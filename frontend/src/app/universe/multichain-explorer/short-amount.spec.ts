import { describe, expect, it } from 'vitest';
import { shortAmount } from './short-amount';

describe('shortAmount', () => {
  it.each([
    ['0', '0'], ['999,999', '999,999'], ['0.5', '0.5'], ['21,000,000', '21M'],
    ['2,100,000,000,000,000', '2100T'], ['21,000,000,000,000,000,000,000,000', '1,000,000T+'], ['not known', 'not known'],
  ])('%s reads %s', (display, short) => expect(shortAmount(display)).toBe(short));

  it('never grows past the width of a phone column', () => {
    for (let zeros = 0; zeros < 40; zeros++) { expect(shortAmount('9' + '0'.repeat(zeros)).length).toBeLessThanOrEqual(11); }
  });
});
