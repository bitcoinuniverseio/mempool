import { EventEmitter } from 'events';
import { Worker } from 'worker_threads';
import mempool from '../../api/mempool';
import mempoolBlocks from '../../api/mempool-blocks';
import { Common } from '../../api/common';
import { MempoolTransactionExtended, TransactionFlags } from '../../mempool.interfaces';

type Pool = Record<string, MempoolTransactionExtended>;
const tx = (txid: string, more: Partial<MempoolTransactionExtended> = {}): MempoolTransactionExtended => ({
  txid, version: 2, locktime: 0, vin: [], vout: [{ value: 1000, scriptpubkey: '', scriptpubkey_type: 'v0_p2wpkh' }],
  fee: 400, size: 200, vsize: 100, adjustedVsize: 100, weight: 400, firstSeen: 10, effectiveFeePerVsize: 4, flags: 1, ...more,
} as unknown as MempoolTransactionExtended);
const poolOf = (...txs: MempoolTransactionExtended[]): Pool => Object.fromEntries(txs.map(t => [t.txid, t]));
const run = async (pool: Pool, clusters: string[][], rates: [string, number][] = []): Promise<void> => {
  const gone = mempoolBlocks['txByUid'].filter(t => t && pool[t.txid] !== t) as MempoolTransactionExtended[];
  mempoolBlocks['removeUids'](gone);
  const uid = (txid: string): number => pool[txid] ? mempoolBlocks['setUid'](pool[txid], true) : 4_000_000;
  await mempoolBlocks['$processBlockTemplates'](pool, {
    blocks: [Object.keys(pool).map(uid)],
    blockWeights: null,
    clusters: Uint32Array.from(clusters.flatMap(members => [members.length, ...members.map(uid)])),
    rates: rates.flatMap(([txid, rate]) => [uid(txid), rate]),
  }, undefined, {}, undefined, false);
};
const names = (list?: { txid: string }[]): string[] | undefined => list?.map(entry => entry.txid);

