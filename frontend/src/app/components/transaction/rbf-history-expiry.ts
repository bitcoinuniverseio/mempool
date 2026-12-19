/**
 * The backend drops a mined transaction from RBF history 24 hours after it is
 * mined (rbf-cache.ts evict). A transaction confirmed longer ago than that,
 * plus a margin, has no history left to read, so the page skips the request.
 */
export function rbfHistoryExpired(
  tx: { status?: { confirmed?: boolean; block_time?: number } } | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  const blockTime = tx?.status?.confirmed ? tx.status.block_time : undefined;
  return typeof blockTime === 'number' && blockTime > 0 && nowMs / 1000 - blockTime > 26 * 3600;
}
