/** Longest stretch of work on the main thread before others get their turn. */
const TURN_MS = 20;

/**
 * Splits work that runs over the whole mempool, so requests, sockets and timers wait for one
 * stretch of it instead of for all of it.
 *
 * Only end a turn where everything others can read is whole. Ask `over` between two pieces of
 * work, not after every item: it reads the clock.
 */
export class MainThreadTurn {
  private startedAt = performance.now();

  get over(): boolean {
    return performance.now() - this.startedAt >= TURN_MS;
  }

  /** @asyncSafe */
  public end(): Promise<void> {
    return new Promise(resolve => {
      setImmediate(() => {
        this.startedAt = performance.now();
        resolve();
      });
    });
  }
}
