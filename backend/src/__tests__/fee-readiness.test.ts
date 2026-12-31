import { defaultMock, isolatedBackend, quietLogger } from '../../test-support/isolated-backend-helper';
import { MainThreadTurn } from '../api/main-thread-turn';
import { BlockHashReads } from '../api/bitcoin/block-hash-reads';
import { FeeHistogramCache } from '../api/fee-histogram';
import { bitcoinObservationMatches } from '../api/bitcoin/bitcoin-source-observation';
import { rbfRestoreState } from '../api/rbf-snapshot';

const HASH = 'a'.repeat(64);
function fixture(rbfState?: typeof rbfRestoreState, extra: Record<string, any> = {}) {
  const state = { synced: true, network: 'main', tip: { height: 123, id: HASH }, poll: Date.now(), minimum: 0.000001,
    nodeHash: HASH, nodeHeight: 123, nodeObserved: Date.now(), nodeIbd: false };
  const config = { MEMPOOL: { NETWORK: 'mainnet', INITIAL_BLOCKS_AMOUNT: 8 }, FIAT_PRICE: {}, STATISTICS: {}, DATABASE: {}, WALLETS: {} };
  const info = { $updateChainSync: async () => {}, getBackendInfo: () => ({ chainSync: { chain: state.network, blocks: state.nodeHeight, headers: state.nodeHeight,
    initialBlockDownload: state.nodeIbd, blockHash: state.nodeHash, checkedAt: new Date(state.nodeObserved).toISOString(), verificationProgress: 1 } }) };
  const mempool = { isInSync: () => state.synced, getLastMempoolUpdateAt: () => state.poll,
    getMempoolInfo: () => ({ mempoolminfee: state.minimum }), getLatestTransactions: () => [], getVBytesPerSecond: () => 0 };
  const blocks = { getBlocks: () => [state.tip] };
  const projected = { getMempoolBlocks: () => [], getMempoolBlocksWithTransactions: () => [], getMempoolBlockDeltas: () => [],
    $updateBlockTemplates: async () => {}, $makeBlockTemplates: async () => {} };
  Object.assign(mempool, { getMempool: () => ({}), getMempoolCandidates: () => ({}), getSpendMap: () => new Map(),
    handleRbfTransactions: () => {}, removeFromSpendMap: () => {}, addToSpendMap: () => {}, getAccelerations: () => ({}) });
  const fees = isolatedBackend('api/fee-api.ts', {
    '../config': defaultMock(config), './mempool': defaultMock(mempool), './blocks': defaultMock(blocks), './mempool-blocks': defaultMock(projected),
    './backend-info': defaultMock(info), './bitcoin/bitcoin-source-observation': { bitcoinObservationMatches },
  }).default;
  // Each fixture owns the real availability state independently of fee readiness.
  const rbfSnapshot = isolatedBackend('api/rbf-snapshot.ts', { fs: require('fs') });
  const websocket = isolatedBackend('api/websocket-handler.ts', {
    './main-thread-turn': { MainThreadTurn },
    '../config': defaultMock(config), './mempool': defaultMock(mempool), './blocks': defaultMock(blocks), './mempool-blocks': defaultMock(projected),
    './fee-api': { ...defaultMock(fees), FEE_ESTIMATE_MAX_AGE_MS: 120_000 }, '../logger': quietLogger,
    './difficulty-adjustment': defaultMock({ getDifficultyAdjustment: () => null }),
    './backend-info': defaultMock(info), './bitcoin/bitcoin-source-observation': { bitcoinObservationMatches },
    '../tasks/price-updater': defaultMock({ getAdvertisedPrices: () => ({}) }),
    './loading-indicators': defaultMock({ getLoadingIndicators: () => ({}) }),
    './common': { Common: { findRbfTransactions: () => ({}), findMinedRbfTransactions: () => ({}) } },
    './rbf-cache': defaultMock({ getRbfChanges: () => ({ trees: {} }), getRbfTrees: () => ({}), getLatestRbfSummary: () => [] }),
    './rbf-snapshot': { ...rbfSnapshot, rbfRestoreState: rbfState ?? rbfSnapshot.rbfRestoreState },
    './services/acceleration': defaultMock({ getAccelerations: () => ({}), getAccelerationDelta: () => [] }),
    ...extra,
  }).default;
  const messages: any[] = [];
  websocket.addWebsocketServer({ clients: new Set([{ readyState: 1, 'want-stats': true, send: (value: string) => messages.push(JSON.parse(value)) }]) });
  const routes = isolatedBackend('api/bitcoin/bitcoin.routes.ts', {
    '../../config': defaultMock(config), '../mempool': defaultMock(mempool), '../fee-api': defaultMock(fees), './block-hash-reads': { BlockHashReads }, '../fee-histogram': { FeeHistogramCache },
    '../rbf-snapshot': { ...rbfSnapshot, rbfRestoreState: rbfState ?? rbfSnapshot.rbfRestoreState },
  }).default;
  return { state, config, fees, websocket, messages, routes, rbfSnapshot };
}

beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(1_790_000_000_000));
afterEach(() => jest.restoreAllMocks());

test('unavailable retained RBF history remains explicit without qualifying or disabling independently proved fees', () => {
  const ambient = rbfRestoreState.diagnostic();
  let isolatedState!: typeof rbfRestoreState;
  jest.isolateModules(() => { isolatedState = jest.requireActual('../api/rbf-snapshot').rbfRestoreState; });
  isolatedState.fail('snapshot-restore-failed');
  const { fees, websocket } = fixture(isolatedState);
  expect(fees.getFeeEstimate().status).toBe('unavailable');
  websocket.handleMempoolObservation(true);
  const bootstrap = JSON.parse(websocket.getSerializedInitData());
  expect(bootstrap.feeEstimate.status).toBe('ready');
  expect(bootstrap.rbfHistoryAvailability).toEqual({ schemaVersion: 'universe-rbf-history-availability-v1',
    status: 'unavailable', reason: 'snapshot-restore-failed' });
  expect(rbfRestoreState.diagnostic()).toEqual(ambient);
});

test('bootstrap requires producer proof, empty indicators cannot qualify cached fees, and restored sync needs a new poll', () => {
  const { state, fees, websocket, messages } = fixture();
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'unavailable', values: null, observedAt: null });
  websocket.handleMempoolObservation(true);
  const ready = JSON.parse(websocket.getSerializedInitData());
  expect(ready.feeEstimate).toMatchObject({ status: 'ready', tip: { height: 123, hash: HASH }, reason: null });
  expect(ready.fees).toEqual(ready.feeEstimate.values);
  expect(ready.rbfHistoryAvailability).toEqual({schemaVersion:'universe-rbf-history-availability-v1',status:'unavailable',reason:'rbf_restore_pending'});
  expect(ready.liveObservation).toMatchObject({ status: 'ready', schemaVersion: 'universe-live-observation-v1' });
  state.synced = false;
  websocket.handleLoadingChanged({});
  expect(messages.at(-1)).toMatchObject({ loadingIndicators: {}, fees: null, feeEstimate: { status: 'syncing', values: null } });
  expect(JSON.parse(websocket.getSerializedInitData()).fees).toBeUndefined();
  state.synced = true;
  expect(fees.getFeeEstimate().status).toBe('syncing');
  websocket.handleMempoolObservation(true);
  expect(fees.getFeeEstimate().status).toBe('ready');
});

test('both incremental and block socket paths emit null fees and an explicit envelope after synchronization loss', async () => {
  const { state, websocket, messages } = fixture();
  websocket.handleMempoolObservation(true);
  state.synced = false;
  await websocket.$handleMempoolChange({}, 0, [], [], []);
  expect(messages.at(-1)).toMatchObject({ fees: null, feeEstimate: { status: 'syncing', values: null } });
  await websocket.handleNewBlock(state.tip, [], []);
  expect(messages.at(-1)).toMatchObject({ fees: null, feeEstimate: { status: 'syncing', values: null } });
});

test('bootstrap and shared publications refresh existing node metadata without renewing its observation', () => {
  const { state, websocket, messages } = fixture();
  websocket.handleMempoolObservation(true);
  const initial = JSON.parse(websocket.getSerializedInitData()).backendInfo.chainSync;
  state.nodeHeight = state.tip.height = 124;
  state.nodeObserved += 30_000;
  jest.spyOn(Date, 'now').mockReturnValue(state.nodeObserved);
  websocket.handleMempoolObservation(true);
  expect(messages.at(-1).backendInfo.chainSync).toMatchObject({ blocks: 124, checkedAt: new Date(state.nodeObserved).toISOString() });
  const current = JSON.parse(websocket.getSerializedInitData()).backendInfo.chainSync;
  expect(current.checkedAt).not.toBe(initial.checkedAt);
  expect(current.blocks).toBe(124);
  jest.spyOn(Date, 'now').mockReturnValue(state.nodeObserved + 120_001);
  const expired = JSON.parse(websocket.getSerializedInitData());
  expect(expired.backendInfo.chainSync).toEqual(current);
  expect(expired.liveObservation.status).toBe('stale');
  expect(expired.feeEstimate.values).toBeNull();
});

