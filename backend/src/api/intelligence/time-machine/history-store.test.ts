import { spawn } from 'child_process';
import { once } from 'events';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname, basename } from 'path';
import { HistoryStore, historyPathForRole } from './history-store';
import { TimeMachineService, TIME_MACHINE_LIMITS } from './time-machine.service';
import { createHash } from 'crypto';
import { gunzipSync } from 'zlib';
const tx = (id: string) => ({ txid: id.repeat(64), vsize: 100, weight: 400, fee: 200 } as any);
const block = (height: number) => ({height, id: height.toString(16).padStart(64,'0'), weight: 4000, extras:{totalFees:100}} as any);
describe('durable observed history', () => {
  let directory: string;
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(),'history-test-')); });
  afterEach(() => { rmSync(directory,{recursive:true,force:true}); });
  const create = (store: HistoryStore, now=1000) => new TimeMachineService({store,network:'signet',now,feed:()=>({'a':tx('a')})});
  it('streams the compatible envelope and captures observation bytes before asynchronous writes', async () => {
    const path = join(directory, 'captured.gz'); const store = new HistoryStore(path, 'signet');
    const value = { transactions: [['a'.repeat(64), { fee: 1 }]], unicode: '🌍'.repeat(20000) };
    const expected = JSON.stringify(value);
    const writing = store.write(value); value.transactions.push(['b'.repeat(64), { fee: 2 }]);
    await writing;
    expect(gunzipSync(readFileSync(path)).toString()).toBe(JSON.stringify({ schema: 'mempool-history-v1',
      network: 'signet', sha256: createHash('sha256').update(expected).digest('hex'), body: expected }));
    expect(store.read()).toEqual(JSON.parse(expected)); store.close();
  });
  it('closes without a refusal when the history could not be opened, and leaves file and foreign lock as they were', async () => {
    const damaged = join(directory, 'damaged.gz'); writeFileSync(damaged, 'not a history');
    const service = create(new HistoryStore(damaged, 'signet'));
    expect(service.getCoverage().persistence.error).toContain('preserved');
    service.observeBlock(block(1), [tx('c')], 1000);
    await expect(service.flushHistory()).rejects.toThrow('preserved');
    await expect(service.closeHistory()).resolves.toBeUndefined();
    expect(readFileSync(damaged, 'utf8')).toBe('not a history');
    // The lock this process took is given back, so the next start can look at the file again.
    expect(existsSync(damaged + '.writer-lock')).toBe(false);

    const shared = join(directory, 'shared.gz'), owner = create(new HistoryStore(shared, 'signet')), second = create(new HistoryStore(shared, 'signet'));
    expect(second.getCoverage().persistence.error).toContain('locked by another writer');
    await expect(second.closeHistory()).resolves.toBeUndefined();
    expect(existsSync(shared + '.writer-lock')).toBe(true);
    await owner.closeHistory();
  });
  it('preserves the last durable history when capture rejects an invalid cyclic observation', async () => {
    const path = join(directory, 'preserved.gz'); const store = new HistoryStore(path, 'signet');
    await store.write({ valid: true }); const before = readFileSync(path);
    const bad: any = {}; bad.self = bad;
    await expect(store.write(bad)).rejects.toThrow(/cycle/);
    expect(readFileSync(path)).toEqual(before); expect(store.read()).toEqual({ valid: true }); store.close();
  });
  it('restores events, rejects restart gaps and reanchors after restart', async () => {
    const store = new HistoryStore(join(directory,'state.gz'),'signet'); const service=create(store);
    const checkpoint=service.observeBlock(block(1),[],1000);
    service.observeMempoolChange([tx('b')],[],1100); await service.flushHistory();
    const restarted=create(store,2000);
    expect(restarted.getCoverage().persistence.error).toBeNull();
    expect(restarted.exportState(checkpoint.state_hash)?.txids).toEqual(['a'.repeat(64)]);
    expect(restarted.replayToTimestampOrHeight(new Date(1100).toISOString()).total_transactions).toBe(2);
    expect(()=>restarted.replayToTimestampOrHeight(new Date(1500).toISOString())).toThrow(/not observing/);
    restarted.observeBlock(block(2),[],2100);
    expect(restarted.replayToTimestampOrHeight(undefined,2).coverage_status).toBe('complete');
    expect(restarted.replayToTimestampOrHeight(new Date(2200).toISOString()).coverage_status).toBe('partial');
    await restarted.flushHistory();
  });
  it.each(['corrupt','network','schema'])('preserves and reports %s storage', async kind => {
    const path=join(directory,'state.gz'); const store=new HistoryStore(path,'signet');
    if(kind==='corrupt') writeFileSync(path,'broken');
    else if(kind==='network') { const other=new HistoryStore(path,'mainnet'); await other.write({}); other.close(); }
    else await store.write({schema:'observed-history-v1'});
    const original=readFileSync(path); const service=create(store);
    expect(service.getCoverage().persistence.error).toMatch(/preserved/);
    service.observeBlock(block(1),[],1000);
    await expect(service.flushHistory()).rejects.toMatchObject({code:'history-storage-invalid'});
    expect(readFileSync(path)).toEqual(original);
  });
  it('serializes and drains writes while new observations arrive', async () => {
    const store=new HistoryStore(join(directory,'state.gz'),'signet'); let release!:()=>void;
    const barrier=new Promise<void>(resolve=>release=resolve); const actual=store.write.bind(store);
    const spy=jest.spyOn(store,'write').mockImplementationOnce(async value=>{await barrier;await actual(value);});
    const service=create(store); service.observeBlock(block(1),[],1000);
    const first=service.flushHistory(); service.observeMempoolChange([tx('b')],[],1100);
    expect(service.flushHistory()).toBe(first); release(); await first;
    expect(spy).toHaveBeenCalledTimes(2);
    expect(create(store,1200).getTransactionLifecycle('b'.repeat(64))).toHaveLength(1);
  });
  it('reports disk failure and recovers on retry', async () => {
    const store=new HistoryStore(join(directory,'state.gz'),'signet'); const service=create(store);
    jest.spyOn(store,'write').mockRejectedValueOnce(new Error('disk full'));
    service.observeBlock(block(1),[],1000);
    await expect(service.flushHistory()).rejects.toMatchObject({code:'history-storage-write-failed'});
    expect(service.getCoverage().persistence.error).toMatch(/not be persisted/);
    await service.flushHistory(); expect(service.getCoverage().persistence.error).toBeNull();
  });
  it('refuses timestamp replay when same-time events were pruned', () => {
    const service=new TimeMachineService({store:null,network:'signet',now:1000,feed:()=>({})}); service.observeBlock(block(1),[],1000);
    const original=TIME_MACHINE_LIMITS.events; (TIME_MACHINE_LIMITS as any).events=1;
    try { service.observeMempoolChange([tx('a'),tx('b')],[],1000);
      expect(()=>service.replayToTimestampOrHeight(new Date(1000).toISOString())).toThrow(/pruned/);
      expect(service.replayToTimestampOrHeight(undefined,1).total_transactions).toBe(0);
    } finally { (TIME_MACHINE_LIMITS as any).events=original; }
  });
  it.each([NaN,Infinity,-1,1.2,'1x',null])('rejects malformed height %s', height => {
    expect(()=>new TimeMachineService({store:null}).replayToTimestampOrHeight(undefined,height as any)).toThrow(/nonnegative integer/);
  });
  it('extends failed-poll gaps through recovery and advances empty complete polls', () => {
    const service=new TimeMachineService({store:null,network:'signet',now:1000,feed:()=>({})});
    service.observeBlock(block(1),[],1000);
    service.observePoll([],[],true,1100);
    expect(service.getCoverage().observed_through_utc).toBe(new Date(1100).toISOString());
    service.markObservationFailure(1200); service.observePoll([],[],true,1500);
    expect(()=>service.replayToTimestampOrHeight(new Date(1400).toISOString())).toThrow(/not observing/);
    service.observeBlock(block(2),[],1600);
    expect(service.replayToTimestampOrHeight(undefined,2).coverage_status).toBe('complete');
  });  it('isolates stable cluster workers and never opens a primary writer', () => {
    expect(historyPathForRole('/cache/history',true,true)).toBeNull();
    expect(historyPathForRole('/cache/history',true,false,'0')).toBe('/cache/history.worker-0');
    expect(historyPathForRole('/cache/history',true,false,'1')).not.toBe(historyPathForRole('/cache/history',true,false,'0'));
    expect(()=>historyPathForRole('/cache/history',true,false,'../bad')).toThrow(/workerId/);
  });
  it('refuses a second independent writer and permits an orderly restart', async () => {
    const path=join(directory,'state.gz'); const first=new HistoryStore(path,'signet');
    const service=create(first); service.observeBlock(block(1),[],1000); await service.flushHistory();
    const second=new HistoryStore(path,'signet'); expect(()=>second.read()).toThrow();
    await service.closeHistory();
    const restarted=create(second,2000); expect(restarted.getCoverage().total_checkpoints).toBe(1);
    await restarted.closeHistory();
  });  it('recovers the last atomic snapshot after a real writer process is killed', async () => {
    const path=join(directory,'child.gz');
    const child=spawn(process.execPath,['-r','ts-node/register/transpile-only','-e',
      "const {HistoryStore}=require(process.argv[1]);const store=new HistoryStore(process.argv[2],'signet');store.write({durable:true}).then(()=>{process.stdout.write('ready');process.stdin.resume();});",
      join(__dirname,'history-store.ts'),path],{cwd:process.cwd(),windowsHide:true,stdio:['pipe','pipe','pipe']});
    try {
      await Promise.race([once(child.stdout!,'data'),once(child,'exit').then(()=>{throw new Error('child exited before write');})]);
      const live=new HistoryStore(path,'signet'); expect(()=>live.read()).toThrow();
      const exited=once(child,'exit'); child.kill('SIGKILL'); await exited;
      const recovered=new HistoryStore(path,'signet');
      expect(recovered.read()).toEqual({durable:true}); await recovered.write({durable:'restarted'}); recovered.close();
      const again=new HistoryStore(path,'signet'); expect(again.read()).toEqual({durable:'restarted'}); again.close();
    } finally { if(child.exitCode===null && child.signalCode===null) child.kill('SIGKILL'); }
  },15000);  it('rejects conflicting and invalid calendar targets',()=>{
    const service=new TimeMachineService({store:null});
    expect(()=>service.replayToTimestampOrHeight('2026-02-30T00:00:00Z')).toThrow(/ISO-8601/);
    expect(()=>service.replayToTimestampOrHeight('2026-02-28T00:00:00Z',1)).toThrow(/not both/);
  });
});

