import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { blockspaceKind, feeLevel, mapTiles } from './blockspace-kinds';
import { BlockspaceOverviewComponent } from './blockspace-overview.component';
import { BlockspaceRegimesComponent } from './blockspace-regimes.component';

const type = (class_id: string, space: number | null, fees: number | null) => ({ class_id, name: class_id, category: 'monetary' as const, description: 'From the API', weight_share_percentage: space, fee_share_percentage: fees, tx_count_24h: 1 });
const sizes = [36.7, 22, 20.6, 7.6, 5.4, 3, 2.7, 1.9];

describe('block space map', () => {
  it.each([2.6, 0.9])('gives every tile its exact share, inside the box, with no overlap (aspect %s)', (aspect) => {
    const total = sizes.reduce((a, b) => a + b);
    const tiles = mapTiles(sizes, (s) => s, aspect);
    expect(tiles).toHaveLength(sizes.length);
    for (const t of tiles) {
      expect(t.w * t.h / 100).toBeCloseTo(t.item / total * 100, 6);
      expect(Math.min(t.x, t.y)).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.max(t.x + t.w, t.y + t.h)).toBeLessThanOrEqual(100 + 1e-6);
    }
    for (const [i, a] of tiles.entries()) {
      for (const b of tiles.slice(i + 1)) {
        const apart = a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6;
        expect(apart).toBe(true);
      }
    }
  });

  it('draws nothing for missing sizes', () => {
    expect(mapTiles([0, NaN, -1], (s) => s, 2)).toEqual([]);
  });

  it('keeps the API name for a type it does not know, and has every logo it uses', () => {
    expect(blockspaceKind(type('class-new', 1, 1)).name).toBe('class-new');
    for (const id of ['class-runes', 'class-inscription']) { expect(existsSync('src' + blockspaceKind(type(id, 1, 1)).logo)).toBe(true); }
    expect(feeLevel('some_new_level').name).toBe('some new level');
  });

  it('resizes by fees, names thin types instead of dropping them, and keeps the choice', () => {
    const data = { taxonomy_classes: [type('class-runes', 37, 5), type('class-simple-payment', 21, 38), type('class-coinbase', 0.04, 0)], composition_timeseries: [] };
    const api = { watch: () => of({ kind: 'ready', data }), getOverview: () => of(data) };
    const page = new BlockspaceOverviewComponent(api as any, { markForCheck: vi.fn() } as any);
    page.ngOnInit();
    expect(page.tiles[0].item.name).toBe('Runes');
    expect(page.thin.map((s) => s.name)).toEqual(['Block reward']);
    page.show('fees');
    expect(page.tiles[0].item.name).toBe('Payments');
    expect(page.picked?.name).toBe('Runes');
  });
});

describe('fee periods', () => {
  it('runs oldest to newest and scales to the highest fee', () => {
    const period = (start: number, end: number | undefined, fee: number) => ({ regime_id: String(start), network: 'mainnet', start_height: start, end_height: end, regime_type: 'monetary_standard', median_feerate: fee, primary_demand_driver: '', detected_at: '' });
    const data = [period(20, undefined, 1), period(10, 19, 10)];
    const page = new BlockspaceRegimesComponent({ watch: () => of({ kind: 'ready', data }), getRegimes: () => of(data) } as any, { markForCheck: vi.fn() } as any);
    page.ngOnInit();
    expect(page.periods.map((p) => p.start_height)).toEqual([10, 20]);
    expect(page.height(page.periods[0])).toBe('80%');
    expect(page.height(page.periods[1])).toBe('8%');
    expect(page.periods.map((p) => page.lasted(p))).toEqual(['10 blocks', 'Now']);
  });
});
