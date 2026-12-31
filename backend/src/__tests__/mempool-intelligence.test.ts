import { MempoolTransactionExtended } from '../mempool.interfaces';
import * as engine from '../api/mempool-intelligence/cluster-engine';
import intelligence, {
  COUNT_EVERY_MS,
  FRESHNESS_BUDGET_MS,
  toClusterInputs,
} from '../api/mempool-intelligence/mempool-intelligence';

function id(label: string): string {
  return label.padEnd(64, '0');
}

/**
 * A mempool entry with only the fields the cluster path reads. The rest of
 * `MempoolTransactionExtended` describes things this product does not use, so
 * building it out in full would obscure what the test is actually about.
 */
function entry(
  label: string,
  fee: number,
  vsize: number,
  parents: string[] = [],
  extra: Partial<MempoolTransactionExtended> = {},
): MempoolTransactionExtended {
  return {
    txid: id(label),
    fee,
    vsize,
    weight: vsize * 4,
    vin: parents.map((parent) => ({ txid: id(parent), vout: 0 })),
    ...extra,
  } as unknown as MempoolTransactionExtended;
}

function mempoolOf(
  entries: MempoolTransactionExtended[],
): { [txid: string]: MempoolTransactionExtended } {
  const out: { [txid: string]: MempoolTransactionExtended } = {};
  for (const item of entries) { out[item.txid] = item; }
  return out;
}

beforeEach(() => intelligence.invalidate());

describe('toClusterInputs', () => {
  it('keeps only the parents that are themselves in the mempool', () => {
    const inputs = toClusterInputs(mempoolOf([
      entry('a', 100, 100),
      entry('b', 100, 100, ['a', 'zz']),
    ]));
    const child = inputs.find((tx) => tx.txid === id('b'));
    expect(child?.parents).toEqual([id('a')]);
  });

  it('collapses a transaction that spends the same parent twice', () => {
    // Two inputs from one parent is one dependency, not two, and counting it
    // twice would distort every ancestor total downstream.
    const inputs = toClusterInputs(mempoolOf([
      entry('a', 100, 100),
      entry('b', 100, 100, ['a', 'a']),
    ]));
    expect(inputs.find((tx) => tx.txid === id('b'))?.parents).toEqual([id('a')]);
  });

  it('charges the sigop adjusted size when the node has computed one', () => {
    // A transaction can be cheap in bytes and expensive in signature
    // operations. The block assembler charges the adjusted size, so the
    // linearizer has to as well or its chunks will not match a real template.
    const inputs = toClusterInputs(mempoolOf([
      entry('a', 100, 100, [], { adjustedVsize: 250 }),
    ]));
    expect(inputs[0].vsize).toBe(250);
  });

  it('falls back to plain vsize when no adjustment has been made', () => {
    const inputs = toClusterInputs(mempoolOf([entry('a', 100, 137)]));
    expect(inputs[0].vsize).toBe(137);
  });

  it('returns the same list whatever order the mempool keys are in', () => {
    const forwards = toClusterInputs(mempoolOf([
      entry('a', 100, 100), entry('b', 100, 100), entry('c', 100, 100),
    ]));
    const backwards = toClusterInputs(mempoolOf([
      entry('c', 100, 100), entry('b', 100, 100), entry('a', 100, 100),
    ]));
    expect(backwards).toEqual(forwards);
  });

  it('handles an entry with no inputs at all', () => {
    const inputs = toClusterInputs(mempoolOf([
      entry('a', 100, 100, [], { vin: undefined }),
    ]));
    expect(inputs[0].parents).toEqual([]);
  });
});

