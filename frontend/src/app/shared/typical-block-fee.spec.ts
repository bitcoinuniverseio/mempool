import { describe, expect, it } from 'vitest';
import { typicalBlockFee } from '@app/shared/common.utils';

describe('typicalBlockFee', () => {
  it('keeps a real median', () => {
    expect(typicalBlockFee({ medianFee: 3.4, feeRange: [1, 2, 3, 3.5, 4, 5, 9] })).toBe(3.4);
  });

  it('reads the 50th percentile when the median was floored to 0', () => {
    expect(typicalBlockFee({ medianFee: 0, feeRange: [0.22, 0.221, 0.227, 0.2277, 0.23, 0.234, 12] })).toBe(0.2277);
  });

  it('stays 0 for an empty block and undefined without extras', () => {
    expect(typicalBlockFee({ medianFee: 0, feeRange: [0, 0, 0, 0, 0, 0, 0] })).toBe(0);
    expect(typicalBlockFee(undefined)).toBeUndefined();
  });
});
