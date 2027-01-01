import * as fs from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { readRbfHistoryManifest } from '../api/rbf-history-manifest';
jest.mock('../api/bitcoin/bitcoin-api-factory', () => ({ __esModule: true, default: {
  $getRawTransaction: jest.fn(async (txid: string) => ({ txid, status: { confirmed: false } })),
} }));
jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setImmediate', 'nextTick', 'queueMicrotask', 'Date'] });
const id = (n: number): string => n.toString(16).padStart(64, '0');
const tx = (n: number, size = 2_000): any => ({ txid: id(n), weight: 400, fee: n, effectiveFeePerVsize: 1, firstSeen: 1,
  vin: [{ sequence: 1, txid: id(100_000), vout: n }], vout: [{ value: n }], status: { confirmed: false }, witness: 'é'.repeat(size / 2) });
const refusal = (code: string): Error => Object.assign(new Error(code + ': fixture disk refusal'), { code });
async function read(cache: any, key: string): Promise<any> {
  const bytes: Buffer[] = []; for await (const chunk of cache.body(key)) { bytes.push(chunk); } return JSON.parse(Buffer.concat(bytes).toString());
}

// Real files and real syncs, up to 36 MB a test. A busy disk took 32 seconds for one.
jest.setTimeout(120_000);

describe('replacement history while the disk refuses for now', () => {
  let directory: string, state: any, RbfCache: any, now: number;
  let refuse: { on: 'write' | 'sync'; name: string; code: string; once?: Set<string> } | null;
  const owned: any[] = [];
  const cache = (): any => { const result = new RbfCache(); owned.push(result); return result; };
  const files = (prefix: string): string[] => fs.readdirSync(directory).filter(file => file.startsWith(prefix));
  // Bounded by real time: on a loaded disk a number of turns says nothing.
  const settle = async (first: any): Promise<void> => { const end = performance.now() + 60_000; while ((first.savingBodies || first.savingHistory) && performance.now() < end) { await new Promise(resolve => setTimeout(resolve, 2)); } expect(first.savingBodies || first.savingHistory).toBeFalsy(); };
  const restored = async (): Promise<any> => {
    const second = cache(); expect(await second.loadManifest(directory, readRbfHistoryManifest(directory, 'signet')!, {}, new Map())).toBe(true); return second;
  };
  const load = (limit?: number): void => {
    jest.isolateModules(() => {
      if (limit) { jest.doMock('../api/rbf-snapshot', () => ({ ...jest.requireActual('../api/rbf-snapshot'), RBF_SNAPSHOT_MAX_BYTES: limit })); }
      state = require('../api/rbf-snapshot').rbfRestoreState; RbfCache = jest.requireActual('../api/rbf-cache').RbfCache;
    });
    jest.dontMock('../api/rbf-snapshot'); state.beginRestore(); state.completeRestore('no-file');
  };
  beforeEach(async () => {
    directory = fs.mkdtempSync(join(await fs.promises.realpath(tmpdir()), 'rbf-refusal-')); refuse = null; now = Date.now();
    load();
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    const open = fs.promises.open.bind(fs.promises);
    jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await open(...args), native = { write: handle.write.bind(handle), sync: handle.sync.bind(handle) } as any;
      for (const on of ['write', 'sync'] as const) {
        jest.spyOn(handle, on).mockImplementation(async (...given: any[]) => {
          if (refuse?.on === on && String(args[0]).includes(refuse.name) && !refuse.once?.has(String(args[0]))) {
            refuse.once?.add(String(args[0])); throw refusal(refuse.code);
          }
          return native[on](...given);
        });
      }
      return handle;
    });
  });
  afterEach(async () => {
    refuse = null;
    for (const one of owned.splice(0)) { await one.closeBodies().catch(() => undefined); one.destroy(); }
    jest.restoreAllMocks(); fs.rmSync(directory, { recursive: true, force: true });
  });
  afterAll(() => { jest.clearAllTimers(); jest.useRealTimers(); });

  it.each(['ENOSPC', 'EIO'])('writes everything after %s ends, without losing a body or leaving a partial file', async code => {
    const first = cache(); await first.configureBodyPersistence(directory);
    first.add([tx(0)], tx(1)); refuse = { on: 'write', name: 'rbf-body-', code };
    first.saveInBackground(); await settle(first);
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    expect(files('rbf-body-')).toEqual([]);
    first.add([tx(2)], tx(3));
    for (const n of [0, 1, 2, 3]) { expect((await read(first, id(n))).witness).toBe(tx(n).witness); }
    refuse = null; now += 5_000;
    first.saveInBackground(); await settle(first);
    expect(files('rbf-body-')).toHaveLength(4); expect(first.bodies.retainedEncodedBytes).toBe(0);
    await first.saveHistory(directory, 'signet');
    const second = await restored();
    for (const n of [0, 1, 2, 3]) { expect((await read(second, id(n))).witness).toBe(tx(n).witness); }
  });

  it('waits longer after each refusal, up to a minute, and at once again after a success', async () => {
    const first = cache(); await first.configureBodyPersistence(directory);
    first.add([tx(0)], tx(1)); refuse = { on: 'write', name: 'rbf-body-', code: 'EIO' };
    const update = jest.spyOn(first, 'updateCache'), waits: number[] = [];
    for (let n = 0; n < 6; n++) {
      first.saveInBackground(); await settle(first);
      const calls = update.mock.calls.length; let waited = 0;
      while (update.mock.calls.length === calls) { waited += 1_000; now += 1_000; first.saveInBackground(); await settle(first); }
      waits.push(waited / 1_000);
      // That call was refused as well, so the next round starts from it.
    }
    expect(waits).toEqual([5, 10, 20, 40, 60, 60]);
    refuse = null; now += 60_000; first.saveInBackground(); await settle(first);
    const calls = update.mock.calls.length; first.saveInBackground(); await settle(first);
    expect(update).toHaveBeenCalledTimes(calls + 1);
  });

  it('never names a segment whose sync failed, and writes its body again under a new name', async () => {
    const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1));
    refuse = { on: 'sync', name: 'rbf-body-', code: 'EIO' };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EIO' });
    expect(readRbfHistoryManifest(directory, 'signet')).toBeNull();
    expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
    const [failed] = [...first.bodies.suspect.keys()]; expect(files('rbf-body-')).toContain(failed);
    refuse = null; await first.saveHistory(directory, 'signet');
    const named = readRbfHistoryManifest(directory, 'signet')!.bodies.map(body => body.file);
    expect(named).toHaveLength(2); expect(named).not.toContain(failed);
    expect(files('rbf-body-').sort()).toEqual([...named].sort()); // the failed one was reclaimed
    expect(first.bodies.retainedEncodedBytes).toBe(0);
    const second = await restored(); for (const n of [0, 1]) { expect((await read(second, id(n))).witness).toBe(tx(n).witness); }
  });

  it.each([['write', 'rbf-history-'], ['sync', 'rbf-history-'], ['sync', 'rbf-pointer-'], ['sync', 'rbf-rollback-']] as const)(
    'keeps the previous index when the %s of %s is refused, and publishes on the next save', async (on, name) => {
      const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1)); await first.saveHistory(directory, 'signet');
      const pointer = fs.readFileSync(join(directory, 'rbf-history-current.json'), 'utf8');
      first.add([tx(2)], tx(3)); first.mined(id(3)); refuse = { on, name, code: 'ENOSPC' };
      for (let n = 0; n < 3; n++) { await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'ENOSPC' }); }
      expect(fs.readFileSync(join(directory, 'rbf-history-current.json'), 'utf8')).toBe(pointer);
      expect(files('rbf-history-').filter(file => /-[0-9a-f]{64}-/.test(file))).toHaveLength(1);
      expect([...files('rbf-pointer-'), ...files('rbf-rollback-')]).toEqual([]);
      expect(state.diagnostic()).toMatchObject({ status: 'available', reason: null });
      refuse = null; await first.saveHistory(directory, 'signet');
      const second = await restored(); expect((await read(second, id(3))).witness).toBe(tx(3).witness);
    });

  it('finds every segment whose sync failed in one save, and publishes with the next background save', async () => {
    const first = cache(); for (let n = 0; n < 12; n += 2) { first.add([tx(n)], tx(n + 1)); first.mined(id(n + 1)); }
    await first.configureBodyPersistence(directory); await first.updateCache();
    const early = new Set(files('rbf-body-')), once = new Set<string>(); refuse = { on: 'sync', name: 'rbf-body-', code: 'EIO', once };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EIO' });
    expect(first.bodies.suspect.size).toBe(12); refuse = null;
    now += 5_000; first.saveInBackground(); await settle(first);
    const named = readRbfHistoryManifest(directory, 'signet')!.bodies.map(body => body.file!);
    expect(named).toHaveLength(12); expect(named.filter(file => early.has(file))).toEqual([]);
  });

  it('says that history is unavailable once a segment stays unreadable, instead of trying forever', async () => {
    const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1));
    refuse = { on: 'sync', name: 'rbf-body-', code: 'EIO', once: new Set() };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EIO' }); refuse = null;
    let code = 'EMFILE', reads = 0;
    first.bodies.readSegment = async function* () { reads++; throw refusal(code); };
    const look = async (minutes: number): Promise<void> => { for (let n = 0; !state.unavailable && n < minutes; n++) { now += 60_000; first.saveInBackground(); await settle(first); } };
    await look(20); expect(state.unavailable).toBe(false); // too many open files say nothing about the segment
    code = 'EIO'; reads = 0; await look(20);
    expect(reads).toBe(19); // two segments, and the tenth try of the first one decides
    expect(state.diagnostic()).toMatchObject({ status: 'unavailable', reason: 'snapshot-read-failed' });
  });

  it('publishes what was there when a save began, however much the cache changes meanwhile, and writes nothing twice', async () => {
    const first = cache(), live = Array.from({ length: 20 }, (_, n) => tx(2 * n + 1));
    live.forEach((replacement, n) => first.add([tx(2 * n)], replacement));
    await first.saveHistory(directory, 'signet');
    for (let round = 0; round < 10; round++) {
      const before = files('rbf-body-').length, extra = 1_000 + 2 * round;
      live.forEach(replacement => { replacement.note = round; });
      const saving = first.saveHistory(directory, 'signet');
      while (!first.bodies.busy) { await new Promise(resolve => setImmediate(resolve)); }
      // One arrives, one that is being written leaves, and every live one changes again.
      first.add([tx(extra)], tx(extra + 1)); if (round === 5) { first.mined(id(1)); first.remove(id(1)); }
      live.forEach(replacement => { replacement.note = -1; });
      await saving;
      const manifest = readRbfHistoryManifest(directory, 'signet')!, named = manifest.bodies.map(body => body.txid);
      expect(named).not.toContain(id(extra)); expect(named.includes(id(1))).toBe(round <= 5);
      expect(files('rbf-body-').length - before).toBeLessThanOrEqual(22);
      const second = await restored(); expect((await read(second, id(39))).note).toBe(round);
    }
    for (let minute = 0; minute < 60; minute++) { now += 60_000; first.saveInBackground(); await settle(first); }
    const calm = files('rbf-body-').sort(); now += 60_000; first.saveInBackground(); await settle(first);
    expect(files('rbf-body-').sort()).toEqual(calm);
  });

  it('does not write live bodies again for every retry of a refused index, and goes on writing new ones', async () => {
    const first = cache(), live = tx(1); first.add([tx(0)], live); await first.configureBodyPersistence(directory);
    refuse = { on: 'sync', name: 'rbf-history-', code: 'ENOSPC' };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'ENOSPC' });
    for (let n = 0; n < 30; n++) { live.note = n; now += 60_000; first.saveInBackground(); await settle(first); }
    expect(files('rbf-body-')).toHaveLength(2);
    first.add([tx(2)], tx(3)); first.saveInBackground(); await settle(first);
    expect(files('rbf-body-')).toHaveLength(4); expect(readRbfHistoryManifest(directory, 'signet')).toBeNull();
    refuse = null; now += 60_000; first.saveInBackground(); await settle(first);
    expect(readRbfHistoryManifest(directory, 'signet')!.bodies).toHaveLength(4);
  });

  it('gives a shutdown save what arrived after the background retry it has to wait for', async () => {
    const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1));
    refuse = { on: 'sync', name: 'rbf-pointer-', code: 'EIO' };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EIO' }); refuse = null;
    now += 5_000; first.saveInBackground(); while (!first.savingHistory) { await new Promise(resolve => setImmediate(resolve)); }
    first.add([tx(2)], tx(3)); first.mined(id(3)); first.add([tx(4)], tx(5)); first.mined(id(5));
    await Promise.all([first.saveHistory(directory, 'signet'), first.saveHistory(directory, 'signet')]);
    expect(readRbfHistoryManifest(directory, 'signet')!.bodies).toHaveLength(6);
  });

  it('never names a failed segment whose body left while its replacement was read back', async () => {
    const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1));
    refuse = { on: 'sync', name: 'rbf-body-', code: 'EIO', once: new Set() };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EIO' }); refuse = null;
    const failed = [...first.bodies.suspect.keys()], segment = first.bodies.readSegment.bind(first.bodies);
    first.bodies.readSegment = async function* (record: any, signal: any) { yield* segment(record, signal); if (failed.includes(record.file)) { first.remove(id(1)); } };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EAGAIN' });
    expect(readRbfHistoryManifest(directory, 'signet')).toBeNull();
    now += 10_000; first.saveInBackground(); await settle(first); // the second refusal in a row
    expect(readRbfHistoryManifest(directory, 'signet')!.bodies).toEqual([]);
    expect(files('rbf-body-').filter(file => failed.includes(file))).toEqual([]);
  });

  it('never publishes new bodies with old metadata after the memory limit ended a save halfway', async () => {
    // A quarter of the real limit and of the bodies that pass it. Reading 36 MB back twice, character by character, took a busy machine two minutes.
    load(8 * 1024 * 1024);
    const first = cache(), live = Array.from({ length: 24 }, (_, n) => tx(2 * n + 1, 375_000)); await first.configureBodyPersistence(directory);
    for (const [n, replacement] of live.entries()) { first.add([tx(2 * n)], replacement); if (n % 8 === 7) { first.saveInBackground(); await settle(first); } }
    refuse = { on: 'sync', name: 'rbf-history-', code: 'ENOSPC' };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'ENOSPC' }); refuse = null;
    live.forEach(replacement => { replacement.fee += 1_000; });
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'snapshot-oversize' });
    now += 60_000; first.saveInBackground(); await settle(first);
    const second = await restored(), fees: number[] = []; for (const replacement of live) { fees.push((await read(second, replacement.txid)).fee); }
    expect(fees.filter(fee => fee >= 1_000).length).toBeGreaterThan(0); expect(fees.filter(fee => fee < 1_000).length).toBeGreaterThan(0);
    await first.saveHistory(directory, 'signet').catch(() => undefined); await first.updateCache(); await first.saveHistory(directory, 'signet');
    const third = await restored(); for (const replacement of live) { expect((await read(third, replacement.txid)).fee).toBe(replacement.fee); }
  });

  it('reclaims old segments although a background write is running at the end of every save', async () => {
    const first = cache(), write = first.bodies.writeSegment.bind(first.bodies), sync = first.bodies.syncSegments.bind(first.bodies);
    let gate: Promise<void> | null = null, open = (): void => undefined, round = 0;
    // The pointer may be replaced during this read. The reader refuses it then, and the next look finds the new one.
    const named = (n: number): boolean => {
      try { return !!readRbfHistoryManifest(directory, 'signet')?.bodies.some(body => body.txid === id(n)); }
      catch (e: any) { if (e.code === 'snapshot-changed') { return false; } throw e; }
    };
    first.bodies.writeSegment = async (record: any) => { await gate; return write(record); };
    first.bodies.syncSegments = async (references: any) => {
      await sync(references); gate = new Promise(resolve => { open = resolve; });
      first.add([tx(1_000 + 2 * round)], tx(1_001 + 2 * round)); void first.updateCache();
    };
    for (; round < 6; round++) {
      first.add([tx(2 * round)], tx(2 * round + 1));
      const saving = first.saveHistory(directory, 'signet'), end = performance.now() + 60_000;
      // The gate opens whatever happens here. Left closed, it would hold the clean-up and break the tests after this one.
      try { while (!named(2 * round + 1) && performance.now() < end) { await new Promise(resolve => setTimeout(resolve, 20)); } } finally { open(); }
      await saving; gate = null; await first.updateCache();
      for (const n of [2 * round + 1, 1_001 + 2 * round]) { first.mined(id(n)); first.remove(id(n)); }
    }
    // The last round, and at most what the current and the previous index name.
    expect(files('rbf-body-').length).toBeLessThanOrEqual(8); await restored();
  });

  it('tries again when a pointer cannot be read for now, and never calls it invalid', async () => {
    const first = cache(); first.add([tx(0)], tx(1)); first.mined(id(1)); await first.saveHistory(directory, 'signet');
    first.add([tx(2)], tx(3)); first.mined(id(3));
    const native = jest.requireActual('fs'), open = native.openSync, spy = jest.spyOn(native, 'openSync').mockImplementation((...args: any[]) => {
      if (String(args[0]).endsWith('rbf-history-current.json')) { throw refusal('EMFILE'); } return open(...args);
    });
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EMFILE' }); spy.mockRestore();
    expect(state.diagnostic()).toMatchObject({ status: 'available' });
    now += 5_000; first.saveInBackground(); await settle(first);
    expect(readRbfHistoryManifest(directory, 'signet')!.bodies).toHaveLength(4);
  });

  it('still releases the oldest history at the metadata bound while the disk refuses', async () => {
    const first = cache(); await first.configureBodyPersistence(directory);
    first.add([tx(0)], tx(1)); first.mined(id(1)); refuse = { on: 'write', name: 'rbf-body-', code: 'ENOSPC' };
    first.saveInBackground(); await settle(first);
    const wide = (n: number): any => ({ ...tx(n), vin: Array.from({ length: 40_000 }, (_, vout) => ({ sequence: 1, txid: id(100_000), vout })) });
    first.add([tx(2)], wide(3)); first.mined(id(3)); first.add([tx(4)], wide(5));
    expect(first.has(id(5))).toBe(true); expect(first.has(id(1))).toBe(false);
  });

  it('skips new replacements instead of releasing saved history when a refusing disk fills memory', async () => {
    const first = cache(); await first.configureBodyPersistence(directory);
    first.add([tx(0)], tx(1)); first.mined(id(1)); first.saveInBackground(); await settle(first);
    refuse = { on: 'write', name: 'rbf-body-', code: 'ENOSPC' };
    first.add([tx(2)], tx(3)); first.mined(id(3)); first.saveInBackground(); await settle(first);
    const large = 1_500_000;
    for (let n = 10; n < 50; n += 2) { first.add([tx(n, large)], tx(n + 1, large)); first.mined(id(n + 1)); }
    expect(first.bodies.retainedEncodedBytes).toBeLessThanOrEqual(32 * 1024 * 1024);
    for (const n of [0, 1, 2, 3]) { expect(first.has(id(n))).toBe(true); }
    expect(first.has(id(49))).toBe(false); expect(state.diagnostic()).toMatchObject({ status: 'available' });
    refuse = null; now += 60_000; first.saveInBackground(); await settle(first);
    first.add([tx(60)], tx(61)); expect(first.has(id(61))).toBe(true);
  });

  it('lets a final failure decide when others beside it only ask for another try', async () => {
    const first = cache(); await first.configureBodyPersistence(directory); first.add([tx(0)], tx(1));
    const write = first.bodies.writeSegment.bind(first.bodies), final = new Error('fixture final failure');
    let calls = 0; first.bodies.writeSegment = async (record: any) => { if (calls++ === 0) { throw refusal('EIO'); } if (calls === 2) { throw final; } return write(record); };
    await expect(first.updateCache()).rejects.toBe(final);
    expect(state.diagnostic()).toMatchObject({ status: 'unavailable' });
  });

  it('still ends in an explicit unavailable state when saved data turns out damaged', async () => {
    const first = cache(); await first.configureBodyPersistence(directory);
    first.add([tx(0)], tx(1)); first.mined(id(1));
    refuse = { on: 'sync', name: 'rbf-body-', code: 'EIO' };
    await expect(first.saveHistory(directory, 'signet')).rejects.toMatchObject({ code: 'EIO' });
    const [failed] = [...first.bodies.suspect.keys()], path = join(directory, failed);
    fs.chmodSync(path, 0o600); fs.writeFileSync(path, 'damaged'); refuse = null;
    await expect(first.saveHistory(directory, 'signet')).rejects.toThrow('snapshot-changed');
    expect(state.diagnostic()).toMatchObject({ status: 'unavailable', reason: 'snapshot-changed' });
    expect(fs.existsSync(join(directory, 'rbf-history-current.json'))).toBe(false);
  });
});
