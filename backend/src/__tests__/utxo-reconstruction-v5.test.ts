import { ReconstructionV5Source, UtxoReconstructionV5Service } from '../api/bitcoin/utxo-reconstruction-v5.service';
import { UtxoReconstructionV5View } from '../api/bitcoin/utxo-reconstruction-v5.types';
import { ReconstructionError } from '../api/bitcoin/utxo-reconstruction.service';
import { IEsploraApi } from '../api/bitcoin/esplora-api.interface';

const hash = (n: number): string => n.toString(16).padStart(64, '0'), script = '0014' + 'a'.repeat(40);
const zero = { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 };
const signal = (): AbortSignal => new AbortController().signal;
type Row = { n: number; height: number | null; value: number; spends?: number; fork?: number };

/** A chain that a test may extend, fork and hang waiting transactions on. */
function chain(rows: Row[], tip = 20) {
  const state = { rows, tip, fork: 0, waiting: [] as Row[], down: false, waitingDown: false };
  const block = (height: number): string => hash(height + (height > 20 ? state.fork * 1000 : 0));
  const value = (n: number): number => [...state.rows, ...state.waiting].find(row => row.n === n)!.value;
  const tx = (row: Row): IEsploraApi.Transaction => ({
    txid: hash(row.n), version: 1, locktime: 0, size: 100, weight: 400, fee: 0,
    vin: [row.spends == null ? { is_coinbase: true, prevout: null }
      : { is_coinbase: false, txid: hash(row.spends), vout: 0, prevout: { scriptpubkey: script, value: value(row.spends) } }] as IEsploraApi.Vin[],
    vout: [{ scriptpubkey: script, value: row.value }] as IEsploraApi.Vout[],
    status: row.height === null ? { confirmed: false } : { confirmed: true, block_height: row.height, block_hash: block(row.height), block_time: 1000 + row.height },
  });
  const history = (): Row[] => [...state.rows].sort((a, b) => b.height! - a.height! || b.n - a.n);
  const checkpoint = () => ({ network: 'mainnet', genesisHash: hash(7), blockHeight: state.tip, blockHash: block(state.tip), signetChallenge: null, verifiedAt: new Date().toISOString() });
  const snapshot = (anchor?: { blockHeight: number; blockHash: string }): any => {
    if (state.down) { throw new ReconstructionError(503, 'down'); }
    if (anchor && block(anchor.blockHeight) !== anchor.blockHash) { throw new ReconstructionError(409, 'Original confirmed anchor is no longer canonical'); }
    const spent = state.rows.filter(row => row.spends != null), sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);
    return {
      sourceId: hash(9), scriptPubKey: script, mempoolIdentity: null, checkpoint: checkpoint(),
      ...(anchor ? { canonicalAnchor: { heightAtomic: String(anchor.blockHeight), blockHash: anchor.blockHash } } : {}),
      summary: { address: 'address', mempool_stats: { ...zero }, chain_stats: { tx_count: state.rows.length, funded_txo_count: state.rows.length,
        funded_txo_sum: sum(state.rows.map(row => row.value)), spent_txo_count: spent.length, spent_txo_sum: sum(spent.map(row => value(row.spends!))) } },
    };
  };
  const source = {
    // What stops V1 to V4 on mainnet. The confirmed scope must never ask for it.
    snapshot: jest.fn(async () => { throw new ReconstructionError(422, 'Exact mempool identity exceeds capacity or has an invalid contract'); }),
    confirmedSnapshot: jest.fn(async (_address: string, _signal: AbortSignal, anchor?: any) => snapshot(anchor)),
    history: jest.fn(async (_address: string, after: string | undefined, limit: number) => {
      const all = history().map(tx); return all.slice(after ? all.findIndex(row => row.txid === after) + 1 : 0).slice(0, limit);
    }),
    mempool: jest.fn(async () => { if (state.waitingDown) { throw new ReconstructionError(503, 'down'); } return state.waiting.map(tx); }),
    verifyHistoryBlocks: jest.fn(async () => undefined), verifyOutputs: jest.fn(async () => undefined),
    verifyConfirmedOutputs: jest.fn(async (outputs: { txid: string; vout: number }[], _signal: AbortSignal, at: { blockHash: string }) => {
      if (state.waitingDown) { throw new ReconstructionError(503, 'down'); }
      if (at.blockHash !== block(state.tip)) { throw new ReconstructionError(409, 'Independent Core UTXO readback differs from the confirmed output'); }
      return outputs.filter(output => state.waiting.some(row => hash(row.spends ?? 0) === output.txid)).map(output => `${output.txid}:${output.vout}`);
    }),
  };
  /** The reference: what the same chain holds, worked out without the reader. */
  const reference = (): string[] => state.rows.filter(row => !state.rows.some(other => other.spends === row.n)).map(row => hash(row.n) + ':0').sort();
  return { state, source, reference, service: new UtxoReconstructionV5Service(source as unknown as ReconstructionV5Source, 'mainnet') };
}
const base: Row[] = [{ n: 1, height: 10, value: 100 }, { n: 2, height: 11, value: 70, spends: 1 }, { n: 3, height: 12, value: 40 }];
const coins = (view: UtxoReconstructionV5View): string[] => view.result!.items.map(item => `${item.txid}:${item.vout}`).sort();
async function finish(service: UtxoReconstructionV5Service, view: UtxoReconstructionV5View, pages = 12): Promise<UtxoReconstructionV5View> {
  for (let i = 0; i < pages && view.status === 'PARTIAL'; i++) { view = await service.next('address', view.sessionId, view.cursor, signal()); }
  return view;
}

