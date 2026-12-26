import mempoolBlocks from '../../api/mempool-blocks';
import { Common } from '../../api/common';
import { MempoolTransactionExtended, TransactionFlags } from '../../mempool.interfaces';

type Pool = Record<string, MempoolTransactionExtended>;
const tx = (txid: string, more: Partial<MempoolTransactionExtended> = {}): MempoolTransactionExtended => ({
  txid, version: 2, locktime: 0, vin: [], vout: [{ value: 1000, scriptpubkey: '', scriptpubkey_type: 'v0_p2wpkh' }],
  fee: 400, size: 200, vsize: 100, adjustedVsize: 100, weight: 400, firstSeen: 10, effectiveFeePerVsize: 4, flags: 1, ...more,
} as unknown as MempoolTransactionExtended);
const poolOf = (...txs: MempoolTransactionExtended[]): Pool => Object.fromEntries(txs.map(t => [t.txid, t]));
const run = (pool: Pool, clusters: string[][], rates: [string, number][] = []): void => {
  mempoolBlocks['processBlockTemplates'](pool, [Object.keys(pool)], null, rates, clusters, undefined, {}, undefined, false);
};
const names = (list?: { txid: string }[]): string[] | undefined => list?.map(entry => entry.txid);

describe('the result of a block preview on the mempool', () => {
  test('lists every relative before and after a transaction, with its fee and weight', () => {
    const pool = poolOf(tx('a', { fee: 100 }), tx('b', { adjustedVsize: 150, firstSeen: 20 }), tx('c', { firstSeen: 30 }), tx('alone'));
    run(pool, [['a', 'b', 'c']]);
    expect([names(pool.a.ancestors), names(pool.a.descendants)]).toEqual([[], ['b', 'c']]);
    expect([names(pool.b.ancestors), names(pool.b.descendants)]).toEqual([['a'], ['c']]);
    expect([names(pool.c.ancestors), names(pool.c.descendants)]).toEqual([['a', 'b'], []]);
    expect(pool.c.ancestors).toEqual([{ txid: 'a', fee: 100, weight: 400 }, { txid: 'b', fee: 400, weight: 600 }]);
    expect([pool.a.lastBoosted, pool.b.lastBoosted, pool.c.lastBoosted]).toEqual([30, 30, undefined]);
    expect([pool.a.cpfpDirty, pool.b.cpfpDirty, pool.c.cpfpDirty, pool.alone.cpfpDirty]).toEqual([true, true, true, false]);
  });

  test('forgets relatives that are gone and leaves the lists a reader still holds as they were', () => {
    const pool = poolOf(tx('a'), tx('b'), tx('c'));
    run(pool, [['a', 'b', 'c']]);
    const held = pool.b.ancestors, empty = pool.a.ancestors;
    delete pool.a;
    run(pool, [['b', 'c']]);
    expect(names(held)).toEqual(['a']);
    expect(names(pool.b.ancestors)).toEqual([]);
    expect(names(pool.c.ancestors)).toEqual(['b']);
    run(pool, []);
    expect([pool.b, pool.c].map(t => [t.ancestors, t.descendants])).toEqual([[[], []], [[], []]]);
    expect(empty).toEqual([]);
  });

  test('does not fill an empty list that a reader holds when a relative arrives', () => {
    const pool = poolOf(tx('b'));
    run(pool, []);
    const held = pool.b.ancestors;
    pool.a = tx('a');
    run(pool, [['a', 'b']]);
    expect(held).toEqual([]);
    expect(names(pool.b.ancestors)).toEqual(['a']);
  });

  test('skips a member that is not in the mempool', () => {
    const pool = poolOf(tx('a'), tx('c'));
    run(pool, [['a', 'missing', 'c']]);
    expect([names(pool.a.descendants), names(pool.c.ancestors)]).toEqual([['c'], ['a']]);
  });

  test('gives each transaction its new place and rate', () => {
    const pool = poolOf(tx('a'), tx('b', { vsize: 300 }));
    run(pool, []);
    expect([pool.a.position, pool.b.position]).toEqual([{ block: 0, vsize: 50 }, { block: 0, vsize: 250 }]);
    const copied = { ...pool.b.position };
    delete pool.a;
    run(pool, [], [['b', 9]]);
    expect(pool.b.position).toEqual({ block: 0, vsize: 150 });
    expect(copied).toEqual({ block: 0, vsize: 250 });
    expect([pool.b.effectiveFeePerVsize, pool.b.cpfpDirty]).toEqual([9, true]);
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
