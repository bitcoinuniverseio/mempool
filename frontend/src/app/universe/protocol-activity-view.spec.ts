import { readActivityRows, activitySummary } from './protocol-activity-view';
import type { ExplorerProtocolActivityPage, ExplorerProtocolObjectsPage } from './universe.types';

describe('readActivityRows', () => {
  it('reads the common identity, kind, transaction and height keys', () => {
    const rows = readActivityRows([
      {
        eventId: 'mezcal:0:0:deploy',
        kind: 'deploy',
        txid: 'ab'.repeat(32),
        heightAtomic: '898944',
        amountAtomic: '1000',
      },
    ]);
    expect(rows[0].id).toBe('mezcal:0:0:deploy');
    expect(rows[0].kind).toBe('deploy');
    expect(rows[0].txid).toBe('ab'.repeat(32));
    expect(rows[0].heightAtomic).toBe('898944');
    expect(rows[0].unnamedFields).toBe(1);
  });

  it('falls back through the alias key sets the authorities actually publish', () => {
    const rows = readActivityRows([
      { id: 'asset-1', type: 'mint', anchor_txid: 'cd'.repeat(32), block_height: 898945 },
    ]);
    expect(rows[0].id).toBe('asset-1');
    expect(rows[0].kind).toBe('mint');
    expect(rows[0].txid).toBe('cd'.repeat(32));
    expect(rows[0].heightAtomic).toBe('898945');
  });

  it('keeps a record it cannot name rather than guessing columns', () => {
    const rows = readActivityRows([{ customShape: { nested: true } }]);
    expect(rows[0].id).toBeNull();
    expect(rows[0].kind).toBeNull();
    expect(rows[0].txid).toBeNull();
    expect(rows[0].heightAtomic).toBeNull();
    expect(rows[0].unnamedFields).toBe(1);
    expect(rows[0].record).toEqual({ customShape: { nested: true } });
  });

  it('reads an empty page as empty', () => {
    expect(readActivityRows([])).toEqual([]);
  });

  it('orders activity rows newest-first by block height while preserving ties', () => {
    const rows = readActivityRows([
      { eventId: 'old', heightAtomic: '890000' },
      { eventId: 'new-a', heightAtomic: '910000' },
      { eventId: 'no-height' },
      { eventId: 'new-b', heightAtomic: '910000' },
      { eventId: 'mid', heightAtomic: '900000' },
    ]);
    expect(rows.map((row) => row.id)).toEqual(['new-a', 'new-b', 'mid', 'old', 'no-height']);
  });
});

function page(overrides: Partial<ExplorerProtocolActivityPage> = {}): ExplorerProtocolActivityPage {
  return {
    schemaVersion: 'universe-protocol-activity-v1',
    protocolId: 'mezcal',
    state: 'served',
    authorityId: 'index-mezcal',
    feedPath: '/token-explorer/mezcal',
    source: null,
    assets: [],
    events: [],
    invalidations: [],
    holderSnapshots: [],
    nextCursor: null,
    hasMore: false,
    checkpoint: null,
    degradedReason: null,
    observedAt: '2026-09-02T12:00:00.000Z',
    ...overrides,
  };
}

