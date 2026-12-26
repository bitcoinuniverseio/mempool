import { addressSummaryProblems, transactionSummaryProblems } from './esplora-contract';
import { IEsploraApi } from './esplora-api.interface';
import { HeldBlock, OperatedIndex, behind, disagrees } from './operated-index';

/**
 * An address as an operated index last recorded it, for when the live address
 * read is down.
 *
 * It needs neither the node nor the Electrum connection, and nothing about fees.
 * What it can say is therefore limited, and every answer carries the limits: the
 * block its history is complete to, that unconfirmed activity is partial, and
 * that nothing in it may be treated as spendable. It is never a payment proof.
 */
export interface LastKnownState {
  /** Confirmed history is complete up to and including this block. */
  asOf: { heightAtomic: string; blockHash: string; blockTime: number };
  /** The newest block this backend holds. The chain itself may be further on. */
  knownTip: { heightAtomic: string; blockHash: string };
  behindKnownTip: number;
  /** The index stops following the mempool while its node is unreachable. */
  unconfirmed: 'partial';
  spendable: false;
  observedAt: string;
}
export type LastKnownAddress = LastKnownState & Pick<IEsploraApi.Address, 'address' | 'chain_stats' | 'mempool_stats'>;
export type LastKnownHistory = LastKnownState & { address: string; transactions: LastKnownTransaction[] };
/**
 * What the index itself stores about a confirmed transaction of the address.
 * Whole transactions are not among it: a light mode electrs has to ask the node
 * for those, and that is what is down. `value` is the change to the address in
 * satoshis, negative when it paid more than it received.
 */
export interface LastKnownTransaction { txid: string; value: number; height: number; time: number }

export interface KnownBlock extends HeldBlock {
  timestamp: number;
  extras?: { coinbaseAddress?: string | null; coinbaseAddresses?: string[] | null };
}

/** Past this age the answer is more likely to mislead than to help. */
const MAX_AGE_SECONDS = 12 * 60 * 60;
/** Blocks tried below the index's header tip, whose history may not be written yet. */
const MAX_DEPTH = 3;
const PROOF_TTL_MS = 5000;
/** How long a block counts as written without reading its miner's history again. */
const WRITTEN_TTL_MS = 10 * 60_000;
/**
 * A cold history read took 2.3 seconds on the live index, and an answer can
 * need several of them. The page waits 15 seconds.
 */
const BUDGET_MS = 12_000;
const HISTORY_READ_MS = 8000;
const PAGE = 10;
const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const failure = (message: string, code: string): Error => Object.assign(new Error(message), { code });
const disagreement = (): Error => disagrees('Last known address source disagreement');

export class LastKnownAddressReader {
  private proof: { at: number; block: Promise<KnownBlock> } | null = null;
  private lastWritten: { id: string; at: number } | null = null;

  constructor(private readonly index: OperatedIndex<KnownBlock>, private readonly budgetMs = BUDGET_MS, private readonly now: () => number = Date.now) { }

  /** @asyncUnsafe */
  summary(address: string, caller?: AbortSignal): Promise<LastKnownAddress> {
    return this.run(address, caller, '', body => {
      if (addressSummaryProblems(body, address).length) { throw disagreement(); }
      const { chain_stats, mempool_stats } = body as IEsploraApi.Address;
      if (chain_stats.funded_txo_count < chain_stats.spent_txo_count || chain_stats.funded_txo_sum < chain_stats.spent_txo_sum) { throw disagreement(); }
      return { address, chain_stats, mempool_stats };
    });
  }

  /** @asyncUnsafe */
  history(address: string, cursor: string, caller?: AbortSignal): Promise<LastKnownHistory> {
    if (cursor && !isHash(cursor)) { return Promise.reject(failure('Unknown address transaction cursor', 'EADDRESSCURSOR')); }
    return this.run(address, caller, `/txs/summary${cursor ? '/' + cursor : ''}?max_txs=${PAGE}`, body => {
      if (transactionSummaryProblems(body).length) { throw disagreement(); }
      const transactions = (body as LastKnownTransaction[]).map(({ txid, value, height, time }) => ({ txid, value, height, time }));
      if (transactions.length > PAGE || new Set(transactions.map(row => row.txid)).size !== transactions.length
        || transactions.some((row, position) => row.txid === cursor || position > 0 && row.height > transactions[position - 1].height)) { throw disagreement(); }
      return { address, transactions };
    });
  }