test('readers cannot renew observation age, stale bootstrap clears fees, and a stale block cannot renew stalled mempool', () => {
  const { state, fees, websocket } = fixture();
  websocket.handleMempoolObservation(true);
  const original = fees.getFeeEstimate().observedAt;
  const observed = Date.parse(original);
  jest.spyOn(Date, 'now').mockReturnValue(observed + 120_001);
  state.poll = observed;
  const cached = JSON.parse(websocket.getSerializedInitData());
  expect(cached.feeEstimate).toMatchObject({ status: 'stale', values: null, observedAt: original });
  expect(cached.liveObservation.status).toBe('stale');
  expect(cached.fees).toBeUndefined();
  expect(fees.observeBlock(state.tip).status).toBe('stale');
});

test('network change and invalid checkpoint cannot reuse prior successful fees', () => {
  const { config, state, fees, websocket } = fixture();
  websocket.handleMempoolObservation(true);
  config.MEMPOOL.NETWORK = 'testnet';
  expect(fees.getFeeEstimate()).toMatchObject({ network: 'testnet', status: 'unavailable', observedAt: null, tip: null, values: null });
  expect(JSON.parse(websocket.getSerializedInitData()).liveObservation).toMatchObject({ network: 'testnet', status: 'unavailable', observedAt: null });
  state.tip.id = 'invalid';
  expect(fees.observe().status).toBe('unavailable');
  state.tip.id = HASH;
  config.MEMPOOL.NETWORK = 'mainnet';
  state.minimum = NaN;
  expect(fees.observe()).toMatchObject({ status: 'unavailable', values: null, reason: 'invalid-fee-calculation' });
});

test('a block near poll expiry cannot extend fee freshness, and partial polls cannot renew it', () => {
  const { state, fees, websocket } = fixture();
  websocket.handleMempoolObservation(true);
  const pollAt = Date.parse(fees.getFeeEstimate().observedAt);
  jest.spyOn(Date, 'now').mockReturnValue(pollAt + 119_000);
  state.tip.height = state.nodeHeight = 124;
  state.nodeObserved = pollAt + 119_000;
  expect(fees.observeBlock(state.tip).status).toBe('ready');
  expect(Date.parse(fees.getFeeEstimate().observedAt)).toBe(pollAt);
  // The general mempool timestamp can advance after partial work. It is not
  // the producer's complete-poll freshness anchor.
  state.poll = pollAt + 120_000;
  jest.spyOn(Date, 'now').mockReturnValue(pollAt + 120_000);
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'stale', values: null });
  expect(fees.observeBlock({ height: 125, id: HASH }).status).toBe('stale');
  websocket.handleMempoolObservation(false);
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'syncing', values: null });
  expect(fees.observeBlock(state.tip).status).toBe('stale');
  state.nodeObserved = pollAt + 120_000;
  websocket.handleMempoolObservation(true);
  expect(fees.getFeeEstimate().status).toBe('ready');
});

test('actual wrong-network or forked Core evidence cannot qualify fees or live bootstrap', () => {
  const { state, fees, websocket } = fixture();
  state.network = 'signet';
  websocket.handleMempoolObservation(true);
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'syncing', values: null, reason: 'node-checkpoint-unverified' });
  expect(JSON.parse(websocket.getSerializedInitData()).liveObservation.status).not.toBe('ready');
  state.network = 'main';
  state.nodeHash = 'b'.repeat(64);
  websocket.handleMempoolObservation(true);
  expect(fees.getFeeEstimate().values).toBeNull();
  state.nodeHash = HASH;
  websocket.handleMempoolObservation(true);
  expect(fees.getFeeEstimate().status).toBe('ready');
  state.nodeIbd = true;
  expect(fees.getFeeEstimate().values).toBeNull();
  expect(JSON.parse(websocket.getSerializedInitData()).liveObservation.status).not.toBe('ready');
});

