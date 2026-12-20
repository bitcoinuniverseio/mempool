import { describe, expect, it } from 'vitest';
import {
  CollectionHealth,
  CollectionItemMetadata,
  MISSING_TRAIT_VALUE_TOKEN,
  MetadataSnapshot,
  compareMetadataSnapshots,
  decodeTraitFilterParam,
  encodeTraitFilterParam,
  evaluateRarityQualification,
  extractItemAttributes,
  filterCollectionItems,
  sanitizeMetadataUrl,
} from './collection-metadata';

describe('collection-metadata', () => {
  it('preserves typed 0, false, null, empty string, Unicode, arrays, and repeated attributes', () => {
    const attrs = extractItemAttributes({
      attributes: [
        { trait_type: 'Color Body', value: 'Orange' },
        { trait_type: 'Color Body', value: 'Gold' }, // repeated attribute (e.g. dmtnatcats)
        { trait_type: 'Level', value: 0 },
        { trait_type: 'Level', value: '0' },
        { trait_type: 'Animated', value: false },
        { trait_type: 'Animated', value: 'false' },
        { trait_type: 'EmptyNote', value: '' },
        { trait_type: 'NullTrait', value: null },
        { trait_type: 'Symbol', value: '🐸ビットコイン' },
        { trait_type: 'Tags', value: ['rare', 0, false] },
      ],
    });

    expect(attrs).toHaveLength(10);
    expect(attrs.filter((a) => a.traitType === 'Color Body')).toHaveLength(2);
    // Distinct typed keys for 0 vs "0" and false vs "false" and null vs ""
    expect(attrs[2].typedKey).toBe('num:0');
    expect(attrs[2].displayValue).toBe('0');
    expect(attrs[3].typedKey).toBe('str:0');
    expect(attrs[4].typedKey).toBe('bool:false');
    expect(attrs[4].displayValue).toBe('false');
    expect(attrs[5].typedKey).toBe('str:false');
    expect(attrs[6].typedKey).toBe('str:');
    expect(attrs[6].displayValue).toBe('""');
    expect(attrs[7].typedKey).toBe('null:null');
    expect(attrs[7].displayValue).toBe('null');
    expect(attrs[8].displayValue).toBe('🐸ビットコイン');
    expect(attrs[9].displayValue).toBe('[rare, 0, false]');
  });

  it('sanitizes hostile URLs and control characters', () => {
    expect(sanitizeMetadataUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMetadataUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMetadataUrl('http://insecure.example/x')).toBeNull();
    expect(sanitizeMetadataUrl('https://bitcoinuniverse.io/collection/bitcoin-frogs')).toBe(
      'https://bitcoinuniverse.io/collection/bitcoin-frogs',
    );
    const attrs = extractItemAttributes({
      attributes: [{ trait_type: 'Bio\u0000', value: 'safe\u0007text' }],
    });
    expect(attrs[0].traitType).toBe('Bio');
    expect(attrs[0].displayValue).toBe('safetext');
  });

  it('filters multi-value OR within a trait type, AND across types, missing values, and numeric ranges', () => {
    const mk = (id: string, price: number | null, attrs: unknown[]): CollectionItemMetadata => ({
      itemKey: id,
      inscriptionId: id,
      protocol: 'ordinal',
      name: id,
      number: Number(id.slice(-1)),
      image: null,
      price,
      contentType: 'image/png',
      generationId: 'gen-1',
      rarityRank: Number(id.slice(-1)),
      rarityScore: 10,
      attributes: extractItemAttributes({ attributes: attrs }),
    });
    const items = [
      mk('i1', 500, [{ trait_type: 'Background', value: 'Black' }, { trait_type: 'Body', value: 'Green' }, { trait_type: 'Score', value: 10 }]),
      mk('i2', 200, [{ trait_type: 'Background', value: 'Blue' }, { trait_type: 'Body', value: 'Green' }, { trait_type: 'Score', value: 25 }]),
      mk('i3', 300, [{ trait_type: 'Background', value: 'Black' }, { trait_type: 'Body', value: 'Gold' }, { trait_type: 'Score', value: 0 }]),
      mk('i4', 100, [{ trait_type: 'Background', value: 'Orange' }]), // missing Body
    ];

    // OR within Background (Black OR Blue) AND Body = Green, sorted price-asc
    const res1 = filterCollectionItems(
      items,
      { selected: { background: ['str:black', 'str:blue'], body: ['str:green'] } },
      'price-asc',
    );
    expect(res1.map((x) => x.itemKey)).toEqual(['i2', 'i1']);

    // Missing Body filter
    const resMissing = filterCollectionItems(
      items,
      { selected: { body: [MISSING_TRAIT_VALUE_TOKEN] } },
    );
    expect(resMissing.map((x) => x.itemKey)).toEqual(['i4']);

    // Numeric range preserving 0
    const resRange = filterCollectionItems(
      items,
      { selected: {}, ranges: { score: { min: 0, max: 10 } } },
    );
    expect(resRange.map((x) => x.itemKey)).toEqual(['i1', 'i3']);

    // URL query param roundtrip
    const encoded = encodeTraitFilterParam({ selected: { background: ['str:black', 'str:blue'], body: ['str:green'] } });
    expect(encoded).toBeTruthy();
    expect(decodeTraitFilterParam(encoded)).toEqual({
      selected: { background: ['str:black', 'str:blue'], body: ['str:green'] },
    });
  });

  it('publishes rarity only for proved complete population and withholds incomplete or discrepant supply', () => {
    const complete: CollectionHealth = {
      collectionId: 'bitcoin-frogs',
      status: 'ready',
      generationId: 'f78c7f3a',
      supply: 10000,
      catalogSupply: 10000,
      metadataCoverage: 100,
      traitCoverage: 100,
      processedCount: 10000,
      missingCount: 0,
      excludedCount: 0,
      disputedCount: 0,
      inventoryRevision: '1',
      observedAt: '2026-12-20T14:00:00Z',
      source: 'unisat_verified',
      network: 'mainnet',
    };
    expect(evaluateRarityQualification(complete).published).toBe(true);

    // dmtnatcats discrepancy: 8063 catalog vs 8064 supply, 99.99% coverage -> withheld!
    const discrepant: CollectionHealth = {
      ...complete,
      collectionId: 'dmtnatcats',
      supply: 8064,
      catalogSupply: 8063,
      metadataCoverage: 99.99,
      traitCoverage: 99.99,
    };
    const withheld = evaluateRarityQualification(discrepant);
    expect(withheld.published).toBe(false);
    expect(withheld.withheldReason).toMatch(/incomplete|coverage/i);
  });

  it('compares pinned metadata snapshots, separating trait deltas, membership changes, and lost coverage', () => {
    const prior: MetadataSnapshot = {
      schemaVersion: 'universe-metadata-snapshot-v1',
      chain: 'bitcoin',
      network: 'mainnet',
      protocol: 'ordinal',
      collectionKey: 'bitcoin-frogs',
      itemKey: 'aaaa'.repeat(16) + 'i0',
      generationId: 'gen-1',
      blockHeightAtomic: '980900',
      blockHash: '0000' + '1'.repeat(60),
      observedAt: '2026-12-20T12:00:00Z',
      memberPresent: true,
      coverageComplete: true,
      coverageReason: null,
      attributes: extractItemAttributes({
        attributes: [{ trait_type: 'Background', value: 'Blue' }, { trait_type: 'Body', value: 'Green' }],
      }),
    };

    // Lost coverage must NEVER produce false trait removals or membership removals
    const degraded = compareMetadataSnapshots(prior, {
      ...prior,
      generationId: 'gen-2',
      memberPresent: false,
      coverageComplete: false,
      coverageReason: 'collection-cache partial',
      attributes: [],
    });
    expect(degraded.valid).toBe(true);
    expect(degraded.lostCoverage).toBe(true);
    expect(degraded.membershipDelta).toBe('unproven_coverage_loss');
    expect(degraded.changedMembership).toBe(false);
    expect(degraded.changedTraits).toHaveLength(0);

    // Proved trait change + reorg hash divergence
    const changed = compareMetadataSnapshots(prior, {
      ...prior,
      generationId: 'gen-3',
      blockHash: '0000' + '2'.repeat(60),
      attributes: extractItemAttributes({
        attributes: [{ trait_type: 'Background', value: 'Bitcoin Orange' }, { trait_type: 'Body', value: 'Green' }],
      }),
    });
    expect(changed.ancestryDiverged).toBe(true);
    expect(changed.changedTraits).toHaveLength(1);
    expect(changed.changedTraits[0]).toEqual({
      traitType: 'Background',
      kind: 'changed',
      before: ['str:blue'],
      after: ['str:bitcoin orange'],
    });

    // Cross-network replay rejected
    const wrongNet = compareMetadataSnapshots(prior, { ...prior, network: 'testnet4' });
    expect(wrongNet.valid).toBe(false);
    expect(wrongNet.rejectionReason).toMatch(/Cross-scope/);
  });
});