  /** @asyncUnsafe */
  private async run<T extends object>(address: string, caller: AbortSignal | undefined, path: string, accept: (body: unknown) => T): Promise<LastKnownState & T> {
    const controller = new AbortController(), signal = controller.signal;
    const cancel = (): void => controller.abort();
    const timer = setTimeout(cancel, this.budgetMs);
    if (caller?.aborted) { cancel(); } else { caller?.addEventListener('abort', cancel, { once: true }); }
    try {
      // The proof comes first: what is read afterwards holds at least that much.
      const block = await this.proven();
      if (signal.aborted) { throw new Error('cancelled'); }
      const value = accept(await this.asked('/address/' + encodeURIComponent(address) + path, signal));
      // A reorganisation during the read would leave rows from two chains.
      if (!await this.index.stillHolds(block, signal)) { throw disagreement(); }
      const known = this.index.blocks(), tip = known[known.length - 1];
      return {
        asOf: { heightAtomic: String(block.height), blockHash: block.id, blockTime: block.timestamp },
        knownTip: { heightAtomic: String(tip.height), blockHash: tip.id },
        behindKnownTip: Math.max(0, tip.height - block.height),
        unconfirmed: 'partial', spendable: false, observedAt: new Date(this.now()).toISOString(),
        ...value,
      };
    } catch (error) {
      if (signal.aborted) { throw failure('Last known address read timeout or cancellation', 'ETIMEDOUT'); }
      throw error;
    } finally {
      clearTimeout(timer);
      caller?.removeEventListener('abort', cancel);
    }
  }

  /** Concurrent readers share one proof, bounded on its own so that no caller can cancel it for the others. */
  private proven(): Promise<KnownBlock> {
    if (!this.proof || this.now() - this.proof.at > PROOF_TTL_MS) {
      const entry = { at: this.now(), block: this.prove(AbortSignal.timeout(this.budgetMs)) };
      this.proof = entry;
      entry.block.catch(() => { if (this.proof === entry) { this.proof = null; } });
    }
    return this.proof.block;
  }

  /**
   * The newest block, among those the backend already holds, up to which the
   * index has written address history. See electrs v3.3.0 `Indexer::update`: it
   * takes over headers first and writes history afterwards, in block order. So
   * finding a block's own coinbase in its miner's history proves everything up
   * to that block, while the index's tip height alone proves nothing.
   * @asyncUnsafe
   */
  private async prove(signal: AbortSignal): Promise<KnownBlock> {
    const top = await this.index.anchor(), known = this.index.blocks();
    for (let height = top.height; height >= 0 && height > top.height - MAX_DEPTH; height--) {
      const block = known.find(candidate => candidate.height === height);
      if (!block || this.now() / 1000 - block.timestamp > MAX_AGE_SECONDS) { throw behind('Last known address source is too old'); }
      if (await this.index.text('/block-height/' + height, signal) !== block.id) { throw disagreement(); }
      // History that was written stays written, and the line above has just compared the block again.
      if (this.lastWritten?.id === block.id && this.now() - this.lastWritten.at < WRITTEN_TTL_MS) { return block; }
      if (await this.written(block, signal)) { this.lastWritten = { id: block.id, at: this.now() }; return block; }
    }
    throw behind('Address history is not written near the tip');
  }

  /** @asyncUnsafe */
  private async written(block: KnownBlock, signal: AbortSignal): Promise<boolean> {
    const miners = new Set([...(block.extras?.coinbaseAddresses ?? []), block.extras?.coinbaseAddress].filter((value): value is string => !!value));
    for (const miner of [...miners].slice(0, 2)) {
      const rows = await this.index.json('/address/' + encodeURIComponent(miner) + '/txs/summary?max_txs=50', signal, HISTORY_READ_MS);
      if (transactionSummaryProblems(rows).length) { throw disagreement(); }
      // First in its block, so it is the coinbase. The caller compared the index's block at this height with ours.
      if (rows.some((row: { height: number; tx_position?: number }) => row.height === block.height && row.tx_position === 0)) { return true; }
    }
    return false;
  }

  /** @asyncUnsafe */
  private async asked(path: string, signal: AbortSignal): Promise<unknown> {
    try {
      return await this.index.json(path, signal, HISTORY_READ_MS);
    } catch (error) {
      const status = (error as { response?: { status?: number } } | null)?.response?.status;
      if (status === 400) { throw new Error('Invalid Bitcoin address'); }
      if (status === 422) { throw failure('Unknown address transaction cursor', 'EADDRESSCURSOR'); }
      throw error;
    }
  }
}
