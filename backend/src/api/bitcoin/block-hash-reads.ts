import { ConfirmedReads, LIVE_HEAD_START_MS, liveOrProven } from './confirmed-reads';

/** Node reads that may wait at the same time before the index is asked first. */
export const MAX_WAITING_HEIGHTS = 8;

/**
 * The hash at a height, from the node or else proven by the index.
 *
 * A node that hangs keeps every request it was sent for as long as its time
 * limit allows. Readers of one height therefore share one read, and once
 * several heights are waiting the node is only asked for what the index cannot
 * prove. Nothing is kept: a finished read is never used again.
 */
export class BlockHashReads {
  private readonly waiting = new Map<number, { since: number; read: Promise<string> }>();

  constructor(private readonly live: (height: number) => Promise<string>, private readonly isMissing: (error: unknown) => boolean,
    private readonly now: () => number = Date.now) { }

  /** @asyncUnsafe */
  async read(height: number, index: ConfirmedReads | null): Promise<{ value: string; proven: boolean }> {
    if (index && !this.waiting.has(height) && this.waiting.size >= MAX_WAITING_HEIGHTS) {
      try {
        return { value: await index.blockHash(height), proven: true };
      } catch {
        // Not provable, for example a block newer than ours: only the node can tell.
      }
    }
    const { since, read } = this.waiting.get(height) ?? this.start(height);
    return liveOrProven(() => read, index && (() => index.blockHash(height)), this.isMissing,
      Math.max(0, LIVE_HEAD_START_MS - (this.now() - since)));
  }

  private start(height: number): { since: number; read: Promise<string> } {
    const entry = { since: this.now(), read: Promise.resolve().then(() => this.live(height)) };
    this.waiting.set(height, entry);
    const done = (): void => { this.waiting.delete(height); };
    entry.read.then(done, done);
    return entry;
  }
}
