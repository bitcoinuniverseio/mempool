import { readFileSync } from 'node:fs';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtWallComponent } from './art-wall.component';

const counts = { inscriptions: 1, images: 1, runes: 0, etchings: 0, brc20: 0, tap: 0, bitmap: 0, names: 0, text: 0, html: 0, other: 0 };
const summary = { counts, images: [{ id: `${'a'.repeat(64)}i0`, type: 'image/png', size: 9000 }], etchings: [], tokens: [], mints: [], labels: [] };

function wall(store: Map<string, string>, gallery = false): { view: ArtWallComponent; reads: ReturnType<typeof vi.fn> } {
  const reads = vi.fn(() => of(summary));
  const storage = { getValue: (k: string) => store.get(k) ?? null, setValue: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
  const art = { available: true, recent$: reads, block$: reads, namedMints$: () => of([]) };
  const view = new ArtWallComponent(art as any, { markForCheck: () => undefined } as any, { nativeElement: { clientWidth: 1200 } } as any, storage as any);
  view.gallery = gallery;
  view.ngOnInit();
  return { view, reads };
}

describe('new images nobody has checked', () => {
  // Sizing the grid reads the window, which this test environment may not have.
  beforeEach(() => vi.stubGlobal('window', { innerWidth: 1280 }));
  afterEach(() => vi.unstubAllGlobals());

  it('keeps them closed until the visitor asks', () => {
    const { view } = wall(new Map());
    expect(view.state).toBe('ready');
    expect(view.images).toHaveLength(1);
    expect(view.revealed).toBe(false);
  });

  it('leaves the gallery off the home page, and reads nothing for it', () => {
    const { view, reads } = wall(new Map(), true);
    expect(view.present).toBe(false);
    expect(reads).not.toHaveBeenCalled();
  });

  it('remembers the choice for every page, and forgets it on request', () => {
    const store = new Map<string, string>();
    wall(store).view.reveal(true);
    expect(wall(store).view.revealed).toBe(true);
    const home = wall(store, true);
    expect(home.view.present).toBe(true);
    expect(home.reads).toHaveBeenCalledOnce();
    home.view.reveal(false);
    expect(wall(store).view.revealed).toBe(false);
  });

  it('draws no picture, not even a hidden one, before that', () => {
    const html = readFileSync('src/app/universe/art/art-wall.component.html', 'utf8');
    const mosaics = html.match(/<div class="mosaic"[^>]*>/g) ?? [];
    expect(mosaics.length).toBeGreaterThan(0);
    for (const mosaic of mosaics) { expect(mosaic).toMatch(/\*ngIf="revealed\b/); }
    expect(html.match(/src\(img\.id\)/g)).toHaveLength(1);
  });
});
