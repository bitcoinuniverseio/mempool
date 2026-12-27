import { describe, expect, it } from 'vitest';
import { liveNextBlock } from './live-next-block';

const block = { blockSize: 1_704_981, blockVSize: 997_911.75, nTx: 3798, totalFees: 1_854_445, medianFee: 1, feeRange: [], index: 0 };
describe('the next block from the live feed', () => {
  it('names the block after the newest one', () => {
    expect(liveNextBlock([block], 981_742)).toEqual({ height: 981_743, fees: 1_854_445, txs: 3798, full: 100 });
    expect(liveNextBlock([{ ...block, blockVSize: 250_000 }], 981_742)?.full).toBe(25);
  });
  it('shows no height it does not know', () => { for (const tip of [-1, 0, NaN]) { expect(liveNextBlock([block], tip)?.height).toBeNull(); } });
  it('shows nothing for an empty or odd message', () => {
    for (const blocks of [null, undefined, [], [{ ...block, totalFees: NaN }], [{ ...block, nTx: -1 }], [{ ...block, blockVSize: undefined as never }]]) { expect(liveNextBlock(blocks, 981_742)).toBeNull(); }
  });
});
