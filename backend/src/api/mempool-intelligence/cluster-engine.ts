/**
 * Cluster and chunk linearization for the mempool.
 *
 * A cluster is a connected component of the mempool dependency graph: the set
 * of unconfirmed transactions reachable from one another through spending
 * relationships, in either direction. Bitcoin Core's cluster mempool reasons
 * about mining in exactly these units, because a transaction can only be mined
 * with its unconfirmed ancestors and its fee can only be helped by its
 * descendants.
 *
 * A chunk is the finer unit inside a cluster: the group of transactions a
 * miner takes together, at one shared effective fee rate. Chunks come out of
 * linearization, and their fee rates are non-increasing along the cluster, so
 * plotting cumulative size against cumulative fee gives the concave fee rate
 * diagram this product renders.
 *
 * Everything here is pure. It takes a plain description of the mempool graph
 * and returns plain structures, so the linearization can be asserted directly
 * against fixtures and against a node's own answers without a running node,
 * a database, or a socket.
 *
 * Fees are integer satoshis and sizes are integer virtual bytes. Fee rates are
 * never compared as floating point: every comparison cross-multiplies, so two
 * chunks whose rates differ only past the limit of a double still order
 * deterministically.
 */

/** One transaction as the linearizer needs to see it. */
export interface ClusterInputTx {
  readonly txid: string;
  /** Virtual size in vbytes, as the node's mining code would charge it. */
  readonly vsize: number;
  readonly weight: number;
  /** Absolute fee in satoshis. */
  readonly fee: number;
  /** Txids of this transaction's parents that are themselves unconfirmed. */
  readonly parents: readonly string[];
}

export interface ChunkView {
  /** Position of this chunk in its cluster's linearization, starting at 0. */
  readonly index: number;
  /** Member txids, in an order where every parent precedes its children. */
  readonly txids: readonly string[];
  readonly feeSats: number;
  readonly vsize: number;
  /** Satoshis per vbyte for the chunk as a whole. */
  readonly feerate: number;
}

export interface ClusterTxView {
  readonly txid: string;
  readonly vsize: number;
  readonly weight: number;
  readonly feeSats: number;
  /** fee / vsize for this transaction alone. */
  readonly individualFeerate: number;
  /** The fee rate of the chunk this transaction is mined in. */
  readonly effectiveFeerate: number;
  readonly chunkIndex: number;
  /** Index in the cluster's full linearization, starting at 0. */
  readonly linearIndex: number;
  readonly parents: readonly string[];
  readonly children: readonly string[];
  readonly ancestorCount: number;
  readonly ancestorFeeSats: number;
  readonly ancestorVsize: number;
  readonly descendantCount: number;
  readonly descendantFeeSats: number;
  readonly descendantVsize: number;
}

export interface ClusterView {
  /**
   * Stable identity for the cluster: the lexicographically smallest member
   * txid. It is derived from membership alone, so the same set of
   * transactions always produces the same addressable id, and a URL keeps
   * meaning as long as the cluster itself does.
   */
  readonly id: string;
  readonly txids: readonly string[];
  readonly transactions: readonly ClusterTxView[];
  readonly chunks: readonly ChunkView[];
  readonly feeSats: number;
  readonly vsize: number;
  readonly weight: number;
  readonly txCount: number;
}

/** One point on the cumulative fee rate diagram. */
export interface DiagramPoint {
  readonly vsize: number;
  readonly feeSats: number;
  /** Fee rate of the chunk that ends at this point, null at the origin. */
  readonly feerate: number | null;
  readonly chunkIndex: number | null;
}

/**
 * Compares two fee rates given as fee and size pairs, without dividing.
 *
 * Returns a positive number when the left rate is higher. Division would lose
 * the distinction between rates that differ in the last bits of a double, and
 * a linearization that reorders under rounding is not reproducible against a
 * node.
 */
export function compareFeerate(
  leftFee: number,
  leftSize: number,
  rightFee: number,
  rightSize: number,
): number {
  const left = leftFee * rightSize;
  const right = rightFee * leftSize;
  if (left > right) { return 1; }
  if (left < right) { return -1; }
  return 0;
}

interface Totals {
  count: number;
  feeSats: number;
  vsize: number;
}

interface Node {
  readonly tx: ClusterInputTx;
  readonly parents: string[];
  readonly children: string[];
  /** Both include the transaction itself, and are filled in per cluster. */
  readonly ancestors: Totals;
  readonly descendants: Totals;
}