describe('the result of a block preview on the mempool', () => {
  test('lists every relative before and after a transaction, with its fee and weight', async () => {
    const pool = poolOf(tx('a', { fee: 100 }), tx('b', { adjustedVsize: 150, firstSeen: 20 }), tx('c', { firstSeen: 30 }), tx('alone'));
    await run(pool, [['a', 'b', 'c']]);
    expect([names(pool.a.ancestors), names(pool.a.descendants)]).toEqual([[], ['b', 'c']]);
    expect([names(pool.b.ancestors), names(pool.b.descendants)]).toEqual([['a'], ['c']]);
    expect([names(pool.c.ancestors), names(pool.c.descendants)]).toEqual([['a', 'b'], []]);
    expect(pool.c.ancestors).toEqual([{ txid: 'a', fee: 100, weight: 400 }, { txid: 'b', fee: 400, weight: 600 }]);
    expect([pool.a.lastBoosted, pool.b.lastBoosted, pool.c.lastBoosted]).toEqual([30, 30, undefined]);
    expect([pool.a.cpfpDirty, pool.b.cpfpDirty, pool.c.cpfpDirty, pool.alone.cpfpDirty]).toEqual([true, true, true, false]);
  });

  test('forgets relatives that are gone and leaves the lists a reader still holds as they were', async () => {
    const pool = poolOf(tx('a'), tx('b'), tx('c'));
    await run(pool, [['a', 'b', 'c']]);
    const held = pool.b.ancestors, empty = pool.a.ancestors;
    delete pool.a;
    await run(pool, [['b', 'c']]);
    expect(names(held)).toEqual(['a']);
    expect(names(pool.b.ancestors)).toEqual([]);
    expect(names(pool.c.ancestors)).toEqual(['b']);
    await run(pool, []);
    expect([pool.b, pool.c].map(t => [t.ancestors, t.descendants])).toEqual([[[], []], [[], []]]);
    expect(empty).toEqual([]);
  });

  test('does not fill an empty list that a reader holds when a relative arrives', async () => {
    const pool = poolOf(tx('b'));
    await run(pool, []);
    const held = pool.b.ancestors;
    pool.a = tx('a');
    await run(pool, [['a', 'b']]);
    expect(held).toEqual([]);
    expect(names(pool.b.ancestors)).toEqual(['a']);
  });

  test('shows new blocks to nobody before the caller can announce them', async () => {
    mempool.setAccelerationPositions = jest.fn();
    const pool = poolOf(tx('a'), tx('b'));
    await run(pool, []);
    const before = mempoolBlocks.getMempoolBlocksWithTransactions();
    const seen: unknown[] = [];
    let announced = false;
    const read = (): void => {
      if (!announced) {
        seen.push(mempoolBlocks.getMempoolBlocksWithTransactions());
        setImmediate(read);
      }
    };
    setImmediate(read);
    try {
      await mempoolBlocks['$processBlockTemplates'](pool, {
        blocks: [Object.values(pool).map(t => t.uid as number)], blockWeights: null, clusters: new Uint32Array(0), rates: [],
      }, undefined, {}, undefined, true);
    } finally {
      announced = true;
    }
    expect(mempoolBlocks.getMempoolBlocksWithTransactions()[0].transactionIds).toEqual(['a', 'b']);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(blocks => blocks === before)).toBe(true);
  });

  test('skips a member that is not in the mempool', async () => {
    const pool = poolOf(tx('a'), tx('c'));
    await run(pool, [['a', 'missing', 'c']]);
    expect([names(pool.a.descendants), names(pool.c.ancestors)]).toEqual([['c'], ['a']]);
  });

  test('gives each transaction its new place and rate', async () => {
    const pool = poolOf(tx('a'), tx('b', { vsize: 300 }));
    await run(pool, []);
    expect([pool.a.position, pool.b.position]).toEqual([{ block: 0, vsize: 50 }, { block: 0, vsize: 250 }]);
    const copied = { ...pool.b.position };
    delete pool.a;
    await run(pool, [], [['b', 9]]);
    expect(pool.b.position).toEqual({ block: 0, vsize: 150 });
    expect(copied).toEqual({ block: 0, vsize: 250 });
    expect([pool.b.effectiveFeePerVsize, pool.b.cpfpDirty]).toEqual([9, true]);
  });

  test('keeps the lists of a cluster that did not change, and says again that it is one', async () => {
    const pool = poolOf(tx('a'), tx('b'), tx('c'), tx('d'));
    await run(pool, [['a', 'b'], ['c', 'd']]);
    const kept = pool.a.descendants, before = pool.c.descendants;
    pool.a.cpfpDirty = false;
    pool.e = tx('e');
    await run(pool, [['c', 'd', 'e'], ['a', 'b']]);
    expect(pool.a.descendants).toBe(kept);
    expect(pool.a.cpfpDirty).toBe(true);
    expect(names(before)).toEqual(['d']);
    expect(names(pool.c.descendants)).toEqual(['d', 'e']);
    await run(pool, [['d', 'c', 'e'], ['a', 'b']]);
    expect(names(pool.c.ancestors)).toEqual(['d']);
  });

  test('replaces the lists that a request for the relatives wrote in the meantime', async () => {
    const pool = poolOf(tx('a'), tx('b'));
    await run(pool, [['a', 'b']]);
    pool.b.ancestors = [];
    await run(pool, [['a', 'b']]);
    expect(names(pool.b.ancestors)).toEqual(['a']);
  });
});

