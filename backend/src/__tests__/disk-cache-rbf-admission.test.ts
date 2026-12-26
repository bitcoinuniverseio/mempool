import fs = require('fs');
import { join } from 'path';
import { tmpdir } from 'os';
jest.mock('../api/mempool', () => ({ __esModule: true, default: {
  getMempool: jest.fn(() => ({})), getSpendMap: jest.fn(() => new Map()), $setMempool: jest.fn(),
} }));
jest.mock('../api/blocks', () => ({ __esModule: true, default: {
  setBlocks: jest.fn(), setBlockSummaries: jest.fn(), getBlocks: jest.fn(() => []), getBlockSummaries: jest.fn(() => []),
} }));
jest.mock('../api/common', () => ({ Common: { shuffleArray: jest.fn() } }));
jest.mock('../api/rbf-cache', () => ({ __esModule: true, default: { load: jest.fn(async () => true), loadManifest: jest.fn(async () => true), configureBodyPersistence: jest.fn(async () => undefined), saveHistory: jest.fn(async () => undefined), dump: jest.fn(), holdChanges: jest.fn(), applyHeldChanges: jest.fn() } }));

describe('nonfatal RBF snapshot rejection preserves existing historical bytes', () => {
  let directory: string;
  let oldSignals: Function[];
  beforeEach(async () => { directory = fs.mkdtempSync(join(await fs.promises.realpath(tmpdir()), 'rbf-loader-')); oldSignals = process.listeners('SIGINT'); });
  afterEach(() => {
    for (const listener of process.listeners('SIGINT')) { if (!oldSignals.includes(listener)) { process.removeListener('SIGINT', listener); } }
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const rbf = { network: 'signet', rbfCacheSchemaVersion: 1, rbf: { txs: [], trees: [], expiring: [] } };
  function modules(): any {
    let result: any;
    jest.isolateModules(() => {
      const config = require('../config').default; config.MEMPOOL.CACHE_ENABLED = true;
      config.MEMPOOL.CACHE_DIR = directory; config.MEMPOOL.NETWORK = 'signet';
      result = { disk: jest.requireActual('../api/disk-cache').default,
        rbf: require('../api/rbf-cache').default, state: require('../api/rbf-snapshot').rbfRestoreState,
        mempool: require('../api/mempool').default };
    });
    return result;
  }
  function main(): void { fs.writeFileSync(join(directory, 'cache.json'), JSON.stringify({ network: 'signet', cacheSchemaVersion: 3, mempool: {}, blocks: [], blockSummaries: [] })); }
  it.each(['malformed', 'oversize', 'foreign-network', 'partial-import'])('keeps %s history unchanged across cache save and marks it explicitly unavailable', async kind => {
    main(); const file = join(directory, 'rbfcache.json');
    if (kind === 'oversize') { const fd = fs.openSync(file, 'w'); fs.ftruncateSync(fd, 512 * 1024 * 1024 + 1); fs.closeSync(fd); }
    else { fs.writeFileSync(file, kind === 'malformed' ? '{' : JSON.stringify(kind === 'foreign-network' ? { ...rbf, network: 'mainnet' } : rbf)); }
    const before = fs.statSync(file); const text = kind === 'oversize' ? null : fs.readFileSync(file, 'utf8');
    const loaded = modules(); if (kind === 'partial-import') { loaded.rbf.load.mockResolvedValueOnce(false); }
    await loaded.disk.$loadMempoolCache(); expect(loaded.state.unavailable).toBe(true);
    expect(loaded.state.diagnostic().reason).toBe(kind === 'partial-import' ? 'snapshot-restore-failed' : kind === 'oversize' ? 'snapshot-oversize' : 'snapshot-invalid');
    // Ordinary mempool cache I/O is outside this retained-RBF boundary test.
    const write = jest.spyOn(fs.promises, 'writeFile').mockResolvedValue(undefined);
    const rename = jest.spyOn(fs.promises, 'rename').mockResolvedValue(undefined);
    try { await loaded.disk.$saveCacheToDisk(); } finally { write.mockRestore(); rename.mockRestore(); }
    expect(loaded.rbf.dump).not.toHaveBeenCalled();
    expect(fs.statSync(file).size).toBe(before.size); expect(fs.statSync(file).mtimeMs).toBe(before.mtimeMs);
    if (text !== null) { expect(fs.readFileSync(file, 'utf8')).toBe(text); }
  });
  it('checks retained RBF independently when the ordinary mempool snapshot is absent', async () => {
    fs.writeFileSync(join(directory, 'rbfcache.json'), '{'); const loaded = modules();
    await loaded.disk.$loadMempoolCache(); expect(loaded.state.unavailable).toBe(true);
    expect(loaded.rbf.load).not.toHaveBeenCalled();
  });
  it.each(['outdated-schema', 'foreign-network'])('still qualifies retained RBF when ordinary cache is %s', async kind => {
    fs.writeFileSync(join(directory, 'cache.json'), JSON.stringify({ network: kind === 'foreign-network' ? 'mainnet' : 'signet', cacheSchemaVersion: kind === 'outdated-schema' ? 2 : 3 }));
    const file = join(directory, 'rbfcache.json'); fs.writeFileSync(file, '{'); const loaded = modules();
    await loaded.disk.$loadMempoolCache(); expect(loaded.state.unavailable).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe('{'); expect(loaded.rbf.load).not.toHaveBeenCalled();
  });
  it('restores a valid snapshot and never calls a provider from the file reader', async () => {
    main(); fs.writeFileSync(join(directory, 'rbfcache.json'), JSON.stringify(rbf)); const loaded = modules();
    await loaded.disk.$loadMempoolCache(); expect(loaded.state.unavailable).toBe(false);
    expect(loaded.rbf.load).toHaveBeenCalledWith(expect.objectContaining({ txs: [], trees: [], expiring: [], mempool: {}, spendMap: new Map() }));
    expect(loaded.rbf.load.mock.calls[0][0].backing).toBeDefined(); expect(loaded.rbf.saveHistory).toHaveBeenCalled();
  });
  it('keeps partially imported maps quarantined until the actual load settles', async () => {
    main(); fs.writeFileSync(join(directory, 'rbfcache.json'), JSON.stringify(rbf)); const loaded = modules();
    let release!: (success: boolean) => void, entered!: () => void;
    const admission = new Promise<void>(resolve => { entered = resolve; });
    loaded.rbf.load.mockImplementationOnce(() => new Promise(resolve => { release = resolve; entered(); }));
    const restoring = loaded.disk.$loadMempoolCache();
    await Promise.race([admission, restoring.then(() => { throw new Error('Load completed without controlled admission'); })]);
    expect(loaded.state.diagnostic()).toEqual({schemaVersion:'universe-rbf-history-availability-v1',status:'unavailable',reason:'rbf_restore_pending'});
    await loaded.disk.$loadMempoolCache(); expect(loaded.rbf.load).toHaveBeenCalledTimes(1);
    release(true); await restoring; expect(loaded.state.unavailable).toBe(false);
  });
  it.each([[true, false], [false, true]])('lets the server start before the history is read, and says pending until it is known (restored: %s)', async (success, unavailable) => {
    main(); const file = join(directory, 'rbfcache.json'); fs.writeFileSync(file, JSON.stringify(rbf)); const loaded = modules(), current = { a: { txid: 'a' } } as any, spent = new Map([['a:0', current.a]]);
    loaded.mempool.getMempool.mockReturnValue(current); loaded.mempool.getSpendMap.mockReturnValue(spent);
    let release!: (success: boolean) => void, entered!: () => void; const reading = new Promise<void>(resolve => { entered = resolve; });
    loaded.rbf.load.mockImplementationOnce(() => new Promise(resolve => { release = resolve; entered(); }));
    await loaded.disk.$loadMempoolCache(true);
    // Changes are held from the moment the server goes on, before anything was read.
    expect(loaded.rbf.holdChanges).toHaveBeenCalledTimes(1); expect(loaded.rbf.load).not.toHaveBeenCalled();
    current.b = { txid: 'b' }; spent.clear(); await reading;
    expect(loaded.rbf.load.mock.calls[0][0]).toMatchObject({ mempool: { a: { txid: 'a' } }, spendMap: new Map([['a:0', { txid: 'a' }]]) }); expect(loaded.rbf.load.mock.calls[0][0].mempool.b).toBeUndefined();
    expect(loaded.state.diagnostic()).toMatchObject({ status: 'unavailable', reason: 'rbf_restore_pending' }); expect(loaded.state.pending).toBe(true);
    const write = jest.spyOn(fs.promises, 'writeFile').mockResolvedValue(undefined), rename = jest.spyOn(fs.promises, 'rename').mockResolvedValue(undefined);
    try { await loaded.disk.$saveCacheToDisk(); } finally { write.mockRestore(); rename.mockRestore(); }
    expect(loaded.rbf.saveHistory).not.toHaveBeenCalled(); expect(loaded.rbf.applyHeldChanges).not.toHaveBeenCalled();
    let known: boolean | undefined; loaded.rbf.applyHeldChanges.mockImplementationOnce(() => { known = !loaded.state.pending; });
    release(success); await loaded.disk.drain();
    // The held changes come after the verdict, whichever it is.
    expect(known).toBe(true); expect(loaded.state.unavailable).toBe(unavailable); expect(loaded.state.pending).toBe(false);
    if (!success) { expect(loaded.state.diagnostic().reason).toBe('snapshot-restore-failed'); expect(loaded.rbf.saveHistory).not.toHaveBeenCalled(); }
    expect(fs.readFileSync(file, 'utf8')).toBe(JSON.stringify(rbf));
  });
  it('cannot clear failure through a late successful completion', async () => {
    main(); fs.writeFileSync(join(directory, 'rbfcache.json'), JSON.stringify(rbf)); const loaded = modules();
    let release!: (success: boolean) => void, entered!: () => void;
    const admission = new Promise<void>(resolve => { entered = resolve; });
    loaded.rbf.load.mockImplementationOnce(() => new Promise(resolve => { release = resolve; entered(); }));
    const restoring = loaded.disk.$loadMempoolCache();
    await Promise.race([admission, restoring.then(() => { throw new Error('Load completed without controlled admission'); })]);
    loaded.state.fail('snapshot-read-failed'); release(true); await restoring;
    expect(loaded.state.unavailable).toBe(true); expect(loaded.state.diagnostic().reason).toBe('snapshot-read-failed');
  });
  it.each([['EIO', false], [undefined, true]])('restores history whose new index was refused with code %s only when the disk may recover', async (code, unavailable) => {
    main(); fs.writeFileSync(join(directory, 'rbfcache.json'), JSON.stringify(rbf)); const loaded = modules();
    loaded.rbf.saveHistory.mockRejectedValueOnce(Object.assign(new Error('controlled refusal'), { code }));
    await loaded.disk.$loadMempoolCache(); expect(loaded.state.unavailable).toBe(unavailable);
  });
  it('completes an actual absent optional file explicitly instead of publishing pending forever', async () => {
    main(); const loaded = modules(); await loaded.disk.$loadMempoolCache();
    expect(loaded.rbf.load).not.toHaveBeenCalled(); expect(loaded.state.unavailable).toBe(false);
  });

  it.each([1, 24, 26, 51])('persists every transaction across the 25 cache files for %i entries', async count => {
    const loaded = modules();
    const transactions = Object.fromEntries(Array.from({ length: count }, (_, i) => ['tx' + i, { txid: 'tx' + i }]));
    loaded.mempool.getMempool.mockReturnValueOnce(transactions);
    await loaded.disk.$saveCacheToDisk(true);
    const restored = Array.from({ length: 25 }, (_, i) => JSON.parse(fs.readFileSync(join(directory, i ? `cache${i}.json` : 'cache.json'), 'utf8')).mempoolArray).flat();
    expect(restored.map(tx => tx.txid).sort()).toEqual(Object.keys(transactions).sort());
  });

  it('rejects failed persistence so shutdown cannot release resources on a logged error', async () => {
    const loaded = modules();
    const write = jest.spyOn(fs.promises, 'writeFile').mockRejectedValueOnce(new Error('controlled disk failure'));
    try { await expect(loaded.disk.$saveCacheToDisk()).rejects.toThrow('controlled disk failure'); }
    finally { write.mockRestore(); }
  });
});