describe('listClusters', () => {
  it('puts the cluster a miner reaches first at the front', async () => {
    const mempool = mempoolOf([
      entry('a', 100, 100),
      entry('b', 200, 100),
      entry('c', 900, 100),
    ]);
    const result = await intelligence.listClusters(mempool, 0, 10);
    expect(result.clusters.map((c) => c.id)).toEqual([id('c'), id('b'), id('a')]);
    expect(result.total).toBe(3);
  });

  it('reports the full count alongside the page, not just the page size', async () => {
    // A total that only counted the returned page would let a reader believe
    // they had seen the whole mempool.
    const mempool = mempoolOf([
      entry('a', 100, 100), entry('b', 200, 100), entry('c', 900, 100),
    ]);
    const result = await intelligence.listClusters(mempool, 1, 1);
    expect(result.clusters).toHaveLength(1);
    expect(result.total).toBe(3);
    expect(result.offset).toBe(1);
  });

  it('counts only the clusters the caller asked for when filtering', async () => {
    // A total that counted every cluster while the page held only packages
    // would make the paging report more than it could ever show.
    const mempool = mempoolOf([
      entry('a', 100, 100),
      entry('b', 1000, 100, ['a']),
      entry('c', 900, 100),
    ]);
    const all = await intelligence.listClusters(mempool, 0, 10);
    const packages = await intelligence.listClusters(mempool, 0, 10, Date.now(), 2);
    expect(all.total).toBe(2);
    expect(packages.total).toBe(1);
    expect(packages.clusters[0].id).toBe(id('a'));
  });

  it('describes a child pays for parent cluster as one cluster', async () => {
    const result = await intelligence.listClusters(mempoolOf([
      entry('a', 100, 100),
      entry('b', 1000, 100, ['a']),
    ]), 0, 10);
    expect(result.total).toBe(1);
    expect(result.clusters[0].txCount).toBe(2);
    expect(result.clusters[0].chunkCount).toBe(1);
    expect(result.clusters[0].topFeerate).toBeCloseTo(5.5, 10);
  });
});

describe('freshness', () => {
  it('reports the age of the snapshot rather than implying it is live', async () => {
    const mempool = mempoolOf([entry('a', 100, 100)]);
    await intelligence.listClusters(mempool, 0, 10, 1000);
    const later = await intelligence.listClusters(mempool, 0, 10, 3000);
    expect(later.freshness.ageMs).toBe(2000);
    expect(later.freshness.withinBudget).toBe(true);
    expect(later.freshness.builtAt).toBe(new Date(1000).toISOString());
  });

  it('rebuilds once the snapshot has aged past its budget', async () => {
    const mempool = mempoolOf([entry('a', 100, 100)]);
    await intelligence.listClusters(mempool, 0, 10, 1000);
    const rebuilt = await intelligence.listClusters(
      mempool, 0, 10, 1000 + FRESHNESS_BUDGET_MS + 1,
    );
    expect(rebuilt.freshness.ageMs).toBe(0);
  });

  it('rebuilds at the next count when the mempool size has changed', async () => {
    // Waiting out the budget after a block arrived would serve membership the
    // node no longer has.
    const before = mempoolOf([entry('a', 100, 100)]);
    await intelligence.listClusters(before, 0, 10, 1000);
    const after = mempoolOf([entry('a', 100, 100), entry('b', 100, 100)]);
    const result = await intelligence.listClusters(after, 0, 10, 1000 + COUNT_EVERY_MS);
    expect(result.total).toBe(2);
    expect(result.freshness.ageMs).toBe(0);
  });

  it('keeps to the budget when the mempool was counted a moment ago', async () => {
    const mempool = mempoolOf([entry('a', 100, 100)]);
    await intelligence.listClusters(mempool, 0, 10, 1000);
    const counted = await intelligence.listClusters(mempool, 0, 10, 900 + FRESHNESS_BUDGET_MS);
    expect(counted.freshness.builtAt).toBe(new Date(1000).toISOString());
    const rebuilt = await intelligence.listClusters(mempool, 0, 10, 1000 + FRESHNESS_BUDGET_MS);
    expect(rebuilt.freshness.ageMs).toBe(0);
  });

  it('states the budget it is working to', async () => {
    const result = await intelligence.listClusters(mempoolOf([entry('a', 1, 1)]), 0, 1);
    expect(result.freshness.budgetMs).toBe(FRESHNESS_BUDGET_MS);
  });
});

describe('getCluster', () => {
  const mempool = mempoolOf([
    entry('a', 100, 100),
    entry('b', 1000, 100, ['a']),
    entry('c', 900, 100),
  ]);

  it('finds a cluster by its id', async () => {
    const found = await intelligence.getCluster(mempool, id('a'));
    expect(found?.cluster.txids).toEqual([id('a'), id('b')]);
  });

  it('finds the same cluster by any member txid', async () => {
    // A reader arrives from a transaction page knowing only the txid.
    const found = await intelligence.getCluster(mempool, id('b'));
    expect(found?.cluster.id).toBe(id('a'));
  });

  it('answers null for a txid the mempool does not hold', async () => {
    expect(await intelligence.getCluster(mempool, id('zz'))).toBeNull();
  });
});

