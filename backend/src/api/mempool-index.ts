/**
 * Which transactions the mempool holds, in the order they arrived.
 *
 * The pool itself is one object with a property per transaction. Listing or counting the
 * properties of an object that size, or looking up a txid that was just parsed, costs the main
 * thread tens of milliseconds each time, and a poll did that seven times. This answers the
 * questions of a poll (how many, which are new, which are gone) without either.
 */
export class MempoolIndex {
  /** Only grows between two compactions, so places stay in order of arrival. */
  private places = new Map<string, number>();
  private txids: (string | undefined)[] = [];
  /** Snapshot in which the transaction at this place was last listed. */
  private listedIn = new Uint32Array(1024);
  private snapshot = 0;

  get size(): number {
    return this.places.size;
  }

  public add(txid: string): void {
    if (this.places.has(txid)) {
      return;
    }
    const place = this.txids.length;
    if (place === this.listedIn.length) {
      const larger = new Uint32Array(place * 2);
      larger.set(this.listedIn);
      this.listedIn = larger;
    }
    // A place may have been used before a compaction.
    this.listedIn[place] = 0;
    this.txids.push(txid);
    this.places.set(txid, place);
  }

  public delete(txid: string): void {
    const place = this.places.get(txid);
    if (place !== undefined) {
      this.places.delete(txid);
      this.txids[place] = undefined;
    }
  }

  public rebuild(txids: string[]): void {
    this.places.clear();
    this.txids = [];
    for (const txid of txids) {
      this.add(txid);
    }
  }

  /** Call before the txids of a new snapshot are listed. */
  public beginSnapshot(): void {
    if (this.txids.length > 2 * this.places.size + 1024) {
      this.rebuild(this.txids.filter((txid): txid is string => txid !== undefined));
    }
    this.snapshot++;
  }

  /** Notes that the current snapshot has this transaction. False when it is not held. */
  public list(txid: string): boolean {
    const place = this.places.get(txid);
    if (place === undefined) {
      return false;
    }
    this.listedIn[place] = this.snapshot;
    return true;
  }

  /** Held transactions the current snapshot did not have, in order of arrival. */
  public unlisted(): string[] {
    const found: string[] = [];
    for (let place = 0; place < this.txids.length; place++) {
      if (this.listedIn[place] !== this.snapshot) {
        const txid = this.txids[place];
        if (txid !== undefined) {
          found.push(txid);
        }
      }
    }
    return found;
  }
}
