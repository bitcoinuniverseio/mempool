import { AsyncLocalStorage } from 'async_hooks';

/**
 * Marks the calls to the node that the main update loop waits for.
 *
 * On 2026-12-29 `getblockhash` was answered in under a millisecond but had
 * waited 35 to 58 s for a connection, behind transaction reads of pages and
 * indexes. The loop asks one thing after another, so each call paid that again,
 * and a new block and the fees took minutes. The mark follows the awaited calls,
 * so no caller has to pass it on.
 */
const tipWork = new AsyncLocalStorage<boolean>();

export const withTipPriority = <T>(run: () => T): T => tipWork.run(true, run);

/** For work the loop starts but does not wait for, which would inherit the mark. */
export const withoutTipPriority = <T>(run: () => T): T => tipWork.run(false, run);

export const hasTipPriority = (): boolean => tipWork.getStore() === true;

/**
 * Hands out the connections of one pool. Marked calls go first. A pool that
 * the loop uses keeps one of four or more connections for them, so slow reads
 * can never hold all. A pool without the loop must not: it would only lose one.
 * The total stays the limit of the pool.
 */
export class RpcSlots {
  private readonly first: (() => void)[] = [];
  private readonly rest: (() => void)[] = [];
  private readonly restLimit: number;
  private active = 0;
  private activeRest = 0;

  constructor(private readonly limit: number, keepOneForTip: boolean) {
    this.restLimit = keepOneForTip && limit >= 4 ? limit - 1 : limit;
  }

  /** Calls `start` once a connection is free. The returned function gives it back, or leaves the queue. */
  public acquire(priority: boolean, start: () => void): () => void {
    const queue = priority ? this.first : this.rest;
    let state: 'waiting' | 'active' | 'done' = 'waiting';
    const begin = (): void => {
      state = 'active';
      this.active++;
      if (!priority) { this.activeRest++; }
      start();
    };
    queue.push(begin);
    this.next();
    return () => {
      if (state === 'waiting') {
        queue.splice(queue.indexOf(begin), 1);
      } else if (state === 'active') {
        this.active--;
        if (!priority) { this.activeRest--; }
      }
      const freed = state === 'active';
      state = 'done';
      if (freed) { this.next(); }
    };
  }

  private next(): void {
    while (this.active < this.limit) {
      const begin = this.first.shift() ?? (this.activeRest < this.restLimit ? this.rest.shift() : undefined);
      if (!begin) { return; }
      begin();
    }
  }
}
