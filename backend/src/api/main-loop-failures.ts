/** Failed runs in a row before they count as more than a hiccup. */
export const MAIN_LOOP_FAILURE_LIMIT = 5;

/**
 * Whether failed runs of the main loop make the mempool unusable.
 *
 * Runs are repeated every second, so counting alone gave up a complete mempool
 * after five seconds without an answer from the node. That took the fees away
 * three times in 24 hours, twice while the last read was still current. A read
 * stays as good as its age says, so its age decides.
 */
export function failuresLoseSync(failures: number, lastMempoolUpdateAt: number | null, now: number, maxAgeMs: number): boolean {
  if (failures < MAIN_LOOP_FAILURE_LIMIT) { return false; }
  const age = lastMempoolUpdateAt === null ? Infinity : now - lastMempoolUpdateAt;
  return age < 0 || age >= maxAgeMs;
}