describe('getDiagram', () => {
  it('draws a concave curve from the chunk ordering', async () => {
    const result = await intelligence.getDiagram(mempoolOf([
      entry('a', 100, 100),
      entry('b', 1000, 100, ['a']),
      entry('c', 900, 100),
      entry('d', 50, 100),
    ]));
    const slopes: number[] = [];
    for (let i = 1; i < result.points.length; i++) {
      slopes.push(
        (result.points[i].feeSats - result.points[i - 1].feeSats)
        / (result.points[i].vsize - result.points[i - 1].vsize),
      );
    }
    for (let i = 1; i < slopes.length; i++) {
      expect(slopes[i]).toBeLessThanOrEqual(slopes[i - 1]);
    }
  });

  it('ends both curves at the same total, since they order the same mempool', async () => {
    const result = await intelligence.getDiagram(mempoolOf([
      entry('a', 100, 100),
      entry('b', 1000, 100, ['a']),
      entry('c', 900, 100),
    ]));
    const real = result.points[result.points.length - 1];
    const naive = result.naivePoints[result.naivePoints.length - 1];
    expect(naive.vsize).toBe(real.vsize);
    expect(naive.feeSats).toBe(real.feeSats);
    expect(result.totalFeeSats).toBe(2000);
    expect(result.totalVsize).toBe(300);
  });

  it('shows the naive ordering claiming more fee than a miner could take', async () => {
    // The naive curve sorts the rich child above its poor parent, which no
    // miner can actually do. Early on it therefore sits above the real curve,
    // and that gap is exactly the thing the page exists to explain.
    const result = await intelligence.getDiagram(mempoolOf([
      entry('a', 10, 100),
      entry('b', 1000, 100, ['a']),
    ]));
    expect(result.naivePoints[1].feeSats).toBe(1000);
    expect(result.points[1].feeSats).toBe(1010);
    expect(result.naivePoints[1].vsize).toBe(100);
    expect(result.points[1].vsize).toBe(200);
  });

  it('stays small for a large mempool without losing a group it lists or the totals', async () => {
    const count = 20000;
    const mempool: { [txid: string]: MempoolTransactionExtended } = {};
    let fees = 0;
    for (let i = 0; i < count; i++) {
      const txid = i.toString(16).padStart(64, '0');
      const fee = 200 + ((i * 7919) % 50000);
      fees += fee;
      mempool[txid] = { ...entry('a', fee, 200), txid };
    }
    const result = await intelligence.getDiagram(mempool);
    expect(result.chunkCount).toBe(count);
    expect(result.points.length).toBeLessThan(1200);
    expect(result.naivePoints.length).toBeLessThan(1200);
    expect(result.points.slice(1, 101).map((point) => [point.chunkIndex, point.vsize]))
      .toEqual(Array.from({ length: 100 }, (_, i) => [i, (i + 1) * 200]));
    for (const curve of [result.points, result.naivePoints]) {
      expect(curve[curve.length - 1]).toMatchObject({ vsize: count * 200, feeSats: fees });
    }
  });

  it('returns just the origin for an empty mempool', async () => {
    const result = await intelligence.getDiagram({});
    expect(result.points).toHaveLength(1);
    expect(result.chunkCount).toBe(0);
    expect(result.totalVsize).toBe(0);
  });
});

describe('getPackageFor', () => {
  it('reports the same chunk the cluster page reports', async () => {
    const mempool = mempoolOf([
      entry('a', 100, 100),
      entry('b', 1000, 100, ['a']),
    ]);
    const pkg = await intelligence.getPackageFor(mempool, id('b'));
    const cluster = await intelligence.getCluster(mempool, id('a'));
    const fromPackage = pkg?.cluster.transactions.find((t) => t.txid === id('b'));
    const fromCluster = cluster?.cluster.transactions.find((t) => t.txid === id('b'));
    expect(fromPackage?.chunkIndex).toBe(fromCluster?.chunkIndex);
    expect(fromPackage?.effectiveFeerate).toBe(fromCluster?.effectiveFeerate);
  });

  it('answers null for a transaction that is not unconfirmed here', async () => {
    expect(await intelligence.getPackageFor(mempoolOf([entry('a', 1, 1)]), id('zz')))
      .toBeNull();
  });
});

