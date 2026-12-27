import { describe, expect, it } from 'vitest';
import { drawGraph, shortBtc } from './graph-layout';

const node = (id: string, type = 'transaction') => ({ id, type, status: 'confirmed', block_height: 9, value_sats: 1 });
const edge = (source_id: string, target_id: string, value_sats: number, vout = 0, edge_type = 'output') => ({ source_id, target_id, value_sats, vout, edge_type });
const graph = (nodes: any[], edges: any[]) => ({ root_entity: 'root', nodes: [node('root'), ...nodes], edges });

describe('the money map', () => {
  it('puts where coins came from first and where they went last', () => {
    const map = drawGraph(graph([node('in'), node('out'), node('far')], [edge('in', 'root', 50), edge('root', 'out', 40), edge('out', 'far', 30)]), 1000);
    expect(map.boxes.map(b => [b.id, b.level, b.moved])).toEqual([['in', -1, 50], ['root', 0, 0], ['out', 1, 40], ['far', 2, 30]]);
    expect(map.lines.length).toBe(3);
  });

  it('gives each payment only what moved between it and the one nearer the start', () => {
    // From a real case: 50 went in, 10 came here and 40 went elsewhere.
    const map = drawGraph(graph([node('hal'), node('change'), node('mined')], [edge('mined', 'hal', 50), edge('hal', 'root', 10), edge('hal', 'change', 40, 1)]), 1000);
    expect(Object.fromEntries(map.boxes.map(b => [b.id, b.moved]))).toEqual({ mined: 50, hal: 10, change: 40, root: 0 });
  });

  it('counts an output once when both of its ends report it', () => {
    const map = drawGraph(graph([node('in')], [edge('in', 'root', 50, 0, 'input'), edge('in', 'root', 50, 0, 'output'), edge('in', 'root', 7, 1)]), 1000);
    expect(map.boxes.find(b => b.id === 'in')?.moved).toBe(57);
  });

  it('keeps every coin an address spends, even with equal output numbers', () => {
    const map = drawGraph(graph([node('wallet', 'address')], [edge('wallet', 'root', 5, 0, 'input'), edge('wallet', 'root', 6, 0, 'input')]), 1000);
    expect(map.boxes.find(b => b.id === 'wallet')?.moved).toBe(11);
  });

  it('fits a phone and folds the smallest into one box without losing their amounts', () => {
    const many = Array.from({ length: 10 }, (_, i) => 'n' + i);
    const map = drawGraph(graph(many.map(id => node(id)), many.map((id, i) => edge('root', id, 10 + i, i))), 300);
    expect(map.vertical).toBe(true);
    expect(map.width).toBeLessThanOrEqual(300);
    const after = map.boxes.filter(b => b.level === 1);
    expect(after.map(b => [b.id, b.count])).toEqual([['n9', 1], ['n8', 1], ['more1', 8]]);
    expect(after.reduce((sum, b) => sum + b.moved, 0)).toBe(145);
  });

  it('always shows the start, and lines up neighbours so lines do not cross', () => {
    const many = Array.from({ length: 9 }, (_, i) => 'peer' + i);
    const crowded = drawGraph(graph([node('hub'), ...many.map(id => node(id))], [edge('hub', 'root', 1), ...many.map((id, i) => edge('hub', id, 100, i + 1))]), 1000);
    expect(crowded.boxes.some(b => b.id === 'root')).toBe(true);
    const map = drawGraph(graph([node('up'), node('down'), node('a'), node('b')], [edge('root', 'up', 9), edge('root', 'down', 5, 1), edge('up', 'a', 1), edge('down', 'b', 4)]), 1000);
    const y = (id: string) => map.boxes.find(b => b.id === id)!.y;
    expect(Math.sign(y('up') - y('down'))).toBe(Math.sign(y('a') - y('b')));
  });

  it('never rounds a small amount to nothing', () => {
    expect([shortBtc(5_000_000_000), shortBtc(546), shortBtc(12_345_678), shortBtc(0)]).toEqual(['50', '<0.0001', '0.1235', '0']);
  });
});
