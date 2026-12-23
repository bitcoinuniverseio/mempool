/**
 * How far the address index has really written address history.
 *
 * electrs (v3.3.0, new_index/schema.rs `Indexer::update`) takes over the new
 * block headers first, then fetches the blocks, then writes their history. Its
 * tip height and hash come from the headers, so while the node stalls they can
 * name a block whose payments are still missing from every address.
 *
 * Blocks are written in order and each batch in one write. So one transaction of
 * a block, found by the index under one of its own addresses at that height,
 * proves the history up to and including that block. It says nothing about
 * later blocks, and a failed read proves nothing at all.
 */
export interface HistoryPoint { height: number; blockHash: string }
export interface HistoryProbe extends HistoryPoint { txid: string; address: string; scriptPubKey: string }

/** True when the index lists the confirmed transaction there, false when it does not. Throws when it cannot say. */
export type HistoryLookup = (probe: HistoryProbe, signal: AbortSignal) => Promise<boolean>;
type Core = (method: string, params: unknown[]) => Promise<any>;

/** Blocks looked at below the header tip before giving up. */
const MAX_DEPTH = 3;
/** Transactions tried in one block. A busy address can be refused by the index. */
const MAX_PROBES = 4;
const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

export class AddressHistoryProof {
  private proven: HistoryPoint | null = null;

  /**
   * The newest block at or below `tip` with proven history, or null when none is
   * proven. `tip` must already be verified against the active chain.
   * @asyncUnsafe
   */
  async prove(tip: HistoryPoint, core: Core, lookup: HistoryLookup, signal: AbortSignal): Promise<HistoryPoint | null> {
    const known = this.proven && await this.stillActive(this.proven, tip, core) ? this.proven : null;
    if (!known) { this.proven = null; }
    let point: HistoryPoint | null = tip;
    for (let depth = 0; point && depth < MAX_DEPTH && !signal.aborted; depth++) {
      if (known && point.height <= known.height) { return known; }
      const block = await core('getblock', [point.blockHash, 1]);
      if (block?.hash !== point.blockHash || block.height !== point.height || !Array.isArray(block.tx) || !block.tx.every(isHash)) { return known; }
      if (await this.written(point, block.tx, core, lookup, signal)) {
        this.proven = { ...point };
        return this.proven;
      }
      point = isHash(block.previousblockhash) ? { height: point.height - 1, blockHash: block.previousblockhash } : null;
    }
    return known;
  }

  /** @asyncUnsafe */
  private async stillActive(point: HistoryPoint, tip: HistoryPoint, core: Core): Promise<boolean> {
    if (point.height > tip.height) { return false; }
    return point.height === tip.height ? point.blockHash === tip.blockHash : await core('getblockhash', [point.height]) === point.blockHash;
  }

  /** @asyncUnsafe */
  private async written(point: HistoryPoint, txids: string[], core: Core, lookup: HistoryLookup, signal: AbortSignal): Promise<boolean> {
    // The last transactions rarely pay an address as busy as a mining pool's.
    const picks = [...new Set([txids[txids.length - 1], txids[txids.length >> 1], txids[txids.length >> 2], txids[0]])].slice(0, MAX_PROBES);
    for (const txid of picks) {
      if (signal.aborted) { return false; }
      const tx = await core('getrawtransaction', [txid, true, point.blockHash]);
      if (tx?.txid !== txid || tx.blockhash !== point.blockHash || !Array.isArray(tx.vout)) { continue; }
      const script = tx.vout.map((output: any) => output?.scriptPubKey)
        .find((candidate: any) => typeof candidate?.address === 'string' && /^(?:[0-9a-f]{2})+$/.test(candidate.hex));
      if (!script) { continue; }
      try {
        return await lookup({ ...point, txid, address: script.address, scriptPubKey: script.hex }, signal);
      } catch {
        // This address could not be read. That is not an answer, so try another.
      }
    }
    return false;
  }
}