test.each(['getRecommendedFees', 'getPreciseRecommendedFees'])('REST %s retains synchronization guard and rejects stale observations', method => {
  const { fees, websocket, state, routes } = fixture();
  const res = { statusCode: 200, status: jest.fn().mockReturnThis(), send: jest.fn(), json: jest.fn() };
  routes[method]({}, res);
  expect(res.status).toHaveBeenCalledWith(503);
  websocket.handleMempoolObservation(true);
  routes[method]({}, res);
  expect(res.json).toHaveBeenCalledWith(fees.getObservedRecommendedFee(method === 'getPreciseRecommendedFees'));
  const observed = Date.parse(fees.getFeeEstimate().observedAt);
  jest.spyOn(Date, 'now').mockReturnValue(observed + 120_001);
  res.json.mockClear();
  res.status.mockClear();
  routes[method]({}, res);
  expect(res.status).toHaveBeenCalledWith(503);
  expect(res.json).not.toHaveBeenCalled();
  state.synced = false;
  res.json.mockClear();
  routes[method]({}, res);
  expect(res.statusCode).toBe(503);
  expect(res.json).not.toHaveBeenCalled();
});

const NOW = 1_790_000_000_000;
const at = (ms: number) => jest.spyOn(Date, 'now').mockReturnValue(ms);
const iso = (ms: number) => new Date(ms).toISOString();

test('fees are dated when the node was asked, and completion only records how long the poll took', () => {
  const { fees, websocket, messages } = fixture();
  websocket.handleMempoolObservation(true, { snapshotAt: NOW - 90_000, completedAt: NOW });
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'ready', observedAt: iso(NOW - 90_000), completedAt: iso(NOW), pollDurationMs: 90_000, lastKnown: null });
  expect(messages.at(-1).liveObservation).toMatchObject({ status: 'ready', observedAt: iso(NOW - 90_000) });
  at(NOW + 30_000);
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'stale', values: null, observedAt: iso(NOW - 90_000) });
  expect(JSON.parse(websocket.getSerializedInitData()).liveObservation.status).toBe('stale');
});

test('a poll slower than the limit never reads as live, and its values are kept with their true date', () => {
  const { fees, websocket, messages, state } = fixture();
  websocket.handleMempoolObservation(true, { snapshotAt: NOW - 400_024, completedAt: NOW });
  expect(messages.at(-1)).toMatchObject({ fees: null, feeEstimate: { status: 'stale', values: null,
    lastKnown: { observedAt: iso(NOW - 400_024), completedAt: iso(NOW), tip: { height: 123, hash: HASH } } } });
  expect(Object.keys(messages.at(-1).feeEstimate.lastKnown.values)).toHaveLength(5);
  expect(fees.getObservedRecommendedFee(false)).toBeNull();
  expect(fees.observeBlock(state.tip)).toMatchObject({ status: 'stale', values: null });
});

test('a partial poll keeps a complete estimate that is still current, without renewing it', () => {
  const { fees, websocket, messages } = fixture();
  websocket.handleMempoolObservation(true, { snapshotAt: NOW, completedAt: NOW });
  at(NOW + 60_000);
  websocket.handleMempoolObservation(false, { snapshotAt: NOW + 55_000, completedAt: NOW + 60_000 });
  expect(messages.at(-1).feeEstimate).toMatchObject({ status: 'ready', observedAt: iso(NOW) });
  at(NOW + 120_000);
  websocket.handleMempoolObservation(false, { snapshotAt: NOW + 115_000, completedAt: NOW + 120_000 });
  expect(fees.getFeeEstimate()).toMatchObject({ values: null, lastKnown: { observedAt: iso(NOW) } });
  expect(fees.getFeeEstimate().status).not.toBe('ready');
});

test('the last known estimate survives a lost sync, and ends with its age limit or a network change', () => {
  const { config, fees, state, websocket } = fixture();
  expect(fees.getFeeEstimate().lastKnown).toBeNull();
  websocket.handleMempoolObservation(true);
  state.synced = false;
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'syncing', values: null, lastKnown: { observedAt: iso(NOW) } });
  config.MEMPOOL.NETWORK = 'testnet';
  expect(fees.getFeeEstimate().lastKnown).toBeNull();
  config.MEMPOOL.NETWORK = 'mainnet';
  at(NOW + 3_599_999);
  expect(fees.getFeeEstimate().lastKnown).toMatchObject({ observedAt: iso(NOW) });
  at(NOW + 3_600_000);
  expect(fees.getFeeEstimate().lastKnown).toBeNull();
});

test('a failed calculation neither becomes nor erases the last known estimate', () => {
  const { fees, state, websocket } = fixture();
  websocket.handleMempoolObservation(true);
  const { values } = fees.getFeeEstimate();
  state.minimum = NaN;
  expect(fees.observe()).toMatchObject({ status: 'unavailable', values: null, lastKnown: { observedAt: iso(NOW), values } });
});