describe('a large or changing mempool', () => {
  afterEach(() => jest.restoreAllMocks());

  function single(i: number, parents: string[] = []): MempoolTransactionExtended {
    return { ...entry('a', 200 + ((i * 7919) % 5000), 200), txid: hex(i), vin: parents.map((txid) => ({ txid, vout: 0 })) } as MempoolTransactionExtended;
  }
  function hex(i: number): string {
    return ((i * 2654435761) % 4294967296).toString(16).padStart(8, '0').padEnd(64, '0');
  }

  it('lets everybody else have a turn while the clusters are built', async () => {
    const mempool = mempoolOf(Array.from({ length: 20_000 }, (_, i) =>
      single(i, i % 10 ? [hex(i - 1)] : [])));
    let turns = 0;
    let done = false;
    const others = (): void => { turns++; if (!done) { setImmediate(others); } };
    setImmediate(others);
    const result = await intelligence.listClusters(mempool, 0, 10);
    done = true;
    expect(result.total).toBe(2000);
    expect(turns).toBeGreaterThan(3);
  });

  it('builds once for all who ask at the same time, whatever they ask for', async () => {
    const build = jest.spyOn(engine, 'buildClusters');
    const mempool = mempoolOf(Array.from({ length: 300 }, (_, i) => single(i)));
    await Promise.all(Array.from({ length: 50 }, (_, i) => i % 5
      ? intelligence.listClusters(mempool, i * 1000, 1 + i, 1000 + i, i)
      : intelligence.getPackageFor(mempool, id('zz' + i), 1000 + i)));
    expect(build).toHaveBeenCalledTimes(300);
  });

  it('only builds the clusters something happened to', async () => {
    const mempool = mempoolOf(Array.from({ length: 300 }, (_, i) => single(i)));
    await intelligence.listClusters(mempool, 0, 10, 1000);
    const build = jest.spyOn(engine, 'buildClusters');
    mempool[hex(1000)] = single(1000, [hex(5)]);
    delete mempool[hex(7)];
    delete mempool[hex(8)];
    const result = await intelligence.listClusters(mempool, 0, 10, 3000);
    expect(result.total).toBe(298);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('knows a transaction that arrived or left since the last count', async () => {
    const mempool = mempoolOf([single(1), single(2)]);
    await intelligence.listClusters(mempool, 0, 10, 1000);
    mempool[hex(3)] = single(3, [hex(1)]);
    delete mempool[hex(2)];
    expect((await intelligence.getPackageFor(mempool, hex(3), 1001))?.cluster.txCount).toBe(2);
    expect(await intelligence.getPackageFor(mempool, hex(2), 1001)).toBeNull();
  });

  it('answers the same as a build from nothing after every change', async () => {
    let state = 7;
    const random = (below: number): number => {
      state = (state * 48271) % 2147483647;
      return state % below;
    };
    const mempool: { [txid: string]: MempoolTransactionExtended } = {};
    const away: MempoolTransactionExtended[] = [];
    let next = 0;
    let now = 1000;
    for (let round = 0; round < 60; round++) {
      for (let i = random(12); i > 0; i--) {
        const held = Object.keys(mempool);
        const parents = held.length ? Array.from({ length: random(3) }, () => held[random(held.length)]) : [];
        const tx = single(next++, parents);
        mempool[tx.txid] = tx;
      }
      // Leaves, and may come back after its children did.
      for (let i = random(6); i > 0; i--) {
        const held = Object.keys(mempool);
        const txid = held[random(held.length)];
        if (txid) { away.push(mempool[txid]); delete mempool[txid]; }
      }
      const back = random(3) ? undefined : away.splice(random(away.length || 1), 1)[0];
      if (back) { mempool[back.txid] = back; }

      now += FRESHNESS_BUDGET_MS;
      const expected = engine.buildClusters(toClusterInputs(mempool));
      const min = 1 + random(3);
      const wanted = expected.filter((cluster) => cluster.txCount >= min)
        .map(({ id: cluster, txCount, chunks, feeSats, vsize, weight }) => ({
          id: cluster, txCount, chunkCount: chunks.length, feeSats, vsize, weight, topFeerate: chunks[0].feerate,
        }))
        .sort((a, b) => b.topFeerate - a.topFeerate || (a.id < b.id ? -1 : 1));
      const list = await intelligence.listClusters(mempool, 3, 9, now, min);
      expect(list.clusters).toEqual(wanted.slice(3, 12));
      expect(list.total).toBe(wanted.length);
      for (const cluster of expected) {
        expect((await intelligence.getCluster(mempool, cluster.id, now))?.cluster).toEqual(cluster);
      }
      const { freshness, ...diagram } = await intelligence.getDiagram(mempool, now);
      expect(freshness.mempoolSize).toBe(Object.keys(mempool).length);
      intelligence.invalidate();
      expect(await intelligence.getDiagram(mempool, now)).toMatchObject(diagram);
      if (round % 7) { continue; }
      // Every seventh round starts from nothing, the others from the round before.
      intelligence.invalidate();
    }
  });
});
