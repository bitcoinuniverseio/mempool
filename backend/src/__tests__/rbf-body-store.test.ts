import * as fs from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { RBF_SEGMENT_READERS, RbfBodyStore } from '../api/rbf-body-store';
const id = (n: number): string => n.toString(16).padStart(64, '0');
const body = (n: number): any => ({ txid: id(n), weight: 400, vin: [{ sequence: 1 }], vout: [{ value: 3 }],
  witness: 'x'.repeat(200_000), extra: { preserve: true } });
async function read(store: RbfBodyStore, txid: string): Promise<string> { const bytes: Buffer[] = []; for await (const chunk of store.body(txid)) { bytes.push(chunk); } return Buffer.concat(bytes).toString(); }
// Hundreds of durable segment writes and their cleanup outlast the suite limit on a loaded runner disk.
jest.setTimeout(120_000);
describe('complete body store with bounded immutable segment ownership', () => {
  let directory: string, store: RbfBodyStore;
  beforeEach(async () => { directory = fs.mkdtempSync(join(await fs.promises.realpath(tmpdir()), 'rbf-body-store-')); store = new RbfBodyStore(); });
  afterEach(async () => { await store.close().catch(() => undefined); jest.restoreAllMocks(); fs.rmSync(directory, { recursive: true, force: true }); });
  it('keeps every fullbody field before and after immutable segment persistence', async () => {
    store.captureBatch([body(0), body(1)], false); const bytes = store.retainedEncodedBytes;
    expect(bytes).toBeGreaterThan(400_000); expect(await read(store, id(0))).toBe(JSON.stringify(body(0)));
    await store.configure(directory); await store.flush(); expect(store.retainedEncodedBytes).toBe(0);
    expect(store.references([id(0), id(1)]).every(ref => ref.file?.startsWith('rbf-body-'))).toBe(true);
    expect(await read(store, id(0))).toBe(JSON.stringify(body(0))); expect(await store.json(id(1))).toBe(JSON.stringify(body(1)));
    store.remove(id(0)); expect(store.has(id(0))).toBe(false); expect(fs.readdirSync(directory)).toHaveLength(2);
  });
  it('persists bodies captured while an earlier flush is still writing before a later flush resolves', async () => {
    store.captureBatch(Array.from({ length: 20 }, (_, n) => body(n)), false); await store.configure(directory);
    const first = store.flush();
    store.captureBatch([body(40), body(41)], false);
    await store.flush(); await first;
    const refs = store.references([...Array.from({ length: 20 }, (_, n) => id(n)), id(40), id(41)]);
    expect(refs.every(ref => ref.file?.startsWith('rbf-body-'))).toBe(true);
    expect(new Set(refs.map(ref => ref.file)).size).toBe(22); expect(store.retainedEncodedBytes).toBe(0);
    expect(await read(store, id(41))).toBe(JSON.stringify(body(41)));
  });
  it('reclaims only owner-created obsolete segments after readers exit and rollback references release', async () => {
    store.captureBatch([body(0)], false); await store.configure(directory); await store.flush();
    const file = store.references([id(0)])[0].file!, path = join(directory, file);
    const unrelated = join(directory, 'rbf-body-' + 'f'.repeat(64) + '-00000000-0000-0000-0000-000000000000.json');
    fs.writeFileSync(unrelated, 'unowned'); fs.writeFileSync(join(directory, 'rbfcache.json'), 'legacy');
    const iterator = store.body(id(0))[Symbol.asyncIterator](); await iterator.next(); store.remove(id(0));
    store.maintainSegments(new Set()); expect(fs.existsSync(path)).toBe(true);
    await iterator.return?.(); store.maintainSegments(new Set([file])); expect(fs.existsSync(path)).toBe(true);
    store.maintainSegments(new Set()); expect(fs.existsSync(path)).toBe(false);
    expect(fs.readFileSync(unrelated, 'utf8')).toBe('unowned');
    expect(fs.readFileSync(join(directory, 'rbfcache.json'), 'utf8')).toBe('legacy');
  });
  it('reclaims every obsolete segment in one pass so retained history cannot starve reclamation', async () => {
    const small = (n: number): any => ({ txid: id(n), weight: 400, vin: [{ sequence: 1 }], vout: [{ value: 3 }] });
    store.captureBatch(Array.from({ length: 400 }, (_, n) => small(n)), false); await store.configure(directory); await store.flush();
    for (let n = 200; n < 400; n++) { store.remove(id(n)); }
    store.maintainSegments(new Set());
    expect(fs.readdirSync(directory)).toHaveLength(200);
    expect(await read(store, id(0))).toBe(JSON.stringify(small(0)));
  });
  it('requalifies manifest segment ownership after restart before reclaiming expired membership', async () => {
    const full = { ...body(0), fee: 1, time: 1, vin: [{ sequence: 1, txid: id(99), vout: 0 }] };
    store.captureBatch([full], false); await store.configure(directory); await store.flush();
    const refs = store.references([id(0)]), file = refs[0].file!;
    await store.close(); store = new RbfBodyStore(); await store.configure(directory);
    await store.loadReferences(refs, 'signet'); store.remove(id(0));
    store.maintainSegments(new Set([file])); expect(fs.existsSync(join(directory, file))).toBe(true);
    store.maintainSegments(new Set()); expect(fs.existsSync(join(directory, file))).toBe(false);
  });
  describe('reading the saved history before the server listens', () => {
    const full = (n: number, witness = ''): any => ({ txid: id(n), fee: n, time: 1, weight: 400, vin: [{ sequence: 1, txid: id(9999), vout: n }], vout: [{ value: 3 }], witness });
    let open = 0, most = 0, mostLarge = 0, closed = 0;
    /** A disk that needs 10 ms for each file, and a count of the files open at once. */
    const slowDisk = (): void => {
      open = most = mostLarge = closed = 0; const real = fs.promises.open;
      jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: any[]) => {
        await new Promise(resolve => setTimeout(resolve, 10));
        const handle = await (real as any)(...args); const large = (await handle.stat()).size > 256 * 1024;
        most = Math.max(most, ++open); if (large) { mostLarge = Math.max(mostLarge, open); }
        const close = handle.close.bind(handle); handle.close = async (): Promise<void> => { open--; closed++; await close(); };
        return handle;
      });
    };
    const saved = async (bodies: any[]): Promise<ReturnType<RbfBodyStore['references']>> => {
      store.captureBatch(bodies, false); await store.configure(directory); await store.flush();
      const refs = store.references(bodies.map(({ txid }) => txid)); await store.close(); store = new RbfBodyStore(); await store.configure(directory); return refs;
    };
    it('reads a few files at a time and keeps the order of the index', async () => {
      const refs = await saved(Array.from({ length: 200 }, (_, n) => full(199 - n))); slowDisk(); const asked = Date.now();
      const inputs = await store.loadReferences(refs, 'signet');
      // One after another, 200 files at 10 ms each take at least 2 seconds.
      expect(Date.now() - asked).toBeLessThan(1_500); expect(most).toBe(RBF_SEGMENT_READERS);
      expect(inputs.map(({ txid }) => txid)).toEqual(refs.map(({ txid }) => txid));
      expect(store.references(refs.map(({ txid }) => txid))).toEqual(refs);
    });
    it('reads large bodies one at a time', async () => {
      const refs = await saved([full(0), full(1, 'x'.repeat(300_000)), full(2), full(3, 'x'.repeat(300_000))]); slowDisk();
      expect((await store.loadReferences(refs, 'signet')).map(({ txid }) => txid)).toEqual([0, 1, 2, 3].map(id)); expect(mostLarge).toBe(1);
    });
    it('refuses the whole history for one changed file, takes nothing over and leaves no file open', async () => {
      const refs = await saved(Array.from({ length: 40 }, (_, n) => full(n))), path = join(directory, refs[20].file!);
      const text = fs.readFileSync(path, 'utf8'); fs.chmodSync(path, 0o600); fs.writeFileSync(path, text.replace('"value":3', '"value":4')); slowDisk();
      await expect(store.loadReferences(refs, 'signet')).rejects.toThrow('snapshot-'); expect(open).toBe(0); expect(store.count).toBe(0);
      expect(closed).toBeLessThan(40);
    });
  });
  it('refuses deletion when an owner-created obsolete pathname has been replaced', async () => {
    store.captureBatch([body(0)], false); await store.configure(directory); await store.flush();
    const file = store.references([id(0)])[0].file!, path = join(directory, file); store.remove(id(0));
    fs.chmodSync(path, 0o600); fs.unlinkSync(path); fs.writeFileSync(path, 'foreign replacement');
    expect(() => store.maintainSegments(new Set())).toThrow('snapshot-changed');
    expect(fs.readFileSync(path, 'utf8')).toBe('foreign replacement');
  });
  it('captures atomically and does not install a prefix when one body is invalid', () => {
    const cyclic: any = body(1); cyclic.loop = cyclic;
    expect(() => store.captureBatch([body(0), cyclic])).toThrow('snapshot-invalid');
    expect(store.count).toBe(0); expect(store.retainedEncodedBytes).toBe(0);
  });
  it('retains encoded memory ownership for a removed body until its paused reader settles', async () => {
    store.captureBatch([body(0)], false); const bytes = store.retainedEncodedBytes;
    const iterator = store.body(id(0))[Symbol.asyncIterator](); await iterator.next();
    store.remove(id(0)); expect(store.retainedEncodedBytes).toBe(bytes); expect(store.activeReads).toBe(1);
    await iterator.return?.(); expect(store.retainedEncodedBytes).toBe(0); expect(store.activeReads).toBe(0);
  });
  it('a paused memory reader remains accounted through publication until its actual exit', async () => {
    store.captureBatch([body(0)], false); const bytes = store.retainedEncodedBytes;
    const iterator = store.body(id(0))[Symbol.asyncIterator](); await iterator.next();
    await store.configure(directory); await store.flush(); expect(store.retainedEncodedBytes).toBe(bytes);
    expect(await read(store, id(0))).toBe(JSON.stringify(body(0)));
    await iterator.return?.(); expect(store.retainedEncodedBytes).toBe(0);
  });
  it('rejects corrupt persisted bytes and does not pretend a partial response completed', async () => {
    store.captureBatch([body(0)], false); await store.configure(directory); await store.flush();
    const ref = store.references([id(0)])[0], path = join(directory, ref.file!);
    fs.chmodSync(path, 0o600); const fd = fs.openSync(path, 'r+'); fs.writeSync(fd, Buffer.from('y'), 0, 1, 100_000); fs.closeSync(fd);
    await expect(read(store, id(0))).rejects.toThrow('snapshot-changed'); expect(store.activeReads).toBe(0);
  });
  it('fences close synchronously and waits for actual consumer exit without a forced close', async () => {
    store.captureBatch([body(0)], false); const iterator = store.body(id(0))[Symbol.asyncIterator](); await iterator.next();
    let closed = false; const closing = store.close().then(() => { closed = true; });
    await Promise.resolve(); expect(closed).toBe(false);
    expect(() => store.captureBatch([body(1)])).toThrow('snapshot-restore-failed');
    await iterator.return?.(); await closing; expect(closed).toBe(true);
  });
  it('preserves all live mutable DTO fields and freezes their final value before ownership release', async () => {
    const live = body(0); store.captureBatch([live]);
    live.status = { confirmed: true, block_height: 123 }; live.effectiveFeePerVsize = 12; live.acceleration = true;
    live.arbitraryNewAnnotation = { preserveExactly: true };
    expect(JSON.parse(await read(store, id(0)))).toEqual(live);
    const frozen = JSON.parse(JSON.stringify(live)); store.freezeLive(live);
    live.status = { confirmed: false }; live.arbitraryNewAnnotation.preserveExactly = false;
    expect(JSON.parse(await read(store, id(0)))).toEqual(frozen);
    await store.configure(directory); await store.flush(); expect(JSON.parse(await read(store, id(0)))).toEqual(frozen);
  });
  it('a live fullbody response captures one consistent DTO before any backpressure await', async () => {
    const live = body(0); live.extra = { version: 1 }; store.captureBatch([live]);
    const iterator = store.body(id(0))[Symbol.asyncIterator](); const bytes: Buffer[] = [];
    const first = await iterator.next(); if (!first.done) { bytes.push(first.value); }
    live.extra.version = 2; live.newField = 'after response capture';
    for (;;) { const next = await iterator.next(); if (next.done) { break; } bytes.push(next.value); }
    const captured = JSON.parse(Buffer.concat(bytes).toString()); expect(captured.extra.version).toBe(1); expect(captured.newField).toBeUndefined();
    expect(JSON.parse(await read(store, id(0))).extra.version).toBe(2);
  });
  it('retains actual write and descriptor cleanup failures without publishing or releasing failed ownership', async () => {
    const primary = new Error('fixture native segment write failure');
    const cleanup = new Error('fixture cleanup failure after actual descriptor close');
    const originalOpen = fs.promises.open.bind(fs.promises);
    const unrelated = join(directory, 'unowned'); fs.writeFileSync(unrelated, 'preserve');
    store.captureBatch([body(0)], false); await store.configure(directory);
    jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
      const handle = await originalOpen(...args);
      if (String(args[0]).includes('rbf-body-') && args[1] === 'wx') {
        jest.spyOn(handle, 'write').mockRejectedValue(primary);
        const close = handle.close.bind(handle);
        jest.spyOn(handle, 'close').mockImplementation(async () => { await close(); throw cleanup; });
      }
      return handle;
    });
    await expect(store.flush()).rejects.toMatchObject({ name: 'RbfBodyCleanupError', primary, cleanup });
    await expect(store.close()).rejects.toMatchObject({ name: 'RbfBodyCleanupError', primary, cleanup });
    await expect(store.flush()).rejects.toMatchObject({ primary, cleanup });
    expect(() => store.captureBatch([body(1)], false)).toThrow('snapshot-restore-failed');
    expect(store.references([id(0)])[0].file).toBeUndefined();
    expect(store.retainedEncodedBytes).toBeGreaterThan(200_000);
    expect(fs.readFileSync(unrelated, 'utf8')).toBe('preserve');
  });
  describe('puts segments on the disk only before an index names them', () => {
    let synced: string[], failure: Error | undefined;
    beforeEach(async () => {
      synced = []; failure = undefined;
      const originalOpen = fs.promises.open.bind(fs.promises);
      jest.spyOn(fs.promises, 'open').mockImplementation(async (...args: Parameters<typeof fs.promises.open>) => {
        const handle = await originalOpen(...args), sync = handle.sync.bind(handle);
        jest.spyOn(handle, 'sync').mockImplementation(async () => { if (failure) { throw failure; } await sync(); synced.push(String(args[0])); });
        return handle;
      });
      store.captureBatch(Array.from({ length: 30 }, (_, n) => body(n)), false);
      await store.configure(directory); await store.flush();
    });
    it('writes without a sync, then syncs each named segment once', async () => {
      expect(synced).toEqual([]); expect(store.retainedEncodedBytes).toBe(0);
      const refs = store.references([id(3), id(4)]);
      await store.syncSegments(refs); await store.syncSegments(refs);
      expect(synced).toEqual(refs.map(ref => join(directory, ref.file!)));
    });
    it('keeps a failed sync final, so no index can name the segment', async () => {
      failure = new Error('fixture native segment fsync failure');
      const refs = store.references([id(3)]);
      await expect(store.syncSegments(refs)).rejects.toBe(failure);
      failure = undefined;
      await expect(store.syncSegments(refs)).rejects.toThrow('fsync failure');
      expect(() => store.captureBatch([body(40)], false)).toThrow('snapshot-restore-failed');
      await expect(store.close()).rejects.toThrow('fsync failure');
    });
  });
});
