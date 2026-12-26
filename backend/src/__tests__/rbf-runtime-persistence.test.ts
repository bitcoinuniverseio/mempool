import * as fs from 'fs';
import { join, relative } from 'path';
import { tmpdir } from 'os';
import { readRbfHistoryManifest } from '../api/rbf-history-manifest';
import { RbfRawBackingCandidate } from '../api/rbf-raw-backing';
import { RbfGenerationPublisher } from '../api/rbf-generation';
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: {
  $getRawTransaction: jest.fn(async (txid: string) => ({ txid, status: { confirmed: false } })),
} }));
jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'nextTick', 'queueMicrotask', 'Date'] });
const { RbfCache, RBF_NODE_WAITS_MS, RBF_HELD_CHANGES_MAX } = jest.requireActual('../api/rbf-cache');
const logged = require('../logger');
const id = (n: number): string => n.toString(16).padStart(64, '0');
const tx = (n: number): any => ({ txid: id(n), weight: 400, fee: n, effectiveFeePerVsize: 1, firstSeen: 1,
  vin: [{ sequence: 1, txid: id(100), vout: n }], vout: [{ value: n }], status: { confirmed: false },
  witness: 'x'.repeat(200_000), unknownOriginal: { retained: true } });
const fixture = (): any => ({ network: 'signet', rbfCacheSchemaVersion: 1, rbf: { txs: [0, 1].map(n => [id(n), tx(n)]),
  trees: [{ root: id(1), [id(1)]: { tx: id(1), time: 10, fullRbf: false, replaces: [id(0)] },
    [id(0)]: { tx: id(0), time: 1, fullRbf: false, replaces: [] } }], expiring: [0, 1].map(n => [id(n), Date.now() + 86400000]) } });
