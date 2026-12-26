/** The public gateway ends a request after 30 seconds. A reader is told before that. */
export const BLOCK_PAGE_BUDGET_MS = 25_000;

export interface BlockPageSource<T> {
  /** The page from one read of the block. Left out where the node cannot do that. */
  whole?: () => Promise<T[]>;
  /** The transactions of the page, for reading each on its own. */
  txids: () => Promise<string[]>;
  transaction: (txid: string) => Promise<T>;
  /** After each transaction read on its own. */
  progress?: (done: number, total: number) => void;
}

/**
 * Whether the node answered but cannot give the block in one piece: an error of
 * its own, a block without its spent outputs, or one too large for one answer.
 * A node that is silent, busy or gone would only get ten more questions.
 */
function canReadSingly(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === undefined || typeof code === 'number' || code === 'ERPC_SIZE';
}

/**
 * One page of a block's transactions: from one read of the block, otherwise one
 * transaction after the other. Stops asking when the reader has left or the time
 * is up. A read of the block that is under way is not lost: the source keeps it
 * for the next attempt.
 *
 * @asyncUnsafe The caller handles rejection.
 */
export async function readBlockPage<T>(source: BlockPageSource<T>, signal?: AbortSignal, budgetMs = BLOCK_PAGE_BUDGET_MS): Promise<T[]> {
  let leave = (): void => undefined;
  let over = false;
  const left = new Promise<never>((_, reject) => { leave = (): void => {
    over = true;
    reject(Object.assign(new Error('Block page timeout or cancellation'), { code: 'ETIMEDOUT' }));
  }; });
  left.catch(() => undefined);
  if (signal?.aborted) { leave(); }
  const timer = setTimeout(leave, budgetMs);
  signal?.addEventListener('abort', leave, { once: true });
  const inTime = <R>(read: () => Promise<R>): Promise<R> => over ? left : Promise.race([read(), left]);
  try {
    if (source.whole) {
      try {
        return await inTime(source.whole);
      } catch (e) {
        if (over || !canReadSingly(e)) { throw e; }
      }
    }
    const txids = await inTime(source.txids);
    const page: T[] = [];
    for (const txid of txids) {
      page.push(await inTime(() => source.transaction(txid)));
      source.progress?.(page.length, txids.length);
    }
    return page;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
  }
}
