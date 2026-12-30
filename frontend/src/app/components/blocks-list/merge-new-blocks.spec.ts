import { describe, expect, it } from 'vitest';
import { mergeNewBlocks } from './merge-new-blocks';

const blocks = (...heights: number[]): { height: number }[] => heights.map(height => ({ height }));
const heights = (list: { height: number }[]): number[] => list.map(block => block.height);

describe('mergeNewBlocks', () => {
  it('adds one new block and keeps the length', () => {
    expect(heights(mergeNewBlocks(blocks(5, 4, 3), blocks(6, 5, 4), 3))).toEqual([6, 5, 4]);
  });

  it('adds every block that arrived while away', () => {
    expect(heights(mergeNewBlocks(blocks(5, 4, 3), blocks(9, 8, 7, 6, 5), 6))).toEqual([9, 8, 7, 6, 5, 4]);
  });

  it('never skips heights when too many blocks were missed', () => {
    expect(heights(mergeNewBlocks(blocks(5, 4, 3), blocks(20, 19, 18), 6))).toEqual([20, 19, 18]);
    expect(heights(mergeNewBlocks(blocks(5, 4, 3), blocks(9, 8, 6), 6))).toEqual([9, 8]);
  });

  it('leaves the list alone when nothing is newer', () => {
    const listed = blocks(5, 4);
    expect(mergeNewBlocks(listed, blocks(5, 4), 6)).toBe(listed);
    expect(mergeNewBlocks(listed, [], 6)).toBe(listed);
  });
});
