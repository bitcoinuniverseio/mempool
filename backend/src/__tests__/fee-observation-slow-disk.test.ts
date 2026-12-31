import * as fs from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { defaultMock, isolatedBackend, quietLogger } from '../../test-support/isolated-backend-helper';
import { MempoolIndex } from '../api/mempool-index';
import { MainThreadTurn } from '../api/main-thread-turn';
import { BlockHashReads } from '../api/bitcoin/block-hash-reads';
import { FeeHistogramCache } from '../api/fee-histogram';
import { bitcoinObservationMatches } from '../api/bitcoin/bitcoin-source-observation';
import { readRbfHistoryManifest } from '../api/rbf-history-manifest';
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: {
  $getRawTransaction: jest.fn(async (txid: string) => ({ txid, status: { confirmed: false } })),
} }));

// The live poll that ended at 08:23:48 UTC on 2026-12-24 spent this long after reading.
const STALL_MS = 73_624, NOW = 1_790_000_000_000, HASH = 'a'.repeat(64);
const id = (n: number): string => n.toString(16).padStart(64, '0');
const tx = (n: number): any => ({ txid: id(n), vsize: 100, weight: 400, fee: n, effectiveFeePerVsize: 1, adjustedFeePerVsize: 1, firstSeen: 1,
  vin: [{ sequence: 1, txid: id(900), vout: n }], vout: [{ value: n }], status: { confirmed: false } });
const iso = (at: number): string => new Date(at).toISOString();
const turns = async (): Promise<void> => { for (let n = 0; n < 200; n++) { await new Promise(resolve => setImmediate(resolve)); } };

