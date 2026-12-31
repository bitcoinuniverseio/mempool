import { MempoolTransactionExtended } from '../../mempool.interfaces';
import { MainThreadTurn } from '../main-thread-turn';
import {
  buildClusters,
  compareChunks,
  feerateDiagram,
  mergeChunks,
  thinDiagram,
  type ClusterInputTx,
  type ClusterTxView,
  type ClusterView,
  type DiagramPoint,
} from './cluster-engine';

/**
 * Turns this process's in memory mempool into clusters, chunks and a fee rate
 * diagram.
 *
 * The mempool is already held here, kept current by the same loop that feeds
 * the projected blocks, so nothing in this file asks Bitcoin Core for anything.
 * That is deliberate: the RPC budget is shared across every Universe protocol,
 * and a page that recomputed clusters from `getrawmempool` on each request
 * would take a share of it away from indexers that have no alternative source.
 *
 * The one thing it does cache is the built view, because linearizing the whole
 * mempool is the expensive part and the mempool itself only changes when the
 * poll loop says so. The cache carries the exact age of what it holds, so a
 * reader is told how old the answer is instead of being left to assume it is
 * live.
 *
 * A new view keeps every cluster nothing happened to and only builds the
 * others. That work is shared by all who wait for it and is split into turns,
 * so the rest of the backend goes on answering meanwhile. Listing the mempool
 * and building one cluster are not split, so a turn can take longer than planned.
 */

/** How long a built view may be reused before it is rebuilt. */
export const FRESHNESS_BUDGET_MS = 5000;
/**
 * How long a built view may be reused before the mempool is counted again.
 * Counting lists every transaction, which is too much to do for each request.
 */
export const COUNT_EVERY_MS = 1000;
/** Items handled between two looks at the clock. */
const BATCH = 1024;

export interface ClusterFreshness {
  /** When the underlying mempool snapshot was linearized. */
  readonly builtAt: string;
  /** Age of that snapshot in milliseconds at the time of the answer. */
  readonly ageMs: number;
  /** The budget past which the view is rebuilt rather than reused. */
  readonly budgetMs: number;
  /** True while the answer is inside its budget. */
  readonly withinBudget: boolean;
  /** Transactions the snapshot was built from. */
  readonly mempoolSize: number;
}

export interface ClusterSummary {
  readonly id: string;
  readonly txCount: number;
  readonly chunkCount: number;
  readonly feeSats: number;
  readonly vsize: number;
  readonly weight: number;
  /** Fee rate of the cluster's first chunk, the best a miner can do here. */
  readonly topFeerate: number;
}

export interface ClusterListResult {
  readonly clusters: readonly ClusterSummary[];
  /** Clusters in the mempool, which may exceed the page returned. */
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
  readonly freshness: ClusterFreshness;
}

export interface DiagramResult {
  /** Exact points of the curve, without those too close together to draw. */
  readonly points: readonly DiagramPoint[];
  /**
   * The same cumulative curve built by ordering transactions on their own fee
   * rate rather than by chunk. Comparing the two is what shows a reader why
   * per transaction fee rate is the wrong thing to sort a block by.
   */
  readonly naivePoints: readonly DiagramPoint[];
  /** Every chunk in the mempool, which is usually more than `points` holds. */
  readonly chunkCount: number;
  readonly totalVsize: number;
  readonly totalFeeSats: number;
  readonly freshness: ClusterFreshness;
}

interface BuiltView {
  /** Ordered by what a miner would reach first. */
  readonly clusters: ClusterView[];
  readonly byTxid: Map<string, { readonly cluster: ClusterView; readonly tx: ClusterTxView }>;
  readonly builtAt: number;
  readonly mempoolSize: number;
  /** When the mempool was last seen to have this many transactions. */
  countedAt: number;
  /** Built for the first reader who asks for it. */
  diagram?: Promise<Omit<DiagramResult, 'freshness'>>;
}

function topFeerate(cluster: ClusterView): number {
  return cluster.chunks.length ? cluster.chunks[0].feerate : 0;
}