it('finishes on a mempool that can never be pinned, and equals the reference at that block', async () => {
  const f = chain(base), view = await finish(f.service, await f.service.create('address', signal()));
  expect(view).toMatchObject({ status: 'COMPLETE_CONFIRMED', scope: 'confirmed', result: { outputCount: 2, balanceAtomic: '110', pendingSpendCount: 0, pendingSpendAtomic: '0' } });
  expect(coins(view)).toEqual(f.reference());
  expect(view.confirmedTailAnchor!.checkpoint).toMatchObject({ blockHeight: 20, blockHash: hash(20) });
  expect(view.pending).toMatchObject({ state: 'observed', completeness: 'not-proven', receipts: [] });
  expect(f.source.snapshot).not.toHaveBeenCalled(); expect(f.source.verifyOutputs).not.toHaveBeenCalled();
});

it('says nothing of a result or of waiting payments before every coin is checked', async () => {
  const f = chain(base); let view = await f.service.create('address', signal());
  while (view.status === 'PARTIAL') {
    expect(view.result).toBeUndefined(); expect(view.pending).toBeUndefined();
    view = await f.service.next('address', view.sessionId, view.cursor, signal());
  }
  expect(view.progress).toMatchObject({ phase: 'complete', candidateOutputs: 2, verifiedOutputs: 2 });
});

it('keeps a coin that waits to be spent, marks it, and lists waiting receipts beside the balance', async () => {
  const f = chain(base); f.state.waiting = [{ n: 50, height: null, value: 35, spends: 3 }];
  const view = await finish(f.service, await f.service.create('address', signal()));
  expect(view.result).toMatchObject({ outputCount: 2, balanceAtomic: '110', pendingSpendCount: 1, pendingSpendAtomic: '40' });
  expect(view.result!.items.find(item => item.pendingSpend)!.txid).toBe(hash(3));
  expect(view.pending).toMatchObject({ receipts: [{ txid: hash(50), vout: 0, valueAtomic: '35' }], receiptsAtomic: '35' });
});

it('keeps the confirmed list when waiting transactions cannot be read, and catches up on the next read', async () => {
  const f = chain(base);
  f.source.mempool.mockRejectedValueOnce(new ReconstructionError(503, 'down'));
  const blind = await finish(f.service, await f.service.create('address', signal()));
  expect(blind).toMatchObject({ status: 'COMPLETE_CONFIRMED', result: { balanceAtomic: '110' }, pending: { state: 'unverified', observedAt: null } });
  f.state.waiting = [{ n: 50, height: null, value: 35, spends: 3 }];
  const seen = await f.service.next('address', blind.sessionId, blind.cursor, signal());
  expect(seen).toMatchObject({ cursor: blind.cursor, result: { pendingSpendCount: 1 }, pending: { state: 'observed' } });
});

it('drops the mark of a spend that was replaced or dropped, and keeps it while nobody can tell', async () => {
  const f = chain(base); f.state.waiting = [{ n: 50, height: null, value: 35, spends: 3 }];
  let view = await finish(f.service, await f.service.create('address', signal()));
  // Replaced by a transaction that spends another coin.
  f.state.waiting = [{ n: 51, height: null, value: 60, spends: 2 }]; f.state.waitingDown = true;
  view = await f.service.next('address', view.sessionId, view.cursor, signal());
  expect(view.result!.items.filter(item => item.pendingSpend).map(item => item.txid)).toEqual([hash(3)]);
  expect(view.pending!.state).toBe('unverified');
  f.state.waitingDown = false;
  view = await f.service.next('address', view.sessionId, view.cursor, signal());
  expect(view.result!.items.filter(item => item.pendingSpend).map(item => item.txid)).toEqual([hash(2)]);
});