function add(totals: Totals, tx: ClusterInputTx): void {
  totals.count++;
  totals.feeSats += tx.fee;
  totals.vsize += tx.vsize;
}

/**
 * Looks a node up and refuses to continue when it is missing.
 *
 * Every caller here has already established that the txid is a member, so an
 * absent entry is a defect in this file rather than a condition to paper over.
 * Throwing keeps that defect visible instead of letting undefined leak into a
 * fee total.
 */
function nodeAt(nodes: Map<string, Node>, txid: string): Node {
  const node = nodes.get(txid);
  if (!node) {
    throw new Error('cluster-engine: no node for ' + txid);
  }
  return node;
}

/**
 * Builds the adjacency both ways and drops parent references that point
 * outside the supplied set.
 *
 * A parent that is not in the map is a confirmed transaction or one this
 * process has not seen. Treating it as an edge would invent a member the
 * cluster does not have, so it is discarded rather than guessed at.
 */
function buildNodes(txs: readonly ClusterInputTx[]): Map<string, Node> {
  const nodes = new Map<string, Node>();
  for (const tx of txs) {
    nodes.set(tx.txid, {
      tx,
      parents: [],
      children: [],
      ancestors: { count: 0, feeSats: 0, vsize: 0 },
      descendants: { count: 0, feeSats: 0, vsize: 0 },
    });
  }
  for (const tx of txs) {
    const node = nodeAt(nodes, tx.txid);
    const seen = new Set<string>();
    for (const parent of tx.parents) {
      if (parent === tx.txid || seen.has(parent) || !nodes.has(parent)) { continue; }
      seen.add(parent);
      node.parents.push(parent);
      nodeAt(nodes, parent).children.push(tx.txid);
    }
  }
  for (const node of nodes.values()) {
    node.parents.sort();
    node.children.sort();
  }
  return nodes;
}

/**
 * Splits the graph into connected components, treating edges as undirected.
 *
 * Membership is what makes a cluster, and a child pulls its parents in just as
 * a parent pulls its children in, so the traversal ignores edge direction.
 */