describe('a transaction and its number', () => {
  const many = (count: number, rate: number): Pool => poolOf(...Array.from({ length: count }, (_, i) => tx(String(i + 1).padStart(64, '0'), {
    fee: rate * 100, order: i + 1, sigops: 1, feePerVsize: rate, adjustedFeePerVsize: rate, effectiveFeePerVsize: rate, vout: [{ value: i + 1 }],
  } as unknown as Partial<MempoolTransactionExtended>)));

  test('an accelerated transaction that leaves is gone from the blocks, also without the Rust templates', async () => {
    const pool = many(6, 2), [first, , fast] = Object.keys(pool);
    let accelerations = {};
    mempool.getAccelerations = jest.fn(() => accelerations);
    // Answers like the worker: one block with everything it was given and not told to remove.
    const held = new Set<number>(), worker = Object.assign(new EventEmitter(), {
      postMessage: (message: { type: string, mempool?: Map<number, unknown>, added?: { uid: number }[], removed?: number[] }): void => {
        message.mempool?.forEach((_, uid) => held.add(uid));
        message.added?.forEach(({ uid }) => held.add(uid));
        message.removed?.forEach(uid => held.delete(uid));
        setImmediate(() => worker.emit('message', { blocks: [[...held]], rates: new Map(), clusters: new Map() }));
      },
    });
    mempoolBlocks['txSelectionWorker'] = worker as unknown as Worker;
    const update = (removed: MempoolTransactionExtended[], changed: string[]): Promise<void> =>
      mempoolBlocks.$updateBlockTemplates(Object.keys(pool), pool, [], removed, undefined, changed, true, true);
    try {
      await mempoolBlocks.$makeBlockTemplates(Object.keys(pool), pool, undefined, true, true);
      accelerations = { [fast]: { txid: fast, added: 5, feeDelta: 9000, pools: [1] } };
      await update([], [fast]);
      expect(names(mempoolBlocks.getMempoolBlocksWithTransactions()[0].transactions)?.filter(txid => txid === fast)).toEqual([fast]);
      const gone = pool[fast];
      delete pool[fast];
      accelerations = {};
      await update([gone], [fast]);
      const [block] = mempoolBlocks.getMempoolBlocksWithTransactions();
      expect([...block.transactionIds].sort()).toEqual(Object.keys(pool).sort());
      expect(block.totalFees).toBe(1000);
      expect(mempoolBlocks.getMempoolBlockDeltas()[0].removed).toEqual([fast]);
      expect(names(block.transactions)).toContain(first);
    } finally {
      mempoolBlocks['txSelectionWorker'] = null;
    }
  });

  test('each candidate keeps its own preview when others leave the candidates while the numbers start again', async () => {
    const pool = many(20, 2), txids = Object.keys(pool);
    const update = (of: string[], removed: MempoolTransactionExtended[]): Promise<unknown> => mempoolBlocks.$rustUpdateBlockTemplates(of.length, pool, [], removed,
      { txs: Object.fromEntries(of.map(txid => [txid, true])), added: [], removed } as unknown as Parameters<typeof mempoolBlocks.$rustUpdateBlockTemplates>[4], false);
    mempoolBlocks['resetRustGbt']();
    await update(txids, []);
    mempoolBlocks['resetRustGbt']();
    await update(txids.slice(5), txids.slice(0, 5).map(txid => pool[txid]));
    for (let poll = 0; poll < 2; poll++) {
      const block = mempoolBlocks.getMempoolBlocksWithTransactions().at(-1);
      expect(names(block?.transactions)).toEqual(block?.transactionIds);
      await update(txids.slice(5), []);
    }
  });
});

describe('flags that depend on the relatives', () => {
  const has = (flags: number, bit: bigint): boolean => (BigInt(flags) & bit) !== 0n;
  test('follow a relative and a replacement as they come and go, and keep every other flag', () => {
    const fixed = Number(TransactionFlags.v2 | TransactionFlags.no_rbf | TransactionFlags.sighash_all | TransactionFlags.p2tr);
    const t = tx('t', { flags: fixed, ancestors: [], descendants: [] });
    const relative = [{ txid: 'r', fee: 1, weight: 4 }];
    for (const [ancestors, descendants, replacement] of [[relative, [], false], [[], relative, true], [relative, relative, true], [[], [], false]] as const) {
      Object.assign(t, { ancestors: [...ancestors], descendants: [...descendants], replacement });
      t.flags = Common.getTransactionFlags(t);
      expect([has(t.flags, TransactionFlags.cpfp_child), has(t.flags, TransactionFlags.cpfp_parent), has(t.flags, TransactionFlags.replacement)])
        .toEqual([ancestors.length > 0, descendants.length > 0, replacement]);
      expect(Common.getTransactionFlags(t)).toBe(t.flags);
      expect(BigInt(t.flags) & BigInt(fixed)).toBe(BigInt(fixed));
    }
    expect(t.flags).toBe(fixed);
  });
});