it('withdraws a finished list when a block arrives and replays only the new part', async () => {
  const f = chain(base); let view = await finish(f.service, await f.service.create('address', signal()));
  f.state.rows = [...base, { n: 4, height: 21, value: 25, spends: 3 }]; f.state.tip = 21;
  view = await f.service.next('address', view.sessionId, view.cursor, signal());
  expect(view).toMatchObject({ status: 'PARTIAL', reason: 'CONFIRMED_TAIL_CHANGED', progress: { phase: 'reconcile-confirmed', confirmedTransactionsProcessed: 3 } });
  expect(view.result).toBeUndefined(); expect(view.pending).toBeUndefined();
  view = await finish(f.service, view);
  expect(view.result!.balanceAtomic).toBe('95'); expect(coins(view)).toEqual(f.reference());
  expect(view.reason).toBeUndefined();
  expect(view.confirmedAnchor.blockHeight).toBe(20); expect(view.confirmedTailAnchor!.checkpoint.blockHeight).toBe(21);
});

it('replays a replaced block from the last common one, without a coin of the lost block', async () => {
  const f = chain(base); let view = await f.service.create('address', signal());
  f.state.rows = [...base, { n: 4, height: 21, value: 25, spends: 3 }]; f.state.tip = 21;
  view = await finish(f.service, view); expect(coins(view)).toContain(hash(4) + ':0');
  f.state.fork = 1; f.state.rows = [...base, { n: 5, height: 21, value: 12 }];
  view = await finish(f.service, await f.service.next('address', view.sessionId, view.cursor, signal()));
  expect(view.status).toBe('COMPLETE_CONFIRMED'); expect(coins(view)).toEqual(f.reference());
  expect(coins(view)).not.toContain(hash(4) + ':0'); expect(new Set(coins(view)).size).toBe(view.result!.outputCount);
});

it('gives nothing when the anchor block itself is replaced', async () => {
  const f = chain(base.map(row => ({ ...row })), 21), view = await finish(f.service, await f.service.create('address', signal()));
  expect(view.confirmedAnchor.blockHeight).toBe(21); f.state.fork = 1;
  const lost = await f.service.next('address', view.sessionId, view.cursor, signal());
  expect(lost.status).toBe('INVALIDATED'); expect(lost.result).toBeUndefined(); expect(lost.pending).toBeUndefined();
});

it('keeps the page during an outage or a moving tip, and goes on from the same cursor', async () => {
  const f = chain(base); let view = await f.service.create('address', signal());
  while (view.progress.phase !== 'outspends') { view = await f.service.next('address', view.sessionId, view.cursor, signal()); }
  f.state.down = true;
  await expect(f.service.next('address', view.sessionId, view.cursor, signal())).rejects.toMatchObject({ status: 503 });
  f.state.down = false;
  f.source.confirmedSnapshot.mockRejectedValueOnce(new ReconstructionError(409, 'Core and index must share the exact active tip for reconstruction'));
  await expect(f.service.next('address', view.sessionId, view.cursor, signal())).rejects.toMatchObject({ status: 503 });
  view = await finish(f.service, view);
  expect(view.status).toBe('COMPLETE_CONFIRMED'); expect(coins(view)).toEqual(f.reference());
});

it('gives nothing when a source contradicts a coin on an unchanged chain', async () => {
  const f = chain(base);
  f.source.verifyConfirmedOutputs.mockRejectedValueOnce(new ReconstructionError(409, 'Index says that a confirmed transaction spent a candidate output'));
  const view = await finish(f.service, await f.service.create('address', signal()));
  expect(view).toMatchObject({ status: 'INVALIDATED', reason: 'Index says that a confirmed transaction spent a candidate output' });
  expect(view.result).toBeUndefined();
});

it('reads a long history page by page and checks at most a hundred coins at a time', async () => {
  for (const count of [499, 500, 501]) {
    const f = chain(Array.from({ length: count }, (_, i) => ({ n: i + 1, height: 1 + (i % 19), value: i + 1 })));
    const view = await finish(f.service, await f.service.create('address', signal()), 40);
    expect(view.result!.outputCount).toBe(count); expect(coins(view)).toEqual(f.reference());
    expect(Math.max(...f.source.verifyConfirmedOutputs.mock.calls.map(([outputs]) => outputs.length))).toBe(100);
  }
});

it('finishes an address without a coin', async () => {
  const f = chain([]), view = await finish(f.service, await f.service.create('address', signal()));
  expect(view).toMatchObject({ status: 'COMPLETE_CONFIRMED', result: { outputCount: 0, balanceAtomic: '0', items: [] } });
});

it('forgets everything on cancel', async () => {
  const f = chain(base), view = await finish(f.service, await f.service.create('address', signal()));
  const gone = f.service.cancel('address', view.sessionId);
  expect(gone).toMatchObject({ status: 'CANCELLED', progress: { retainedBytes: 0 } }); expect(gone.result).toBeUndefined();
});
