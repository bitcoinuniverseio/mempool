/** A group is closed once it holds more than this many vbytes, as Electrum servers do. */
const GROUP_VSIZE = 50_000;
/** Rates are grouped by a thousandth of a sat/vB, so that a full mempool needs no sort of every transaction. */
const STEPS = 1000;

/** Waiting vbytes by fee rate, highest first: [lowest rate of the group, vbytes in it]. */
export function feeHistogram(transactions: Iterable<{ feePerVsize: number; vsize: number }>): [number, number][] {
  const byRate = new Map<number, number>();
  for (const { feePerVsize, vsize } of transactions) {
    if (!Number.isFinite(feePerVsize) || feePerVsize < 0 || !(vsize > 0)) {continue;}
    const step = Math.floor(feePerVsize * STEPS + 1e-6);
    byRate.set(step, (byRate.get(step) ?? 0) + vsize);
  }
  const groups: [number, number][] = [];
  let held = 0, last = 0;
  // Numbers in a typed array sort without a call per comparison: several times faster on a full mempool.
  const steps = Float64Array.from(byRate.keys()).sort();
  for (let i = steps.length - 1; i >= 0; i--) {
    held += byRate.get(steps[i]) ?? 0; last = steps[i] / STEPS;
    if (held > GROUP_VSIZE) {groups.push([last, Math.round(held)]); held = 0;}
  }
  if (held > 0) {groups.push([last, Math.round(held)]);}
  return groups;
}

/** Counts once per state of the mempool, however often it is asked. */
export class FeeHistogramCache {
  private at: number | null = null;
  private value: [number, number][] = [];

  /** Empty while the mempool is still loading: half a list would look like low demand. */
  get(source: { isInSync(): boolean; getLastMempoolUpdateAt(): number | null; getMempool(): Record<string, { feePerVsize: number; vsize: number }> }): [number, number][] {
    const at = source.getLastMempoolUpdateAt();
    if (!source.isInSync() || at === null) {return [];}
    if (at !== this.at) {
      const pool = source.getMempool();
      this.value = feeHistogram((function* (): Generator<{ feePerVsize: number; vsize: number }> { for (const txid in pool) {yield pool[txid];} })());
      this.at = at;
    }
    return this.value;
  }
}