describe('confirmed fractional weight-derived virtual size persistence', () => {
  const removeOwnedFixture = (directory: string) => {
    const resolved = realpathSync(directory);
    if (dirname(resolved) !== realpathSync(tmpdir()) || !basename(resolved).startsWith('history-confirmed-weight-')) throw new Error('Refuse cleanup outside the owned history fixture.');
    rmSync(resolved, { recursive: true, force: true });
  };
  it.each([501, 502, 503])('restores canonical ceil virtual bytes for confirmed weight %s', async weight => {
    const directory = mkdtempSync(join(tmpdir(), 'history-confirmed-weight-'));
    const file = join(directory, 'state.gz');
    const confirmed = { txid: 'c'.repeat(64), weight, vsize: weight / 4, fee: 200 } as any;
    const service = new TimeMachineService({ store: new HistoryStore(file, 'signet'), network: 'signet', now: 1000, feed: () => ({}) });
    let reopened: TimeMachineService | undefined;
    try {
      service.observeBlock(block(1), [confirmed], 1000);
      await service.closeHistory();
      reopened = new TimeMachineService({ store: new HistoryStore(file, 'signet'), network: 'signet', now: 2000, feed: () => ({}) });
      expect(reopened.getCoverage().persistence.error).toBeNull();
      expect(reopened.getTransactionLifecycle(confirmed.txid)).toEqual([expect.objectContaining({
        event_type: 'confirmed', vsize: 126, weight, fee_sats: 200, fee_rate: 1.59, block_height: 1,
      })]);
      await reopened.flushHistory();
    } finally {
      await reopened?.closeHistory(); await service.closeHistory();
      removeOwnedFixture(directory);
    }
  });
  it('persists integer fees from legacy floating conversion noise', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'history-confirmed-weight-'));
    const file = join(directory, 'state.gz');
    const service = new TimeMachineService({ store: new HistoryStore(file, 'signet'), network: 'signet', now: 1000, feed: () => ({}) });
    let reopened: TimeMachineService | undefined;
    try {
      service.observeBlock(block(1), [{ ...tx('c'), fee: 419.99999999999994 } as any], 1000);
      await service.closeHistory();
      reopened = new TimeMachineService({ store: new HistoryStore(file, 'signet'), network: 'signet', now: 2000, feed: () => ({}) });
      expect(reopened.getCoverage().persistence.error).toBeNull();
      expect(reopened.getTransactionLifecycle('c'.repeat(64))[0]).toMatchObject({ fee_sats: 420, fee_rate: 4.2 });
    } finally {
      await reopened?.closeHistory(); await service.closeHistory(); removeOwnedFixture(directory);
    }
  });
});