describe('templates that are updated after every change', () => {
  test('are those of a mempool that is read from scratch, and what left keeps its last values', async () => {
    let seed = 5;
    const random = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
    let made = 0;
    const pool: Pool = {};
    const arrive = (): MempoolTransactionExtended => {
      const txid = (++made).toString(16).padStart(64, '0'), all = Object.values(pool);
      const parent = random(3) ? all[random(all.length || 1)] : undefined;
      const fee = 100 + random(4000), weight = 400 + 4 * random(9000);
      return pool[txid] = tx(txid, { fee, weight, vsize: weight / 4, adjustedVsize: weight / 4, sigops: 4, order: made, effectiveFeePerVsize: fee / (weight / 4),
        feePerVsize: fee / (weight / 4), adjustedFeePerVsize: fee / (weight / 4), vin: parent ? [{ txid: parent.txid, vout: 0 }] : [] } as unknown as Partial<MempoolTransactionExtended>);
    };
    const leave = (txid: string, gone: MempoolTransactionExtended[]): void => {
      for (const child of Object.values(pool)) {
        if (child.vin[0]?.txid === txid) { leave(child.txid, gone); }
      }
      gone.push(pool[txid]);
      delete pool[txid];
    };
    const view = (of: Pool): unknown => Object.values(of).map(t => [t.txid, names(t.ancestors), names(t.descendants), t.effectiveFeePerVsize, t.position]);
    const preview = (): unknown => mempoolBlocks.getMempoolBlocksWithTransactions().map(({ transactions, transactionIds, ...block }) =>
      [transactionIds, block, transactions.map(t => [t.txid, t.rate, t.flags])]);

    for (let i = 0; i < 1500; i++) { arrive(); }
    mempoolBlocks['resetRustGbt']();
    await mempoolBlocks.$rustUpdateBlockTemplates(Object.keys(pool).length, pool, [], [], undefined, false);
    let shown = mempoolBlocks.getMempoolBlocksWithTransactions();
    for (let poll = 0; poll < 12; poll++) {
      const gone: MempoolTransactionExtended[] = [];
      for (let i = 0; i < 5; i++) {
        const txids = Object.keys(pool);
        leave(txids[random(txids.length)], gone);
      }
      const last = JSON.stringify(gone.map(t => ({ ...t, uid: undefined })));
      const added = Array.from({ length: 20 }, arrive);
      await mempoolBlocks.$rustUpdateBlockTemplates(Object.keys(pool).length, pool, added, gone, undefined, false);
      expect(JSON.stringify(gone.map(t => ({ ...t, uid: undefined })))).toBe(last);

      // The changes lead from what was shown to what is shown now.
      const now = mempoolBlocks.getMempoolBlocksWithTransactions();
      mempoolBlocks.getMempoolBlockDeltas().forEach((delta, i) => {
        const was = new Map((shown[i]?.transactions ?? []).map(t => [t.txid, t.rate])), is = new Map((now[i]?.transactions ?? []).map(t => [t.txid, t.rate]));
        expect(delta.added.map(t => t[0])).toEqual([...is.keys()].filter(txid => !was.has(txid)));
        expect(delta.removed).toEqual([...was.keys()].filter(txid => !is.has(txid)));
        expect(delta.changed.map(t => t[0])).toEqual([...is.keys()].filter(txid => was.has(txid) && was.get(txid) !== is.get(txid)));
      });
      shown = now;
    }
    const updated = [view(pool), preview()];
    const fresh: Pool = Object.fromEntries(Object.values(pool).map(t => [t.txid, { ...t, uid: undefined, ancestors: [], descendants: [], position: undefined,
      effectiveFeePerVsize: t.feePerVsize } as unknown as MempoolTransactionExtended]));
    mempoolBlocks['resetRustGbt']();
    await mempoolBlocks.$rustUpdateBlockTemplates(Object.keys(fresh).length, fresh, [], [], undefined, false);
    expect([view(fresh), preview()]).toEqual(updated);
  });
});