export function findClusters(txs: readonly ClusterInputTx[]): string[][] {
  const nodes = buildNodes(txs);
  const seen = new Set<string>();
  const clusters: string[][] = [];
  // Iterating the sorted txids rather than the input order keeps the output
  // identical for the same mempool no matter what order it was read in.
  const roots = [...nodes.keys()].sort();
  for (const root of roots) {
    if (seen.has(root)) { continue; }
    const members: string[] = [];
    const stack = [root];
    seen.add(root);
    while (stack.length) {
      const txid = stack.pop();
      if (txid === undefined) { break; }
      members.push(txid);
      const node = nodeAt(nodes, txid);
      for (const next of [...node.parents, ...node.children]) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    members.sort();
    clusters.push(members);
  }
  return clusters;
}

/** Ancestors of `txid` within the supplied node map, excluding itself. */
function ancestorsOf(nodes: Map<string, Node>, txid: string): Set<string> {
  const found = new Set<string>();
  const stack = [...nodeAt(nodes, txid).parents];
  while (stack.length) {
    const next = stack.pop();
    if (next === undefined) { break; }
    if (found.has(next)) { continue; }
    found.add(next);
    stack.push(...nodeAt(nodes, next).parents);
  }
  return found;
}

/** A transaction and its ancestors, with totals that are kept in step. */
interface Family {
  readonly txids: Set<string>;
  feeSats: number;
  vsize: number;
}

/** The family of each member, adding up the totals of the nodes on the way. */
function ancestorFamilies(nodes: Map<string, Node>, members: readonly string[]): Map<string, Family> {
  const families = new Map<string, Family>();
  for (const txid of members) {
    const node = nodeAt(nodes, txid);
    const txids = ancestorsOf(nodes, txid).add(txid);
    for (const member of txids) {
      const ancestor = nodeAt(nodes, member);
      add(node.ancestors, ancestor.tx);
      add(ancestor.descendants, node.tx);
    }
    families.set(txid, { txids, feeSats: node.ancestors.feeSats, vsize: node.ancestors.vsize });
  }
  return families;
}

/**
 * Orders a set so that every parent comes before every child.
 *
 * Ties break on txid, so a chunk with several independent members has one
 * order rather than whichever the hash iteration happened to produce.
 */
function topologicalOrder(nodes: Map<string, Node>, members: Set<string>): string[] {
  const remaining = new Set(members);
  const out: string[] = [];
  while (remaining.size) {
    const ready = [...remaining]
      .filter((txid) => nodeAt(nodes, txid).parents.every((p) => !remaining.has(p)))
      .sort();
    if (!ready.length) {
      // A cycle cannot occur in a valid mempool, since a transaction's inputs
      // name transactions that already exist. Emitting the rest in txid order
      // keeps a malformed input from hanging the process.
      out.push(...[...remaining].sort());
      break;
    }
    for (const txid of ready) {
      out.push(txid);
      remaining.delete(txid);
    }
  }
  return out;
}

/**
 * Linearizes one cluster into chunks by repeatedly taking the remaining
 * ancestor set with the highest fee rate.
 *
 * This is the ancestor set algorithm a Bitcoin Core node's mining code has
 * always used to choose what to include, so a chunk here is the group the node
 * would take together, and the resulting chunk fee rates are non-increasing.
 * That property is what makes the fee rate diagram concave, and it is asserted
 * in the tests rather than assumed.
 *
 * Ties are broken by smaller size and then by smallest txid, so the same
 * cluster always linearizes the same way.
 *
 * Uses up `remaining`: a chunk that was taken leaves every other family. It
 * holds all ancestors of its members, so no path to another ancestor is lost.
 */
function linearize(nodes: Map<string, Node>, remaining: Map<string, Family>): ChunkView[] {
  const chunks: ChunkView[] = [];
  while (remaining.size) {
    let best: Family | null = null;
    let bestTxid = '';
    for (const [txid, family] of remaining) {
      if (family.vsize <= 0) { continue; }
      const order = best
        ? compareFeerate(family.feeSats, family.vsize, best.feeSats, best.vsize) : 1;
      const better = !best || order > 0
        || (order === 0 && family.vsize < best.vsize)
        || (order === 0 && family.vsize === best.vsize && txid < bestTxid);
      if (better) { best = family; bestTxid = txid; }
    }
    if (best === null) { break; }
    chunks.push({
      index: chunks.length,
      txids: topologicalOrder(nodes, best.txids),
      feeSats: best.feeSats,
      vsize: best.vsize,
      feerate: best.feeSats / best.vsize,
    });
    for (const txid of best.txids) { remaining.delete(txid); }
    for (const family of remaining.values()) {
      for (const txid of best.txids) {
        if (!family.txids.delete(txid)) { continue; }
        const { tx } = nodeAt(nodes, txid);
        family.feeSats -= tx.fee;
        family.vsize -= tx.vsize;
      }
    }
  }
  return chunks;
}

function buildClusterView(nodes: Map<string, Node>, members: readonly string[]): ClusterView {
  const chunks = linearize(nodes, ancestorFamilies(nodes, members));
  const chunkOfTx = new Map<string, number>();
  const linearIndexOfTx = new Map<string, number>();
  let linear = 0;
  for (const chunk of chunks) {
    for (const txid of chunk.txids) {
      chunkOfTx.set(txid, chunk.index);
      linearIndexOfTx.set(txid, linear++);
    }
  }
  const transactions: ClusterTxView[] = [];
  let feeSats = 0;
  let vsize = 0;
  let weight = 0;
  for (const txid of members) {
    const node = nodeAt(nodes, txid);
    const chunkIndex = chunkOfTx.get(txid) ?? -1;
    transactions.push({
      txid,
      vsize: node.tx.vsize,
      weight: node.tx.weight,
      feeSats: node.tx.fee,
      individualFeerate: node.tx.vsize > 0 ? node.tx.fee / node.tx.vsize : 0,
      effectiveFeerate: chunkIndex >= 0 ? chunks[chunkIndex].feerate : 0,
      chunkIndex,
      linearIndex: linearIndexOfTx.get(txid) ?? -1,
      parents: node.parents,
      children: node.children,
      // Counts include the transaction itself, matching how a node reports
      // `ancestorcount` and `descendantcount` in `getmempoolentry`.
      ancestorCount: node.ancestors.count,
      ancestorFeeSats: node.ancestors.feeSats,
      ancestorVsize: node.ancestors.vsize,
      descendantCount: node.descendants.count,
      descendantFeeSats: node.descendants.feeSats,
      descendantVsize: node.descendants.vsize,
    });
    feeSats += node.tx.fee;
    vsize += node.tx.vsize;
    weight += node.tx.weight;
  }
  transactions.sort((a, b) => a.linearIndex - b.linearIndex);
  return {
    id: [...members].sort()[0],
    txids: [...members].sort(),
    transactions,
    chunks,
    feeSats,
    vsize,
    weight,
    txCount: members.length,
  };
}

/** Builds every cluster in the supplied mempool, fully linearized. */
export function buildClusters(txs: readonly ClusterInputTx[]): ClusterView[] {
  const nodes = buildNodes(txs);
  const clusters: ClusterView[] = [];
  for (const members of findClusters(txs)) {
    clusters.push(buildClusterView(nodes, members));
  }
  return clusters;
}

/**
 * The cumulative fee rate diagram for a set of chunks, already ordered.
 *
 * The first point is the origin so the curve can be drawn without the caller
 * inventing a starting coordinate, and every later point is the end of one
 * chunk. Because chunk fee rates are non-increasing, the curve is concave, and
 * a transaction is worth including exactly while the curve is still climbing
 * faster than the next block's cutoff.
 */
export function feerateDiagram(chunks: readonly ChunkView[]): DiagramPoint[] {
  const points: DiagramPoint[] = [
    { vsize: 0, feeSats: 0, feerate: null, chunkIndex: null },
  ];
  let vsize = 0;
  let feeSats = 0;
  for (const chunk of chunks) {
    vsize += chunk.vsize;
    feeSats += chunk.feeSats;
    points.push({ vsize, feeSats, feerate: chunk.feerate, chunkIndex: chunk.index });
  }
  return points;
}

/** Points at the start of a curve that are never dropped. */
export const DIAGRAM_LEADING_POINTS = 101;
/** The smallest step worth sending, as a fraction of a curve's total. */
const DIAGRAM_STEPS = 500;

/**
 * Drops the points of a curve that are too close together to be seen.
 *
 * A busy mempool draws two curves of about a hundred thousand points, nine
 * megabytes in all, for a chart under a thousand pixels wide. A point is kept
 * once it is a five hundredth of the total size or of the total fee past the
 * last one kept, so no dropped point is further than that from the line, and a
 * curve is never longer than about eleven hundred points.
 *
 * Points are dropped, never moved: every one sent is an exact running total.
 * The leading points all stay, because a reader also lists the first groups
 * one by one, and the last stays so the curve ends at the true total.
 */
export function thinDiagram(points: readonly DiagramPoint[]): DiagramPoint[] {
  const last = points[points.length - 1];
  if (!last) { return []; }
  const vsizeStep = last.vsize / DIAGRAM_STEPS;
  const feeStep = last.feeSats / DIAGRAM_STEPS;
  const kept: DiagramPoint[] = [];
  let previous = points[0];
  points.forEach((point, index) => {
    const far = (vsizeStep > 0 && point.vsize - previous.vsize >= vsizeStep)
      || (feeStep > 0 && point.feeSats - previous.feeSats >= feeStep);
    if (index < DIAGRAM_LEADING_POINTS || index === points.length - 1 || far) {
      kept.push(point);
      previous = point;
    }
  });
  return kept;
}

/** The order of `mergeChunks`: no two chunks of a mempool compare as equal. */
export function compareChunks(
  a: { clusterId: string; chunk: ChunkView },
  b: { clusterId: string; chunk: ChunkView },
): number {
  const order = compareFeerate(
    b.chunk.feeSats, b.chunk.vsize, a.chunk.feeSats, a.chunk.vsize,
  );
  if (order !== 0) { return order; }
  if (a.chunk.vsize !== b.chunk.vsize) { return a.chunk.vsize - b.chunk.vsize; }
  if (a.clusterId !== b.clusterId) { return a.clusterId < b.clusterId ? -1 : 1; }
  return a.chunk.index - b.chunk.index;
}

/**
 * Merges every cluster's chunks into one mempool wide ordering.
 *
 * This is the sequence a miner walks: the highest fee rate chunk anywhere in
 * the mempool, then the next, regardless of which cluster it came from. It is
 * what makes the difference between chunk order and naive per transaction fee
 * rate order visible, which is the whole point of the diagram.
 */
export function mergeChunks(
  clusters: readonly ClusterView[],
): { clusterId: string; chunk: ChunkView }[] {
  const all: { clusterId: string; chunk: ChunkView }[] = [];
  for (const cluster of clusters) {
    for (const chunk of cluster.chunks) {
      all.push({ clusterId: cluster.id, chunk });
    }
  }
  all.sort(compareChunks);
  return all;
}
