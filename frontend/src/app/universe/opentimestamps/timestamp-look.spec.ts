import { describe, expect, it } from 'vitest';
import { stampedBlocks } from './timestamp-look';

describe('stamps by block', () => {
  const anchor = (block_height: number, calendar_id: string) => ({ batch_id: '', calendar_id, block_height, block_hash: 'h' + block_height, anchored_at: '2026-09-09', leaf_count: 1, merkle_root: 'r' });
  it('shows a block once, newest first, with every helper', () => {
    expect(stampedBlocks([anchor(5, 'alice'), anchor(9, 'alice'), anchor(9, 'bob')]).map(b => [b.height, b.helpers])).toEqual([[9, ['alice', 'bob']], [5, ['alice']]]);
  });
  it('shows nothing when nothing was read', () => {
    expect([stampedBlocks(null), stampedBlocks(undefined)]).toEqual([[], []]);
  });
});
