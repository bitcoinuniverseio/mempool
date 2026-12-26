import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(join(process.cwd(), 'src/app/components', path), 'utf8');
const levels = (html: string): number[] => [...html.matchAll(/<h([1-6])/g)].map(([, level]) => Number(level));

describe('mining page structure', () => {
  it('has one title and a second level heading for each of its six parts', () => {
    expect(levels(read('mining-dashboard/mining-dashboard.component.html'))).toEqual([1, 2, 2, 2, 2, 2, 2]);
  });
  it('puts the names of the figures below those parts', () => {
    expect(new Set([...levels(read('reward-stats/reward-stats.component.html')), ...levels(read('difficulty-mining/difficulty-mining.component.html'))])).toEqual(new Set([3]));
  });
  it('tells the two sets of page buttons on a block apart', () => {
    const names = [...read('block/block-transactions.component.html').matchAll(/<ngb-pagination aria-label="([^"]+)"/g)].map(([, name]) => name);
    expect(names).toHaveLength(2); expect(new Set(names).size).toBe(2);
  });
});