describe('activitySummary', () => {
  it('counts what a served page carries without rounding to zero', () => {
    expect(activitySummary(page({ events: [{}], assets: [{}, {}] })))
      .toBe('The authority answered: 1 event, 2 assets in this page of its feed.');
    expect(activitySummary(page({ invalidations: [{}] })))
      .toBe('The authority answered: 1 invalidation in this page of its feed.');
  });

  it('says an empty served page is a real answer', () => {
    expect(activitySummary(page()))
      .toBe('The authority answered: no activity in this page of its feed.');
  });

  it('says what is missing for every unserved state', () => {
    expect(activitySummary(page({ state: 'unconfigured' })))
      .toBe('No authority for this protocol is configured in this deployment, so its activity is not shown.');
    expect(activitySummary(page({ state: 'unavailable', degradedReason: 'The index-mezcal authority did not answer with a usable feed page (transport).' })))
      .toBe('The index-mezcal authority did not answer with a usable feed page (transport).');
    expect(activitySummary(page({ state: 'unsupported' })))
      .toBe('This protocol has no activity feed this explorer reads yet.');
  });

  it.each(['unconfigured', 'unavailable', 'unsupported'] as const)('keeps the owned %s reason visible', (state) => {
    const degradedReason = 'The authority needs configuration or recovery before this read can complete.';
    expect(activitySummary(page({ state, degradedReason }))).toBe(degradedReason);
    const objects: ExplorerProtocolObjectsPage = {
      schemaVersion: 'universe-protocol-objects-v1', protocolId: 'names', state,
      authorityId: null, objectsPath: null, items: [], nextCursor: null, checkpoint: null,
      degradedReason, observedAt: null,
    };
    expect(objectsSummary(objects, 0)).toBe(degradedReason);
  });
});

import { readObjectRows, objectsSummary } from './protocol-activity-view';

describe('readObjectRows', () => {
  it('explains unavailable read-only collections without displaying internal route or custody operations', () => {
    const objects: ExplorerProtocolObjectsPage = {
      schemaVersion: 'universe-protocol-objects-v1', protocolId: 'names', state: 'unavailable',
      authorityId: null, objectsPath: null, items: [], nextCursor: null, checkpoint: null,
      degradedReason: 'The legacy Marketplace objects GET is quarantined because it performs maintenance or custody transitions. A qualified read-only catalog has not been configured.', observedAt: null,
    };
    expect(objectsSummary(objects, 0)).toBe('A verified read-only collection is not available on this network.');
    expect(objects.degradedReason).toContain('custody transitions');
  });
  it('describes an Ordex page as the local journal, never as the whole collection', () => {
    const objects: ExplorerProtocolObjectsPage = {
      schemaVersion: 'universe-protocol-objects-v1', protocolId: 'ordex', state: 'served',
      authorityId: 'ordex-journal', objectsPath: '/api/ordex/orders', items: [], nextCursor: null, checkpoint: null,
      ordexJournal: {
        scope: 'local-order-journal', network: 'mainnet', generation: 'a'.repeat(64), totalVisible: 40,
        filter: 'visible-non-withdrawn', sort: 'created-desc-id-asc',
        currentVerification: { performed: false, reason: 'not performed' },
      },
      degradedReason: null, observedAt: '2026-10-18T00:00:00.000Z',
    };
    expect(objectsSummary(objects, 25)).toBe("This deployment's Ordex journal answered: 25 of 40 imported orders.");
    expect(objectsSummary({ ...objects, ordexJournal: { ...objects.ordexJournal!, totalVisible: 0 } }, 0))
      .toBe("This deployment's Ordex journal answered: 0 of 0 imported orders.");
  });
  it('reads the identity and status keys the object collections publish', () => {
    const rows = readObjectRows([
      { id: 'asset-1', status: 'alive', owner: 'bc1qexample', supply: '1000' },
    ]);
    expect(rows[0].id).toBe('asset-1');
    expect(rows[0].kind).toBe('alive');
    expect(rows[0].unnamedFields).toBe(2);
  });

  it('falls back through the identity aliases per authority', () => {
    const rows = readObjectRows([
      { artifact_id: 'artifact:0:0', status: 'ALIVE' },
      { worldId: 'w-1' },
      { objectKey: 'aa'.repeat(32) },
    ]);
    expect(rows.map((row) => row.id)).toEqual(['artifact:0:0', 'w-1', 'aa'.repeat(32)]);
  });

  it('keeps an unnamed record rather than inventing columns', () => {
    const rows = readObjectRows([{ shape: { deep: true } }]);
    expect(rows[0].id).toBeNull();
    expect(rows[0].unnamedFields).toBe(1);
  });
});
