import { describe, expect, it, vi } from 'vitest';
import { firstValueFrom, of } from 'rxjs';
import { UniverseHubService } from './universe-hub.service';

describe('UniverseHubService collection & protocol metadata fidelity', () => {
  it('preserves null protocol and null item count instead of silently defaulting to ordinal or 0', async () => {
    const http = {
      get: vi.fn((url: string) => {
        if (url.includes('/collection-cache/catalog/')) {
          return of({
            data: {
              collections: [
                { slug: 'zero-items', name: 'Zero Items', totalItems: 0, assetProtocol: 'unat', verified: true },
                { slug: 'missing-meta', name: 'Missing Meta', totalItems: null, verified: false },
              ],
            },
          });
        }
        return of({});
      }),
    };
    const svc = new UniverseHubService(http as any);
    const list = await firstValueFrom(svc.collections$('ordinals'));
    expect(list).toHaveLength(2);
    expect(list?.[0].items).toBe(0);
    expect(list?.[0].protocol).toBe('unat');
    expect(list?.[1].items).toBeNull();
    expect(list?.[1].protocol).toBeNull();
  });

  it('retains requested slug on pending development responses instead of treating as missing', async () => {
    const http = {
      get: vi.fn(() => of({ status: 'pending', data: { slug: '', collection_id: '', inscriptions: [] } })),
    };
    const svc = new UniverseHubService(http as any);
    const detail = await firstValueFrom(svc.collection$('bitcoin-frogs'));
    expect(detail).not.toBeNull();
    expect(detail?.pending).toBe(true);
    expect(detail?.slug).toBe('bitcoin-frogs');
    expect(detail?.items).toBeNull();
    expect(detail?.protocol).toBeNull();
  });

  it('retains non-inscription protocol items and repeated typed attributes without discarding traits', async () => {
    const inscId = 'a'.repeat(64) + 'i0';
    const http = {
      get: vi.fn(() => of({
        generationId: 'gen-123',
        items: [
          {
            inscriptionId: inscId,
            assetProtocol: 'ordinal',
            name: 'Frog #1',
            inscriptionNumber: 100,
            attributes: [
              { trait_type: 'Background', value: 'Bitcoin Orange' },
              { trait_type: 'Level', value: 0 },
              { trait_type: 'Animated', value: false },
            ],
          },
          {
            itemId: 'unat:block:8063',
            protocol: 'unat',
            name: 'Natcat #8063',
            attributes: [
              { trait_type: 'Color Body', value: 'Orange' },
              { trait_type: 'Color Body', value: 'Gold' },
            ],
          },
        ],
      })),
    };
    const svc = new UniverseHubService(http as any);
    const items = await firstValueFrom(svc.items$('dmtnatcats', 48));
    expect(items).toHaveLength(2);
    expect(items?.[0].inscriptionId).toBe(inscId);
    expect(items?.[0].attributes.map((a) => a.typedKey)).toEqual(['str:bitcoin orange', 'num:0', 'bool:false']);
    expect(items?.[1].inscriptionId).toBeNull();
    expect(items?.[1].itemKey).toBe('unat:block:8063');
    expect(items?.[1].protocol).toBe('unat');
    expect(items?.[1].attributes).toHaveLength(2);
  });

  it('reads traits and trait values with health coverage metadata', async () => {
    const http = {
      get: vi.fn((url: string) => {
        if (url.endsWith('/traits')) {
          return of({
            data: [{ id: 't1', key: 'Background', normalized: 'background', valueCount: 13, values: [] }],
            nextCursor: null,
            health: {
              collectionId: 'bitcoin-frogs',
              status: 'ready',
              generationId: 'f78c7f3a',
              supply: 10000,
              metadataCoverage: 100,
              traitCoverage: 100,
            },
          });
        }
        return of({
          data: [{ id: 'v1', value: 'Bitcoin Orange', normalized: 'bitcoin orange', totalCount: 769, matchingCount: 769, supplyPercentage: 7.69 }],
        });
      }),
    };
    const svc = new UniverseHubService(http as any);
    const traits = await firstValueFrom(svc.traits$('bitcoin-frogs'));
    expect(traits?.traits).toHaveLength(1);
    expect(traits?.traits[0].key).toBe('Background');
    expect(traits?.health?.supply).toBe(10000);
    expect(traits?.health?.traitCoverage).toBe(100);

    const vals = await firstValueFrom(svc.traitValues$('bitcoin-frogs', 't1'));
    expect(vals).toHaveLength(1);
    expect(vals?.[0].value).toBe('Bitcoin Orange');
    expect(vals?.[0].totalCount).toBe(769);
  });

  it('returns cursor pagination metadata and deduplicates items in itemsPage$', async () => {
    const id1 = '1'.repeat(64) + 'i0';
    const id2 = '2'.repeat(64) + 'i0';
    const http = {
      get: vi.fn(() => of({
        generationId: 'gen-page-1',
        nextCursor: 'cursor-abc',
        items: [
          { inscriptionId: id1, name: 'Item 1' },
          { inscriptionId: id1, name: 'Item 1 duplicate' },
          { inscriptionId: id2, name: 'Item 2' },
        ],
      })),
    };
    const svc = new UniverseHubService(http as any);
    const page = await firstValueFrom(svc.itemsPage$('bitcoin-frogs', 48));
    expect(page?.items).toHaveLength(2);
    expect(page?.nextCursor).toBe('cursor-abc');
    expect(page?.generationId).toBe('gen-page-1');
  });
});
