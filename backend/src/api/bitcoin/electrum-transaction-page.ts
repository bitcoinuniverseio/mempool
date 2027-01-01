/**
 * Pending first, then the newest block. Electrum servers mark a pending transaction with
 * height 0, or -1 when one of its parents is pending too.
 */
export function newestFirst(a: Readonly<{ height: number }>, b: Readonly<{ height: number }>): number {
  const rank = (height: number): number => height > 0 ? height : Number.MAX_SAFE_INTEGER;
  return rank(b.height) - rank(a.height);
}

/** @asyncUnsafe The caller owns request-level error handling. */
export async function fetchElectrumTransactionPage<T>(
  history: readonly Readonly<{ tx_hash: string }>[],
  startingIndex: number,
  endIndex: number,
  fetchTransaction: (txid: string) => Promise<T>,
  setProgress: (progress: number) => void,
): Promise<T[]> {
  const page = history.slice(startingIndex, endIndex);
  if (page.length === 0) {
    setProgress(100);
    return [];
  }

  let completed = 0;
  return Promise.all(page.map(
    /** @asyncUnsafe The request-level caller handles transaction failures. */
    async ({ tx_hash }) => {
    const transaction = await fetchTransaction(tx_hash);
    completed += 1;
    setProgress(completed / page.length * 100);
    return transaction;
    },
  ));
}