test('REST estimate states current and last known fees apart, while the plain routes stay closed', () => {
  const { routes, websocket } = fixture();
  const get = (method: string) => {
    const res = { statusCode: 200, status: jest.fn().mockReturnThis(), send: jest.fn(), json: jest.fn(), setHeader: jest.fn() };
    routes[method]({}, res);
    return res;
  };
  expect(get('getFeeEstimate').json).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable', values: null, lastKnown: null }));
  websocket.handleMempoolObservation(true);
  expect(get('getFeeEstimate').json).toHaveBeenCalledWith(expect.objectContaining({ status: 'ready', lastKnown: null, servedAt: iso(NOW) }));
  at(NOW + 120_000);
  const stale = get('getFeeEstimate');
  expect(stale.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'stale', values: null, servedAt: iso(NOW + 120_000),
    lastKnown: expect.objectContaining({ observedAt: iso(NOW) }) }));
  expect(stale.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  expect(get('getRecommendedFees').status).toHaveBeenCalledWith(503);
});

test('a block brings fees back at once, also when the node tip was seen before the block was processed', () => {
  const { fees, state, websocket } = fixture();
  websocket.handleMempoolObservation(true);
  at(NOW + 20_000);
  state.nodeHeight = 124;
  state.nodeHash = 'b'.repeat(64);
  // A reader in this gap gets no current fees: they belong to the previous block.
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'syncing', values: null, reason: 'node-checkpoint-unverified', lastKnown: { observedAt: iso(NOW) } });
  expect(fees.getObservedRecommendedFee(false)).toBeNull();
  // The block does, without waiting for the next poll and without a newer date.
  expect(fees.observeBlock({ height: 124, id: 'b'.repeat(64) })).toMatchObject({ status: 'ready', observedAt: iso(NOW), tip: { height: 124 } });
  at(NOW + 120_000);
  expect(fees.getFeeEstimate()).toMatchObject({ status: 'stale', values: null });
});

test('a block after a tip mismatch cannot renew an expired poll or one from before a lost sync', () => {
  const { fees, state, websocket } = fixture();
  websocket.handleMempoolObservation(true);
  state.nodeHeight = 124;
  expect(fees.getFeeEstimate().status).toBe('syncing');
  at(NOW + 120_000);
  state.nodeObserved = NOW + 120_000;
  expect(fees.observeBlock({ height: 124, id: HASH }).status).toBe('stale');
  websocket.handleMempoolObservation(true);
  state.synced = false;
  expect(fees.getFeeEstimate().status).toBe('syncing');
  state.synced = true;
  expect(fees.observeBlock({ height: 124, id: HASH }).status).toBe('stale');
});

test.each([['still being read', 0], ['read', 1]])('a block audit is stored only once the saved replacements are known: %s', async (phase, stored) => {
  let state!: typeof rbfRestoreState;
  jest.isolateModules(() => { state = jest.requireActual('../api/rbf-snapshot').rbfRestoreState; });
  state.beginRestore(); if (phase === 'read') { state.completeRestore('restored'); }
  const saveAudit = jest.fn(async () => {}), auditBlock = jest.fn(() => ({ unseen: [], censored: [], added: [], prioritized: [], fresh: [], sigop: [], fullrbf: [], accelerated: [], score: 1, similarity: 1 }));
  const { state: chain, config, websocket, messages } = fixture(state, {
    './common': { Common: { findRbfTransactions: () => ({}), findMinedRbfTransactions: () => ({}), indexingEnabled: () => true } },
    './audit': defaultMock({ auditBlock }), './services/acceleration': defaultMock({ getAccelerations: () => ({}), getAccelerationDelta: () => [], isAcceleratedBlock: () => false }),
    '../repositories/BlocksAuditsRepository': defaultMock({ $saveAudit: saveAudit }), '../repositories/BlocksSummariesRepository': defaultMock({ $saveTemplate: async () => {} }),
    './mempool-blocks': defaultMock({ getMempoolBlocks: () => [], getMempoolBlocksWithTransactions: () => [], getMempoolBlockDeltas: () => [], $updateBlockTemplates: async () => {}, $makeBlockTemplates: async () => [] }),
  });
  (config.MEMPOOL as any).AUDIT = true;
  await websocket.handleNewBlock({ ...chain.tip, extras: { pool: { id: 1 } } }, [], []);
  expect(saveAudit).toHaveBeenCalledTimes(stored); expect(auditBlock).toHaveBeenCalledTimes(stored); expect(messages).toHaveLength(1);
});