/** Ties fall back to the cluster id so paging is stable. */
function compareClusters(a: ClusterView, b: ClusterView): number {
  const left = topFeerate(a);
  const right = topFeerate(b);
  if (left !== right) { return right - left; }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** @asyncSafe */
async function $merge<T>(
  runs: T[][], compare: (a: T, b: T) => number, turn: MainThreadTurn,
): Promise<T[]> {
  while (runs.length > 1) {
    const merged: T[][] = [];
    for (let i = 0; i < runs.length; i += 2) {
      const left = runs[i];
      const right = runs[i + 1] ?? [];
      const out: T[] = [];
      let l = 0;
      let r = 0;
      while (l < left.length || r < right.length) {
        const takeLeft = r >= right.length || (l < left.length && compare(left[l], right[r]) <= 0);
        out.push(takeLeft ? left[l++] : right[r++]);
        if (out.length % BATCH === 0 && turn.over) { await turn.end(); }
      }
      merged.push(out);
    }
    runs = merged;
  }
  return runs[0] ?? [];
}

/** @asyncSafe */
async function $sort<T>(
  items: T[], compare: (a: T, b: T) => number, turn: MainThreadTurn,
): Promise<T[]> {
  const runs: T[][] = [];
  for (let i = 0; i < items.length; i += BATCH) {
    runs.push(items.slice(i, i + BATCH).sort(compare));
    if (turn.over) { await turn.end(); }
  }
  return $merge(runs, compare, turn);
}

/**
 * The size a miner charges for a transaction.
 *
 * `adjustedVsize` is the sigop adjusted size the block assembler actually uses,
 * so a transaction that is cheap in bytes but expensive in signature operations
 * is charged for what it really costs. It is only set once the transaction has
 * been through that adjustment, so plain `vsize` is the fallback rather than a
 * default.
 */
function miningVsize(tx: MempoolTransactionExtended): number {
  const adjusted = tx.adjustedVsize;
  if (typeof adjusted === 'number' && Number.isFinite(adjusted) && adjusted > 0) {
    return Math.round(adjusted);
  }
  return Math.round(tx.vsize);
}

/**
 * Reduces one transaction to the shape the linearizer needs.
 *
 * A parent only counts when it is itself unconfirmed and present here. An
 * input that spends a confirmed output is not a cluster edge, and one that
 * names a transaction this process has not seen is not evidence of anything.
 */
function toClusterInput(
  txid: string,
  tx: MempoolTransactionExtended,
  present: { has(txid: string): boolean },
): ClusterInputTx {
  const parents: string[] = [];
  for (const vin of tx.vin ?? []) {
    const parent = vin?.txid;
    if (parent && parent !== txid && present.has(parent) && !parents.includes(parent)) {
      parents.push(parent);
    }
  }
  return {
    txid,
    vsize: miningVsize(tx),
    weight: Math.round(tx.weight),
    fee: Math.round(tx.fee),
    parents,
  };
}

/** Reduces the mempool to the shape the linearizer needs. */
export function toClusterInputs(
  mempool: { [txid: string]: MempoolTransactionExtended },
): ClusterInputTx[] {
  const present = new Set(Object.keys(mempool));
  const inputs: ClusterInputTx[] = [];
  for (const txid of present) {
    if (mempool[txid]) { inputs.push(toClusterInput(txid, mempool[txid], present)); }
  }
  // Sorting here rather than relying on object key order means the same
  // mempool always produces the same input list, which is what lets the
  // linearization be compared run to run.
  inputs.sort((a, b) => (a.txid < b.txid ? -1 : a.txid > b.txid ? 1 : 0));
  return inputs;
}

/**
 * The transactions the mempool held at one moment, looked up in turns.
 *
 * When one of them left meanwhile, the list no longer describes one moment, so
 * it is made again. The last attempt takes no turns and always succeeds.
 *
 * @asyncSafe
 */
async function $read(
  mempool: { [txid: string]: MempoolTransactionExtended }, txids: string[], turn: MainThreadTurn,
): Promise<MempoolTransactionExtended[]> {
  for (let attempts = 3; attempts > 0; attempts--) {
    const txs: MempoolTransactionExtended[] = [];
    for (const txid of txids) {
      if (!mempool[txid]) { break; }
      txs.push(mempool[txid]);
      if (txs.length % BATCH === 0 && turn.over) { await turn.end(); }
    }
    if (txs.length === txids.length) { return txs; }
    txids = Object.keys(mempool);
  }
  return Object.values(mempool).filter((tx) => tx);
}

class MempoolIntelligence {
  private view: BuiltView | null = null;
  private building: Promise<BuiltView> | null = null;

  /**
   * The view to answer from, rebuilt when the cached one has aged past the
   * budget or the mempool has another size. One rebuild runs at a time and
   * everybody who needs it waits for the same one.
   *
   * With a `txid` a kept view is only used when it agrees with the mempool about
   * whether that transaction is there. `now` is a parameter so tests can advance time
   * without waiting for it.
   *
   * @asyncUnsafe
   */
  private async $view(
    mempool: { [txid: string]: MempoolTransactionExtended },
    now: number,
    txid?: string,
  ): Promise<BuiltView> {
    if (this.building) { await this.building; }
    const view = this.view;
    const reusable = view && now - view.builtAt < FRESHNESS_BUDGET_MS
      && (txid === undefined || view.byTxid.has(txid) === (mempool[txid] !== undefined))
      ? view : null;
    if (reusable && now - reusable.countedAt < COUNT_EVERY_MS) { return reusable; }
    if (!this.building) {
      const txids = Object.keys(mempool);
      // Not a build: others may join a build only because it reads the mempool again.
      if (reusable?.mempoolSize === txids.length) {
        reusable.countedAt = now;
        return reusable;
      }
      this.building = this.$build(mempool, txids, now).finally(() => { this.building = null; });
    }
    return this.building;
  }

  /** @asyncUnsafe */
  private async $build(
    mempool: { [txid: string]: MempoolTransactionExtended },
    txids: string[],
    now: number,
  ): Promise<BuiltView> {
    const turn = new MainThreadTurn();
    await turn.end();
    const txs = await $read(mempool, txids, turn);

    const old = this.view;
    // What has to be built: first what is new, then what shares a cluster with a change.
    const pending = new Map<string, MempoolTransactionExtended>();
    const clusterOf: (ClusterView | undefined)[] = [];
    const membersLeft = new Map<ClusterView, number>();
    for (let i = 0; i < txs.length; i++) {
      const tx = txs[i];
      const held = old?.byTxid.get(tx.txid);
      if (held && held.tx.vsize === miningVsize(tx) && held.tx.feeSats === Math.round(tx.fee)
        && held.tx.weight === Math.round(tx.weight)) {
        clusterOf.push(held.cluster);
        membersLeft.set(held.cluster, (membersLeft.get(held.cluster) ?? 0) + 1);
      } else {
        clusterOf.push(undefined);
        pending.set(tx.txid, tx);
      }
      if (i % BATCH === 0 && turn.over) { await turn.end(); }
    }
    const changed = new Set<ClusterView>();
    for (const cluster of old?.clusters ?? []) {
      if (membersLeft.get(cluster) !== cluster.txCount) { changed.add(cluster); }
    }
    for (const tx of pending.values()) {
      for (const vin of tx.vin ?? []) {
        const parent = old?.byTxid.get(vin?.txid);
        if (parent) { changed.add(parent.cluster); }
      }
    }
    // A parent can arrive after its child, so held transactions are looked at too.
    for (let i = 0; i < txs.length; i++) {
      const cluster = clusterOf[i];
      if (cluster && !changed.has(cluster) && txs[i].vin?.some((vin) => pending.has(vin?.txid))) {
        changed.add(cluster);
      }
      if (i % BATCH === 0 && turn.over) { await turn.end(); }
    }
    for (let i = 0; i < txs.length; i++) {
      const cluster = clusterOf[i];
      if (cluster && changed.has(cluster)) { pending.set(txs[i].txid, txs[i]); }
      if (i % BATCH === 0 && turn.over) { await turn.end(); }
    }

    const built = await $sort(await this.$buildPending(pending, turn), compareClusters, turn);
    const kept = (old?.clusters ?? []).filter((cluster) => !changed.has(cluster));
    const clusters = await $merge([kept, built], compareClusters, turn);
    // Handed on from view to view. Nobody reads the old one by now: whoever
    // asks during a build waits for it.
    const byTxid: BuiltView['byTxid'] = old?.byTxid ?? new Map();
    for (const cluster of changed) {
      for (const txid of cluster.txids) { byTxid.delete(txid); }
      if (turn.over) { await turn.end(); }
    }
    for (const cluster of built) {
      for (const tx of cluster.transactions) { byTxid.set(tx.txid, { cluster, tx }); }
      if (turn.over) { await turn.end(); }
    }
    this.view = { clusters, byTxid, builtAt: now, countedAt: now, mempoolSize: txs.length };
    return this.view;
  }

  /**
   * Splits transactions into their clusters and linearizes each on its own.
   *
   * @asyncSafe
   */
  private async $buildPending(
    pending: Map<string, MempoolTransactionExtended>,
    turn: MainThreadTurn,
  ): Promise<ClusterView[]> {
    const inputs = new Map<string, ClusterInputTx>();
    const children = new Map<string, string[]>();
    for (const [txid, tx] of pending) {
      const input = toClusterInput(txid, tx, pending);
      inputs.set(txid, input);
      for (const parent of input.parents) {
        const siblings = children.get(parent);
        if (siblings) { siblings.push(txid); } else { children.set(parent, [txid]); }
      }
      if (inputs.size % BATCH === 0 && turn.over) { await turn.end(); }
    }
    const clusters: ClusterView[] = [];
    for (const root of pending.keys()) {
      const group: ClusterInputTx[] = [];
      const stack = [root];
      for (let txid = stack.pop(); txid !== undefined; txid = stack.pop()) {
        const input = inputs.get(txid);
        if (!input) { continue; }
        // Each transaction is in one cluster, so it is not needed again.
        inputs.delete(txid);
        group.push(input);
        stack.push(...input.parents, ...children.get(txid) ?? []);
      }
      if (group.length) { clusters.push(...buildClusters(group)); }
      if (turn.over) { await turn.end(); }
    }
    return clusters;
  }

  private freshness(view: BuiltView, now: number): ClusterFreshness {
    const ageMs = Math.max(0, now - view.builtAt);
    return {
      builtAt: new Date(view.builtAt).toISOString(),
      ageMs,
      budgetMs: FRESHNESS_BUDGET_MS,
      withinBudget: ageMs < FRESHNESS_BUDGET_MS,
      mempoolSize: view.mempoolSize,
    };
  }

  /** Drops the cached view, so the next read rebuilds from the mempool. */
  public invalidate(): void {
    this.view = null;
  }

  /**
   * Clusters ordered by what a miner would reach first, then paged.
   *
   * Ordering on the first chunk's fee rate puts the clusters that matter for
   * the next block at the front, which is the order a reader of this page
   * cares about.
   *
   * @asyncUnsafe
   */
  public async listClusters(
    mempool: { [txid: string]: MempoolTransactionExtended },
    offset: number,
    limit: number,
    now: number = Date.now(),
    minTxCount = 1,
  ): Promise<ClusterListResult> {
    const view = await this.$view(mempool, now);
    // Filtering before the total is counted, not after, so `total` describes
    // the set the caller asked for. A total that counted every cluster while
    // the page held only packages would make the paging lie.
    const selected = minTxCount > 1
      ? view.clusters.filter((cluster) => cluster.txCount >= minTxCount)
      : view.clusters;
    return {
      clusters: selected.slice(offset, offset + limit).map((cluster) => ({
        id: cluster.id,
        txCount: cluster.txCount,
        chunkCount: cluster.chunks.length,
        feeSats: cluster.feeSats,
        vsize: cluster.vsize,
        weight: cluster.weight,
        topFeerate: topFeerate(cluster),
      })),
      total: selected.length,
      offset,
      limit,
      freshness: this.freshness(view, now),
    };
  }

  /**
   * One cluster in full, addressed either by its id or by any member txid.
   *
   * Accepting a member txid matters because a reader arrives from a
   * transaction page and does not know the cluster id, and a redirect that
   * guessed would be one more thing to get wrong.
   *
   * @asyncUnsafe
   */
  public async getCluster(
    mempool: { [txid: string]: MempoolTransactionExtended },
    reference: string,
    now: number = Date.now(),
  ): Promise<{ cluster: ClusterView; freshness: ClusterFreshness } | null> {
    const view = await this.$view(mempool, now, reference);
    // The id of a cluster is the txid of one of its members.
    const found = view.byTxid.get(reference);
    if (!found) { return null; }
    return { cluster: found.cluster, freshness: this.freshness(view, now) };
  }

  /**
   * The mempool wide fee rate diagram, alongside the curve a naive
   * per transaction ordering would produce.
   *
   * The naive curve is not concave: sorting a child above its unconfirmed
   * parent produces a sequence no miner could actually build, and drawing it
   * next to the real one is the clearest way to show that.
   *
   * @asyncUnsafe
   */
  public async getDiagram(
    mempool: { [txid: string]: MempoolTransactionExtended },
    now: number = Date.now(),
  ): Promise<DiagramResult> {
    const view = await this.$view(mempool, now);
    view.diagram ??= this.$buildDiagram(view);
    return { ...await view.diagram, freshness: this.freshness(view, now) };
  }

  /** @asyncSafe */
  private async $buildDiagram(view: BuiltView): Promise<Omit<DiagramResult, 'freshness'>> {
    const turn = new MainThreadTurn();
    const runs: ReturnType<typeof mergeChunks>[] = [];
    let txs: ClusterTxView[] = [];
    for (let i = 0; i < view.clusters.length; i += BATCH) {
      const clusters = view.clusters.slice(i, i + BATCH);
      runs.push(mergeChunks(clusters));
      txs = txs.concat(...clusters.map((cluster) => cluster.transactions));
      if (turn.over) { await turn.end(); }
    }
    const merged = await $merge(runs, compareChunks, turn);
    await turn.end();
    // A chunk knows its place in its own cluster, where nearly every one is
    // first. Here it is numbered by its place in the whole mempool.
    const points = feerateDiagram(
      merged.map((entry, index) => ({ ...entry.chunk, index })),
    );
    await turn.end();

    const naiveOrder = await $sort(txs, (a, b) => {
      const left = a.feeSats * b.vsize;
      const right = b.feeSats * a.vsize;
      if (left !== right) { return right - left; }
      return a.txid < b.txid ? -1 : a.txid > b.txid ? 1 : 0;
    }, turn);
    const naivePoints: DiagramPoint[] = [
      { vsize: 0, feeSats: 0, feerate: null, chunkIndex: null },
    ];
    let naiveVsize = 0;
    let naiveFee = 0;
    naiveOrder.forEach((tx, index) => {
      naiveVsize += tx.vsize;
      naiveFee += tx.feeSats;
      naivePoints.push({
        vsize: naiveVsize,
        feeSats: naiveFee,
        feerate: tx.vsize > 0 ? tx.feeSats / tx.vsize : 0,
        chunkIndex: index,
      });
    });

    const last = points[points.length - 1];
    return {
      points: thinDiagram(points),
      naivePoints: thinDiagram(naivePoints),
      chunkCount: merged.length,
      totalVsize: last ? last.vsize : 0,
      totalFeeSats: last ? last.feeSats : 0,
    };
  }

  /**
   * The cluster around one transaction.
   *
   * This is the path a transaction page uses. It goes through the same engine
   * as the list, so the chunk a transaction is reported in is the same chunk
   * the cluster page shows it in.
   *
   * @asyncUnsafe
   */
  public async getPackageFor(
    mempool: { [txid: string]: MempoolTransactionExtended },
    txid: string,
    now: number = Date.now(),
  ): Promise<{ cluster: ClusterView; freshness: ClusterFreshness } | null> {
    return this.getCluster(mempool, txid, now);
  }
}

export default new MempoolIntelligence();