describe('fees while a stage after the mempool read stalls', () => {
  let directory: string, now: number, rbf: any, state: any, RbfCache: any, release: () => void, held: Promise<void> | null;
  const hold = (): void => { held = new Promise(resolve => { release = () => { held = null; resolve(); }; }); };
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'nextTick', 'queueMicrotask', 'Date'] });
  beforeEach(async () => {
    directory = fs.mkdtempSync(join(await fs.promises.realpath(tmpdir()), 'fee-disk-')); now = NOW; held = null; release = () => undefined;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    jest.isolateModules(() => { state = jest.requireActual('../api/rbf-snapshot').rbfRestoreState; RbfCache = jest.requireActual('../api/rbf-cache').RbfCache; });
    state.beginRestore(); state.completeRestore('no-file');
    rbf = new RbfCache(); await rbf.configureBodyPersistence(directory);
    const open = fs.promises.open.bind(fs.promises);
    jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await open(...args), write = handle.write.bind(handle) as any;
      jest.spyOn(handle, 'write').mockImplementation(async (...given: any[]) => { if (held) { await held; } return write(...given); });
      return handle;
    });
  });
  afterEach(async () => { release(); await turns(); await rbf.closeBodies().catch(() => undefined); rbf.destroy(); jest.restoreAllMocks(); fs.rmSync(directory, { recursive: true, force: true }); });
  afterAll(() => { jest.clearAllTimers(); jest.useRealTimers(); });

  const saved = async (): Promise<void> => { const end = performance.now() + 60_000; while (rbf.savingBodies && performance.now() < end) { await new Promise(resolve => setTimeout(resolve, 2)); } expect(rbf.savingBodies).toBe(false); };
  function backend(templates: () => Promise<void> = async () => undefined) {
    const config = { MEMPOOL: { NETWORK: 'mainnet', BACKEND: 'electrum', INITIAL_BLOCKS_AMOUNT: 8, CLEAR_PROTECTION_MINUTES: 20 }, ESPLORA: { BATCH_QUERY_BASE_SIZE: 1000 },
      REDIS: { ENABLED: false }, FIAT_PRICE: {}, STATISTICS: {}, DATABASE: {}, WALLETS: {} };
    const tip = { height: 981_414, id: HASH };
    const info = { $updateChainSync: async () => undefined, getBackendInfo: () => ({ chainSync: { chain: 'main', blocks: tip.height, headers: tip.height,
      initialBlockDownload: false, blockHash: tip.id, checkedAt: iso(now), verificationProgress: 1 } }) };
    const indicators = defaultMock({ setProgress: () => undefined, getLoadingIndicators: () => ({}) });
    const blocks = defaultMock({ getBlocks: () => [tip], getCurrentBlockHeight: () => tip.height });
    const mempool = isolatedBackend('api/mempool.ts', {
      './mempool-index': { MempoolIndex }, './main-thread-turn': { MainThreadTurn },
      '../config': defaultMock(config), '../logger': quietLogger, './loading-indicators': indicators, './blocks': blocks, './rbf-cache': defaultMock(rbf),
      './common': { Common: { stripTransaction: (value: unknown) => value } },
      './transaction-utils': defaultMock({ $getMempoolTransactionsExtended: async (txids: string[]) => txids.map(txid => tx(parseInt(txid, 16))), extendMempoolTransaction: (value: unknown) => value }),
      './bitcoin/bitcoin-client': defaultMock({}), './services/acceleration': defaultMock({ getAccelerationDelta: () => [] }),
    }).default;
    mempool.mempoolInfo = { mempoolminfee: 0.000001 };
    const projected = defaultMock({ getMempoolBlocks: () => [], getMempoolBlocksWithTransactions: () => [], getMempoolBlockDeltas: () => [], $updateBlockTemplates: templates, $rustUpdateBlockTemplates: templates });
    const common = { '../config': defaultMock(config), './mempool': defaultMock(mempool), './blocks': blocks, './mempool-blocks': projected, './backend-info': defaultMock(info),
      './bitcoin/bitcoin-source-observation': { bitcoinObservationMatches } };
    const fees = isolatedBackend('api/fee-api.ts', common).default;
    const websocket = isolatedBackend('api/websocket-handler.ts', { ...common, './main-thread-turn': { MainThreadTurn }, './fee-api': { ...defaultMock(fees), FEE_ESTIMATE_MAX_AGE_MS: 120_000 }, '../logger': quietLogger,
      './difficulty-adjustment': defaultMock({ getDifficultyAdjustment: () => null }), '../tasks/price-updater': defaultMock({ getAdvertisedPrices: () => ({}) }),
      './loading-indicators': indicators, './common': { Common: { findRbfTransactions: () => ({}), findMinedRbfTransactions: () => ({}) } },
      './rbf-cache': defaultMock(rbf), './rbf-snapshot': { rbfRestoreState: state }, './services/acceleration': defaultMock({ getAccelerations: () => ({}), getAccelerationDelta: () => [] }) }).default;
    const messages: any[] = [];
    websocket.addWebsocketServer({ clients: new Set([{ readyState: 1, 'want-stats': true, send: (value: string) => messages.push(JSON.parse(value)) }]) });
    mempool.setObservedPollCallback((_added: unknown, _removed: unknown, complete: boolean, poll: any) => websocket.handleMempoolObservation(complete, poll));
    mempool.setAsyncMempoolChangedCallback(websocket.$handleMempoolChange.bind(websocket));
    const routes = isolatedBackend('api/bitcoin/bitcoin.routes.ts', { '../../config': defaultMock(config), '../mempool': defaultMock(mempool), '../fee-api': defaultMock(fees), '../rbf-snapshot': { rbfRestoreState: state },
      './block-hash-reads': { BlockHashReads }, '../fee-histogram': { FeeHistogramCache } }).default;
    /** The fee state as each way out of this process tells it. */
    const seen = () => {
      const res: any = { statusCode: 200, setHeader: jest.fn(), send: jest.fn(), json: jest.fn() }; res.status = (code: number) => { res.statusCode = code; return res; };
      routes.getRecommendedFees({}, res);
      websocket.publishFeeState(true); // the one-second check
      const init = JSON.parse(websocket.getSerializedInitData());
      return { rest: res.statusCode, init: init.fees ? 'current' : init.feeEstimate.status, socket: messages.at(-1).fees ? 'current' : messages.at(-1).feeEstimate.status, dated: init.feeEstimate.observedAt };
    };
    const poll = (txids: number[]): Promise<void> => mempool.$updateMempool(txids.map(id), null, [], -1, 2000, now);
    return { poll, seen, fees };
  }
  const current = (at: number) => ({ rest: 200, init: 'current', socket: 'current', dated: iso(at) });
  const closed = (at: number) => ({ rest: 503, init: 'stale', socket: 'stale', dated: iso(at) });

  it('observes every poll at once while a write hangs for as long as on 2026-12-24, and loses no body', async () => {
    const { poll, seen } = backend();
    await poll([1, 2]); expect(seen()).toEqual(current(NOW));
    hold(); rbf.add([tx(10)], tx(11)); rbf.mined(id(11));
    let observed = 0;
    for (; now + 2_000 <= NOW + STALL_MS; observed++) {
      now += 2_000; rbf.add([tx(20 + 2 * observed)], tx(21 + 2 * observed)); rbf.mined(id(21 + 2 * observed));
      let done = false; const polling = poll([1, 2, 100 + observed]).then(() => { done = true; });
      await turns(); expect(done).toBe(true); await polling;
      expect(seen()).toEqual(current(now));
    }
    expect(observed).toBe(36); expect(rbf.savingBodies).toBe(true);
    now = NOW + STALL_MS; release(); await saved();
    await poll([1, 2]); await saved();
    expect(rbf.bodies.retainedEncodedBytes).toBe(0);
    await rbf.saveHistory(directory, 'signet');
    const second = new RbfCache();
    try {
      expect(await second.loadManifest(directory, readRbfHistoryManifest(directory, 'signet')!, {}, new Map())).toBe(true);
      for (const n of [10, 11, 20, 21, 90, 91]) { expect(second.has(id(n))).toBe(true); }
    } finally { await second.closeBodies(); second.destroy(); }
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
  });

  it('closes REST, bootstrap and socket together when polls stop as well, and never by the end of the write', async () => {
    const { poll, seen, fees } = backend();
    hold(); rbf.add([tx(10)], tx(11)); await poll([1]);
    now = NOW + 119_999; expect(seen()).toEqual(current(NOW));
    now = NOW + 120_000; expect(seen()).toEqual(closed(NOW));
    expect(fees.getFeeEstimate()).toMatchObject({ values: null, lastKnown: { observedAt: iso(NOW) } });
    release(); await turns(); expect(seen()).toEqual(closed(NOW));
    await poll([1]); expect(seen()).toEqual(current(now));
  });

  it('keeps the previous estimate through templates that take as long, then dates the new one by its snapshot', async () => {
    let finish: () => void = () => undefined, slow = false;
    const { poll, seen } = backend(() => slow ? new Promise<void>(resolve => { finish = resolve; }) : Promise.resolve());
    await poll([1]); now = NOW + 2_000; slow = true;
    const polling = poll([1, 2]); await turns();
    now += STALL_MS; expect(seen()).toEqual(current(NOW));
    finish(); await polling; expect(seen()).toEqual(current(NOW + 2_000));
    now = NOW + 122_000; expect(seen()).toEqual(closed(NOW + 2_000));
  });
});
