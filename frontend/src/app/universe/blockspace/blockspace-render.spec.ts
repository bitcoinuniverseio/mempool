// @vitest-environment jsdom
import 'zone.js';
import { beforeAll, afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { ChangeDetectorRef, ɵresolveComponentResources as resolveComponentResources } from '@angular/core';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { BlockspaceApiService } from './blockspace.service';
import { BlockspaceOverviewComponent } from './blockspace-overview.component';
import { BlockspaceCompositionComponent } from './blockspace-composition.component';
const taxonomy = [{ class_id: 'class-simple-payment', name: 'Simple Payments', category: 'monetary', description: 'Observed shape', weight_share_percentage: null, fee_share_percentage: null, tx_count_24h: 1 }];
const composition = [{ block_height: 100, timestamp_utc: '2026-09-15T00:00:00Z', total_weight: null, total_fee_sats: null, monetary_weight: null, arbitrary_data_weight: null, consolidation_weight: null, layer2_weight: null }];
describe('rendered blockspace unknown evidence', () => {
 beforeAll(async () => { await resolveComponentResources((url: string) => Promise.resolve({ text: () => Promise.resolve(url.endsWith('.html') ? readFileSync('src/app/universe/blockspace/' + url, 'utf8') : '') })); for (const component of [BlockspaceOverviewComponent, BlockspaceCompositionComponent]) Object.defineProperty(component, 'ctorParameters', { configurable: true, value: () => [{ type: BlockspaceApiService }, { type: ChangeDetectorRef }] }); TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()); });
 afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });
 it.each([
  [BlockspaceOverviewComponent, { network: 'signet', current_regime: null, median_feerate_24h: null, taxonomy_classes: taxonomy, composition_timeseries: composition, window: { blocks: 1, from_height: 100, to_height: 100, covers_24h: null }, last_updated: '2026-09-15T00:00:00Z' }],
  [BlockspaceCompositionComponent, composition],
 ] as const)('renders missing numeric fields as Unknown in %s', (component, data) => {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: BlockspaceApiService, useValue: { watch: () => of({ kind: 'ready', data }), getOverview: () => of(data), getComposition: () => of(data), getTaxonomy: () => of(data) } }] });
  const view = TestBed.createComponent(component as any); view.detectChanges(); const text = view.nativeElement.textContent;
  expect(text).toContain('Unknown'); expect(text).not.toContain('NaN'); expect(text).not.toContain('Infinity'); expect(text).not.toContain('0.00000000 BTC');
  if(component === BlockspaceOverviewComponent) { expect(text).toContain('Typical fee'); expect(text).toContain('Time range unknown'); }
 });
 it('shows in each tile only what fits, and measures again when the phone is turned', () => {
  let measured: (entries: unknown[]) => void = () => undefined; const stopped = vi.fn();
  vi.stubGlobal('ResizeObserver', class { constructor(done: typeof measured) { measured = done; } observe(): void { /* told by hand */ } disconnect(): void { stopped(); } });
  const shares = { 'class-simple-payment': 80, 'class-inscription': 15, 'class-consolidation': 5 };
  const data = { taxonomy_classes: Object.entries(shares).map(([class_id, share]) => ({ ...taxonomy[0], class_id, weight_share_percentage: share, fee_share_percentage: share })), composition_timeseries: [], window: null };
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: BlockspaceApiService, useValue: { watch: () => of({ kind: 'ready', data }), getOverview: () => of(data) } }] });
  const view = TestBed.createComponent(BlockspaceOverviewComponent); view.detectChanges();
  const tiles = (kind: string): number => view.nativeElement.querySelectorAll('.tile' + kind).length;
  const turn = (width: number, height: number): void => measured([{ contentRect: { width, height } }]);
  // Nobody knows yet how large the map is, so nothing may be cut off.
  expect([tiles(''), tiles('.snug'), tiles('.tiny')]).toEqual([3, 3, 3]);
  turn(2600, 1000); expect(tiles('.snug')).toBe(0);
  // Inside their gap: 202 by 94, 46 by 69 and 46 by 19 pixels. Only the last has no room for a picture.
  turn(260, 100); expect([tiles('.snug'), tiles('.tiny')]).toEqual([3, 1]);
  turn(2600, 1000); expect([tiles('.snug'), tiles('.tiny')]).toEqual([0, 0]);
  view.destroy(); expect(stopped).toHaveBeenCalled();
 });
});
