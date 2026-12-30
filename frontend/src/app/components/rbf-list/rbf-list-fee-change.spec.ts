import { describe, expect, it } from 'vitest';
import { RbfTree } from '@interfaces/node-api.interface';
import { RbfList } from './rbf-list.component';

const tree = (fee: number, vsize: number, time: number, replaces: RbfTree[] = []): RbfTree =>
  ({ tx: { txid: `${time}`, fee, vsize }, time, fullRbf: false, replaces }) as unknown as RbfTree;
const change = (value: RbfTree): string | null => RbfList.prototype.feeChange.call(null, value);

describe('fee change across a replaced payment', () => {
  it('compares the first version with the latest one, through every step', () => {
    expect(change(tree(300, 100, 3, [tree(150, 100, 2, [tree(100, 100, 1)])]))).toBe('+200%');
    expect(change(tree(90, 100, 2, [tree(100, 100, 1)]))).toBe('-10%');
    expect(change(tree(5000, 100, 2, [tree(100, 100, 1)]))).toBe('50×');
  });

  it('follows the oldest branch when several payments were merged', () => {
    expect(change(tree(400, 100, 9, [tree(300, 100, 5), tree(200, 100, 2)]))).toBe('+100%');
    // The oldest version sits under the branch whose own head is newer.
    expect(change(tree(400, 100, 9, [tree(300, 100, 8, [tree(100, 100, 1)]), tree(200, 100, 5)]))).toBe('+300%');
  });

  it('says nothing when there is nothing to compare', () => {
    expect(change(tree(100, 100, 1))).toBeNull();
    expect(change(tree(100, 100, 2, [tree(0, 100, 1)]))).toBeNull();
  });
});