async function read(cache: any, key: string): Promise<any> { const bytes: Buffer[] = []; for await (const chunk of cache.body(key)) { bytes.push(chunk); } return JSON.parse(Buffer.concat(bytes).toString()); }
describe('real compact cache and complete body persistence', () => {
  let directory: string; const owned: any[] = [];
  beforeEach(async () => { directory = fs.mkdtempSync(join(await fs.promises.realpath(tmpdir()), 'rbf-runtime-')); });
  afterEach(async () => { for (const cache of owned.splice(0)) { await cache.closeBodies(); cache.destroy(); } fs.rmSync(directory, { recursive: true, force: true }); });
  afterAll(() => { jest.clearAllTimers(); jest.useRealTimers(); });
  function cache(): any { const result = new RbfCache(); owned.push(result); return result; }
  it('loads whole immutable legacy bytes, persists a small reference manifest and restores identical body/tree/expiry data', async () => {
    const original = fixture(), path = join(directory, 'rbfcache.json'); fs.writeFileSync(path, JSON.stringify(original));
    const input = await RbfRawBackingCandidate.open(path, 'signet', 1_000_000);
    const output = await new RbfGenerationPublisher().publish(directory, input); await input.close();
    const backing = await RbfRawBackingCandidate.open(join(output.path, 'snapshot.json'), 'signet', 1_000_000);
    const closure = backing.takeClosure(), first = cache(); await first.configureBodyPersistence(directory);
    expect(await first.load({ txs: closure.internalProjection.txs.map(([, value]) => ({ value })), trees: closure.internalProjection.trees,
      expiring: closure.internalProjection.expiring.map(([key, value]) => ({ key, value })), mempool: {}, spendMap: new Map(),
      backing, backingFile: relative(directory, join(output.path, 'snapshot.json')).replace(/\\/g, '/') })).toBe(true);
    expect(first.txs.get(id(0)).witness).toBeUndefined(); expect(() => backing.closure).toThrow();
    await first.saveHistory(directory, 'signet'); const manifest = readRbfHistoryManifest(directory, 'signet')!;
    expect(JSON.stringify(manifest).length).toBeLessThan(10_000); expect(fs.readFileSync(path).toString()).toBe(JSON.stringify(original));
    const second = cache(); expect(await second.loadManifest(directory, manifest, {}, new Map())).toBe(true);
    expect(await read(second, id(0))).toEqual(tx(0)); expect(second.getRbfTree(id(1))).toEqual(first.getRbfTree(id(1)));
    expect([...second.expiring]).toEqual([...first.expiring]);
  });
  it('persists changed live DTO annotations in segments and restores them without writing compact metadata as a body', async () => {
    const first = cache(), old = tx(0), replacement = tx(1); first.add([old], replacement);
    replacement.acceleration = true; replacement.status = { confirmed: true, block_height: 123, block_hash: id(9), block_time: 100 }; replacement.newAnnotation = { dynamic: true };
    first.mined(id(1)); await first.saveHistory(directory, 'signet');
    const manifest = readRbfHistoryManifest(directory, 'signet')!; expect(manifest.bodies.every(ref => ref.file)).toBe(true);
    const second = cache(); expect(await second.loadManifest(directory, manifest, {}, new Map())).toBe(true);
    expect(await read(second, id(1))).toEqual(replacement); expect((await read(second, id(1))).vin[0].sequence).toBe(1);
  });
  describe('while the saved history is read in the background', () => {
    const node = require('../api/bitcoin/bitcoin-api-factory').default.$getRawTransaction as jest.Mock;
    const files = (): Record<string, string> => Object.fromEntries(fs.readdirSync(directory).sort().map(name => [name, fs.readFileSync(join(directory, name), 'utf8')]));
    /** Saved: 1 replaced 0, and 5 replaced 4. */
    const saved = async (): Promise<any> => {
      const first = cache(); first.add([tx(0)], tx(1)); first.add([tx(4)], tx(5)); await first.saveHistory(directory, 'signet'); return readRbfHistoryManifest(directory, 'signet')!;
    };
    const happen = (target: any): void => { target.add([tx(1)], tx(2)); target.evict(id(1)); target.add([tx(2)], tx(3)); target.mined(id(3)); target.evict(id(5)); };
    const facts = (target: any): unknown => ({ trees: [1, 3, 5].map(n => target.getRbfTree(id(n))), replacedBy: [0, 1, 2, 3, 4, 5].map(n => target.getReplacedBy(id(n))), expiring: [...target.expiring.keys()].sort(), known: [...target.txs.keys()].sort() });

    it('ends with the same history as a server that waited, whatever happened meanwhile', async () => {
      const manifest = await saved(), waited = cache(); expect(await waited.loadManifest(directory, manifest, {}, new Map())).toBe(true); happen(waited);
      let answer!: () => void; const slow = new Promise<void>(resolve => { answer = resolve; });
      node.mockImplementation(async (txid: string) => { await slow; return { txid, status: { confirmed: false } }; });
      try {
        const second = cache(); second.holdChanges(); const loading = second.loadManifest(directory, manifest, {}, new Map());
        happen(second); expect(second.has(id(2))).toBe(false);
        while (!node.mock.calls.length) { await new Promise(resolve => setTimeout(resolve, 5)); }
        expect(second.getReplacedBy(id(1))).toBeUndefined();
        answer(); expect(await loading).toBe(true); second.applyHeldChanges();
        expect(facts(second)).toEqual(facts(waited)); expect(second.getReplacedBy(id(1))).toBe(id(2)); expect(await read(second, id(3))).toMatchObject({ txid: id(3), fee: 3 });
        // Afterwards changes apply at once again, and the next save holds all of it.
        second.add([tx(7)], tx(8)); expect(second.getReplacedBy(id(7))).toBe(id(8)); await second.saveHistory(directory, 'signet');
        const third = cache(); expect(await third.loadManifest(directory, readRbfHistoryManifest(directory, 'signet')!, {}, new Map())).toBe(true); expect(third.getReplacedBy(id(1))).toBe(id(2)); expect(third.has(id(8))).toBe(true);
      } finally { node.mockImplementation(async (txid: string) => ({ txid, status: { confirmed: false } })); node.mockClear(); }
    });
    it('tells listeners of a replacement when it happens, and only once', async () => {
      const manifest = await saved(), second = cache(), told: string[] = []; second.onReplacement((from: string, to: string) => { told.push(from + to); });
      second.holdChanges(); const loading = second.loadManifest(directory, manifest, {}, new Map());
      second.add([tx(1)], tx(2)); expect(told).toEqual([id(1) + id(2)]);
      expect(await loading).toBe(true); second.applyHeldChanges(); expect(second.getReplacedBy(id(1))).toBe(id(2)); expect(told).toEqual([id(1) + id(2)]);
      second.add([tx(2)], tx(3)); expect(told).toEqual([id(1) + id(2), id(2) + id(3)]);
    });
    it('a damaged file refuses the history, and changes no file, whatever happened meanwhile', async () => {
      const manifest = await saved(), file = join(directory, manifest.bodies.find(ref => ref.txid === id(4))!.file!);
      fs.chmodSync(file, 0o600); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"fee":4', '"fee":9')); const before = files(); expect(JSON.stringify(before)).toContain('fee\\":9');
      const second = cache(); second.holdChanges(); const loading = second.loadManifest(directory, manifest, {}, new Map()); happen(second);
      expect(await loading).toBe(false); expect(files()).toEqual(before);
    });
    describe('and the node does not answer', () => {
      const waits = [...RBF_NODE_WAITS_MS], answer = async (txid: string): Promise<any> => ({ txid, status: { confirmed: false } });
      const away = (): never => { throw Object.assign(new Error('unavailable'), { code: 'ERPC_HTTP' }); };
      afterEach(() => { RBF_NODE_WAITS_MS.splice(0, RBF_NODE_WAITS_MS.length, ...waits); node.mockImplementation(answer); node.mockClear(); });
      it('waits for it, and asks again only for what has no answer yet', async () => {
        RBF_NODE_WAITS_MS.splice(0, waits.length, 20, 20); const manifest = await saved(), before = files(); node.mockClear();
        node.mockImplementation(async txid => txid === id(1) && node.mock.calls.filter(([one]) => one === id(1)).length <= 3 ? away() : answer(txid));
        const second = cache(); second.holdChanges(); expect(await second.loadManifest(directory, manifest, {}, new Map())).toBe(true); expect(files()).toEqual(before);
        expect([0, 1, 4, 5].map(n => node.mock.calls.filter(([one]) => one === id(n)).length)).toEqual([1, 4, 1, 1]); expect(second.expiring.has(id(1))).toBe(false);
      });
      it('gives up in the end, and never treats silence as an answer', async () => {
        RBF_NODE_WAITS_MS.splice(0, waits.length, 20); const manifest = await saved(), before = files(); node.mockImplementation(async () => away());
        const second = cache(); second.holdChanges(); expect(await second.loadManifest(directory, manifest, {}, new Map())).toBe(false);
        expect([...second.expiring]).toEqual([]); expect(files()).toEqual(before);
      }, 15_000);
      it('stops a wait at once', async () => {
        const manifest = await saved(); node.mockImplementation(async () => away());
        const second = cache(), warned = jest.spyOn(logged, 'warn'); second.holdChanges(); const loading = second.loadManifest(directory, manifest, {}, new Map());
        try { while (!warned.mock.calls.some(([line]) => String(line).includes('asking again in 60000 ms'))) { await new Promise(resolve => setTimeout(resolve, 10)); } } finally { warned.mockRestore(); }
        const asked = Date.now(); second.stopRestore(); expect(await loading).toBe(false); expect(Date.now() - asked).toBeLessThan(5_000);
      }, 15_000);
      it('gives up when too many changes wait in memory', async () => {
        const manifest = await saved(); node.mockImplementation(async () => away());
        const second = cache(); second.holdChanges(); const loading = second.loadManifest(directory, manifest, {}, new Map());
        for (let n = 0; n < RBF_HELD_CHANGES_MAX; n++) { second.evict(id(1)); }
        expect(await loading).toBe(false); second.applyHeldChanges(); expect(second.held).toBeNull();
        second.evict(id(1)); expect(second.held).toBeNull();
      }, 15_000);
    });
    it('names the number of damaged files in the log', async () => {
      const manifest = await saved(); for (const n of [0, 4]) { const file = join(directory, manifest.bodies.find(ref => ref.txid === id(n))!.file!); fs.chmodSync(file, 0o600); fs.writeFileSync(file, '{}'); }
      const failed = jest.spyOn(logged, 'err');
      try { expect(await cache().loadManifest(directory, manifest, {}, new Map())).toBe(false); expect(failed.mock.calls.map(([line]) => line)).toContainEqual(expect.stringContaining('2 of 4 saved replaced transactions are damaged or unreadable')); } finally { failed.mockRestore(); }
    });
    it.each(['reading files', 'asking the node'])('a stop while %s gives up at once, changes no file, and the next start has everything', async stage => {
      const manifest = await saved(), before = files(), second = cache(); second.holdChanges();
      if (stage === 'reading files') { second.stopRestore(); } else { node.mockImplementation(async (txid: string) => { second.stopRestore(); throw Object.assign(new Error('unreachable'), { code: 'ECONNREFUSED' }); }); }
      try { expect(await second.loadManifest(directory, manifest, {}, new Map())).toBe(false); expect(node.mock.calls.length).toBeLessThanOrEqual(24); }
      finally { node.mockImplementation(async (txid: string) => ({ txid, status: { confirmed: false } })); node.mockClear(); }
      expect(files()).toEqual(before);
      const third = cache(); expect(await third.loadManifest(directory, manifest, {}, new Map())).toBe(true); expect(third.getReplacedBy(id(0))).toBe(id(1)); expect(third.getReplacedBy(id(4))).toBe(id(5));
    });
  });
  it('does not grow storage for unchanged saves and retains exactly one previous complete manifest', async () => {
    const first = cache(), replacement = tx(1); first.add([tx(0)], replacement); first.mined(id(1));
    await first.saveHistory(directory, 'signet');
    const initial = fs.readdirSync(directory).sort(), pointer = fs.readFileSync(join(directory, 'rbf-history-current.json'), 'utf8');
    for (let n = 0; n < 5; n++) { await first.saveHistory(directory, 'signet'); }
    expect(fs.readdirSync(directory).sort()).toEqual(initial);
    expect(fs.readFileSync(join(directory, 'rbf-history-current.json'), 'utf8')).toBe(pointer);
    replacement.newAnnotation = 1; await first.saveHistory(directory, 'signet');
    expect(fs.readFileSync(join(directory, 'rbf-history-rollback.json'), 'utf8')).toBe(pointer);
    replacement.newAnnotation = 2; await first.saveHistory(directory, 'signet');
    const files = fs.readdirSync(directory);
    expect(files.filter(file => /^rbf-history-[0-9a-f]{64}-/.test(file))).toHaveLength(2);
    expect(files.filter(file => file.startsWith('rbf-body-'))).toHaveLength(3); // old body + current/rollback replacement
  });
  it('publishes an index only after every segment it names is on the disk', async () => {
    const first = cache(); await first.configureBodyPersistence(directory); first.add([tx(0)], tx(1)); first.mined(id(1));
    const index = join(directory, 'rbf-history-current.json'), indexThere: boolean[] = [];
    const originalOpen = fs.promises.open.bind(fs.promises);
    const spy = jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await originalOpen(...args), sync = handle.sync.bind(handle);
      if (String(args[0]).includes('rbf-body-')) {
        jest.spyOn(handle, 'sync').mockImplementation(async () => { await sync(); indexThere.push(fs.existsSync(index)); });
      }
      return handle;
    });
    try {
      await first.updateCache(); expect(indexThere).toEqual([]);
      await first.saveHistory(directory, 'signet');
      expect(indexThere).toEqual([false, false]); expect(fs.existsSync(index)).toBe(true);
    } finally { spy.mockRestore(); }
  });
  it('keeps saving while a disk sync hangs, and the next index has everything that arrived meanwhile', async () => {
    const first = cache(); await first.configureBodyPersistence(directory); first.add([tx(0)], tx(1)); first.mined(id(1));
    const originalOpen = fs.promises.open.bind(fs.promises);
    let release: () => void = () => undefined;
    const held = new Promise<void>(resolve => { release = resolve; });
    const spy = jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await originalOpen(...args), sync = handle.sync.bind(handle);
      jest.spyOn(handle, 'sync').mockImplementation(async () => { await held; await sync(); });
      return handle;
    });
    try {
      const saving = first.saveHistory(directory, 'signet');
      for (let n = 2; n < 40; n += 2) {
        first.add([tx(n)], tx(n + 1)); first.mined(id(n + 1));
        await first.updateCache();
      }
      expect(fs.existsSync(join(directory, 'rbf-history-current.json'))).toBe(false);
      release(); await saving; await first.saveHistory(directory, 'signet');
    } finally { release(); spy.mockRestore(); }
    const second = cache();
    expect(await second.loadManifest(directory, readRbfHistoryManifest(directory, 'signet'), {}, new Map())).toBe(true);
    for (const n of [0, 1, 2, 39]) { expect((await read(second, id(n))).witness).toBe(tx(n).witness); }
  });
  it('restores a complete history from what was really on the disk, whenever the power fails', async () => {
    const first = cache(); await first.configureBodyPersistence(directory);
    // What a power failure leaves: synced files whole, every other file empty.
    const durable = new Set<string>(), states: Map<string, Buffer | string>[] = [];
    const lose = (): void => {
      states.push(new Map(fs.readdirSync(directory).map(name => [name, durable.has(name) ? fs.readFileSync(join(directory, name)) : ''])));
    };
    const originalOpen = fs.promises.open.bind(fs.promises), originalRename = fs.promises.rename.bind(fs.promises);
    const name = (path: unknown): string => relative(directory, String(path));
    const open = jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await originalOpen(...args);
      // What counts as synced is recorded here. A real sync adds nothing but waiting for a busy disk.
      jest.spyOn(handle, 'sync').mockImplementation(async () => { durable.add(name(args[0])); lose(); });
      return handle;
    });
    const rename = jest.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => {
      await originalRename(from, to); if (durable.has(name(from))) { durable.add(name(to)); } lose();
    });
    try {
      for (let n = 0; n < 8; n += 2) {
        first.add([tx(n)], tx(n + 1)); first.mined(id(n + 1));
        await first.updateCache(); lose(); await first.saveHistory(directory, 'signet'); lose();
      }
    } finally { open.mockRestore(); rename.mockRestore(); }
    let restored = 0;
    for (const state of states) {
      const left = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'rbf-power-'));
      try {
        for (const [name, bytes] of state) { fs.writeFileSync(join(left, name), bytes); }
        const manifest = readRbfHistoryManifest(left, 'signet'); if (!manifest) { continue; }
        expect(await cache().loadManifest(left, manifest, {}, new Map())).toBe(true); restored++;
      } finally { fs.rmSync(left, { recursive: true, force: true }); }
    }
    expect(restored).toBeGreaterThan(20); expect(states.length).toBeGreaterThan(restored);
  }, 120_000);
  it('flushes full segments on ordinary updates even with Redis disabled', async () => {
    const config = require('../config').default; expect(config.REDIS.ENABLED).toBe(false);
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const first = cache(), replacement = tx(1); await first.configureBodyPersistence(directory); first.add([tx(0)], replacement);
    expect(fs.readdirSync(directory)).toHaveLength(0); await first.updateCache();
    expect(fs.readdirSync(directory).filter(file => file.startsWith('rbf-body-'))).toHaveLength(2);
    expect(await read(first, id(1))).toEqual(replacement);
  });
  it('runs one background save at a time and writes what arrived meanwhile on the next', async () => {
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const first = cache(); await first.configureBodyPersistence(directory); first.add([tx(0)], tx(1));
    const update = jest.spyOn(first, 'updateCache');
    first.saveInBackground(); first.add([tx(2)], tx(3)); first.saveInBackground();
    expect(update).toHaveBeenCalledTimes(1);
    await update.mock.results[0].value; await new Promise(resolve => setImmediate(resolve));
    first.saveInBackground(); await update.mock.results[1].value;
    expect(fs.readdirSync(directory).filter(file => file.startsWith('rbf-body-'))).toHaveLength(4);
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
  });
  it('saves history while an ordinary update is still writing segments and stays available', async () => {
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const first = cache(), replacement = tx(1); await first.configureBodyPersistence(directory); first.add([tx(0)], replacement);
    const update = first.updateCache(); await Promise.resolve();
    replacement.newAnnotation = { dynamic: true };
    await first.saveHistory(directory, 'signet'); await update;
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    expect(readRbfHistoryManifest(directory, 'signet')!.bodies.every(ref => ref.file)).toBe(true);
    expect(await read(first, id(1))).toEqual(replacement);
  });
  it('reclaims superseded segments when the cache changes during a save and stays available', async () => {
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const first = cache(), replacement = tx(1); await first.configureBodyPersistence(directory); first.add([tx(0)], replacement);
    await first.updateCache(); const superseded = first.bodies.references([id(1)])[0].file;
    replacement.newAnnotation = { dynamic: true }; first.freezeLiveBody(replacement);
    const save = first.saveHistory(directory, 'signet'); first.add([tx(2)], tx(3)); await save;
    expect(fs.existsSync(join(directory, superseded))).toBe(false);
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    expect(await read(first, id(1))).toEqual(replacement); expect(await read(first, id(3))).toEqual({ ...tx(3), replacement: true });
  });
  it('releases the oldest departed history at the memory-only retention bound and stays available', async () => {
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const first = cache(), pairs = 120; // 240 retained 200KB bodies exceed the 32MiB encoded bound
    let old: any, replacement: any;
    for (let n = 0; n < pairs; n++) {
      old = tx(1000 + 2 * n); replacement = tx(1001 + 2 * n);
      first.add([old], replacement); first.mined(replacement.txid);
    }
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    expect(first.bodies.retainedEncodedBytes).toBeLessThanOrEqual(32 * 1024 * 1024);
    expect(first.has(id(1001))).toBe(false); expect(first.has(id(1000))).toBe(false);
    expect(first.getRbfTree(replacement.txid).replaces[0].tx.txid).toBe(old.txid);
    expect(await read(first, replacement.txid)).toEqual(replacement); expect(await read(first, old.txid)).toEqual(old);
  });
  it('releases the oldest departed history when a save reaches the metadata bound and stays available', async () => {
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const vins = (count: number): any[] => Array.from({ length: count }, (_, vout) => ({ sequence: 1, txid: id(100), vout }));
    const first = cache(), departed = tx(1), live = tx(3);
    departed.vin = vins(40000); first.add([tx(0)], departed); first.mined(id(1));
    first.add([tx(2)], live); live.vin = vins(30000);
    await first.saveHistory(directory, 'signet');
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    expect(first.has(id(1))).toBe(false); expect(first.has(id(0))).toBe(false);
    expect(await read(first, id(3))).toEqual(live);
  });
  it('skips a replacement that cannot fit when nothing departed is left to release and stays available', async () => {
    const state = require('../api/rbf-snapshot').rbfRestoreState;
    state.beginRestore(); state.completeRestore('no-file');
    const vins = (count: number): any[] => Array.from({ length: count }, (_, vout) => ({ sequence: 1, txid: id(100), vout }));
    const first = cache(), live = tx(1), large = tx(3);
    first.add([tx(0)], live); large.vin = vins(100000); first.add([tx(2)], large);
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    expect(first.has(id(3))).toBe(false); expect(first.getRbfTrees(false).map(tree => tree.tx.txid)).toEqual([id(1)]);
    expect(await read(first, id(1))).toEqual(live);
  });
  it('rejects oversized dynamic metadata before installing or detaching a changed body', async () => {
    const first = cache(), replacement = tx(1); first.add([tx(0)], replacement);
    const old = first.txs.get(id(1)), before = first.bodies.references([id(1)])[0];
    replacement.vin = Array.from({ length: 100000 }, () => ({ sequence: 1, txid: id(10), vout: 0 }));
    first.freezeLiveBody(replacement);
    expect(first.txs.get(id(1))).toBe(old);
    expect(first.bodies.references([id(1)])[0]).toEqual(before);
    await expect(first.saveHistory(directory, 'signet')).rejects.toThrow('snapshot-oversize');
    expect(require('../api/rbf-snapshot').rbfRestoreState.unavailable).toBe(false);
    expect(first.txs.get(id(1))).toBe(old);
    expect(first.bodies.references([id(1)])[0]).toEqual(before);
  });
  it('rejects mismatched index hashes/network, missing body files and forged compact values', async () => {
    const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1)); await first.saveHistory(directory, 'signet');
    expect(() => readRbfHistoryManifest(directory, 'mainnet')).toThrow();
    const manifest = readRbfHistoryManifest(directory, 'signet')!;
    const forged = JSON.parse(JSON.stringify(manifest)); forged.metadata[0][1].stripped.fee += 1;
    expect(await cache().loadManifest(directory, forged, {}, new Map())).toBe(false);
    fs.unlinkSync(join(directory, manifest.bodies[0].file!));
    expect(await cache().loadManifest(directory, manifest, {}, new Map())).toBe(false);
    const pointer = JSON.parse(fs.readFileSync(join(directory, 'rbf-history-current.json'), 'utf8')); pointer.sha256 = 'f'.repeat(64);
    fs.writeFileSync(join(directory, 'rbf-history-current.json'), JSON.stringify(pointer));
    expect(() => readRbfHistoryManifest(directory, 'signet')).toThrow('snapshot-changed');
  });
});
