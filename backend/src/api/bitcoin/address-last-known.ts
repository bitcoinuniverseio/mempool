import axios from 'axios';
import http from 'http';
import { isFirstPartyEndpoint } from '../capabilities.preflight';
import { addressHistoryProblems, addressSummaryProblems } from './esplora-contract';
import { IEsploraApi } from './esplora-api.interface';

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
export type LastKnownHistory = LastKnownState & { address: string; transactions: IEsploraApi.Transaction[] };

/** A block this backend took from the owned node earlier and still holds. */
export interface KnownBlock {
  height: number; id: string; timestamp: number;
  extras?: { coinbaseAddress?: string | null; coinbaseAddresses?: string[] | null };
}

const GENESIS: Readonly<Record<string, string>> = {
  mainnet: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
  testnet: '000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943',
  testnet4: '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043',
  // Every custom Signet has the same genesis, so without the node none can be told apart.
};
/** Past this age the answer is more likely to mislead than to help. */
const MAX_AGE_SECONDS = 12 * 60 * 60;
/** Blocks tried below the index's header tip, whose history may not be written yet. */
const MAX_DEPTH = 3;
const PROOF_TTL_MS = 5000;
const PAGE = 10;
const MAX_MONEY = 21_000_000 * 100_000_000;
const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const failure = (message: string, code: string): Error => Object.assign(new Error(message), { code });
const disagreement = (): Error => failure('Last known address source disagreement', 'EADDRESSSOURCE');
const behind = (): Error => failure('Last known address source is too far behind', 'EADDRESSBEHIND');

export class LastKnownAddressReader {
  private readonly origin: string;
  // Its own few sockets: a failing live read must not be able to use these up.
  private readonly connection = axios.create({
    httpAgent: new http.Agent({ keepAlive: true, maxSockets: 4, maxTotalSockets: 4 }),
    proxy: false, maxRedirects: 0, maxContentLength: 8 * 1024 * 1024,
    responseType: 'text', transformResponse: [], headers: { 'Cache-Control': 'no-store' },
  });
  private proof: { at: number; block: Promise<KnownBlock> } | null = null;

  constructor(url: string, private readonly network: string, private readonly blocks: () => readonly KnownBlock[],
    private readonly budgetMs = 6000, private readonly now: () => number = Date.now) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' || !isFirstPartyEndpoint(url) || parsed.search || parsed.hash || parsed.pathname !== '/') {
      throw new Error('ADDRESS_FALLBACK_HTTP_URL requires an explicit operated loopback HTTP origin');
    }
    this.origin = parsed.origin;
  }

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
    return this.run(address, caller, `/txs?max_txs=${PAGE}${cursor ? '&after_txid=' + cursor : ''}`, body => {
      if (addressHistoryProblems(body, PAGE).length) { throw disagreement(); }
      const transactions = body as IEsploraApi.Transaction[];
      const amount = (value: unknown): boolean => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_MONEY;
      if (new Set(transactions.map(row => row.txid)).size !== transactions.length || transactions.some(row => row.txid === cursor
        || row.vout.some(output => !amount(output.value)) || row.vin.some(input => input.prevout && !amount(input.prevout.value)))) { throw disagreement(); }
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
      const value = accept(await this.read('/address/' + encodeURIComponent(address) + path, signal, true));
      // A reorganisation during the read would leave rows from two chains.
      if (await this.read('/block-height/' + block.height, signal) !== block.id) { throw disagreement(); }
      const known = this.blocks(), tip = known[known.length - 1];
      if (!known.some(candidate => candidate.height === block.height && candidate.id === block.id)) { throw disagreement(); }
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
    const known = this.blocks(), genesis = GENESIS[this.network];
    if (!genesis || !known.length) { throw failure('No verified chain to compare the address source with', 'EADDRESSBEHIND'); }
    const [indexed, first] = await Promise.all([this.read('/blocks/tip/height', signal), this.read('/block-height/0', signal)]);
    if (!Number.isSafeInteger(indexed) || (indexed as number) < 0 || first !== genesis) { throw disagreement(); }
    const top = Math.min(indexed as number, known[known.length - 1].height);
    for (let height = top; height >= 0 && height > top - MAX_DEPTH; height--) {
      const block = known.find(candidate => candidate.height === height);
      if (!block || this.now() / 1000 - block.timestamp > MAX_AGE_SECONDS) { throw behind(); }
      if (await this.read('/block-height/' + height, signal) !== block.id) { throw disagreement(); }
      if (await this.written(block, signal)) { return block; }
    }
    throw behind();
  }

  /** @asyncUnsafe */
  private async written(block: KnownBlock, signal: AbortSignal): Promise<boolean> {
    const miners = new Set([...(block.extras?.coinbaseAddresses ?? []), block.extras?.coinbaseAddress].filter((value): value is string => !!value));
    for (const miner of [...miners].slice(0, 2)) {
      const rows = await this.read('/address/' + encodeURIComponent(miner) + '/txs/chain?max_txs=25', signal);
      if (!Array.isArray(rows)) { throw disagreement(); }
      if (rows.some(row => row?.vin?.[0]?.is_coinbase === true && row.status?.confirmed === true
        && row.status.block_height === block.height && row.status.block_hash === block.id)) { return true; }
    }
    return false;
  }

  /** @asyncUnsafe */
  private async read(path: string, signal: AbortSignal, asked = false): Promise<unknown> {
    try {
      const { data } = await this.connection.get<string>(this.origin + path, { signal, timeout: this.budgetMs });
      return path.startsWith('/block-height/') ? data.trim() : JSON.parse(data);
    } catch (error) {
      const status = (error as { response?: { status?: number } } | null)?.response?.status;
      // Only the caller's own address or cursor can be the caller's mistake.
      if (asked && status === 400) { throw new Error('Invalid Bitcoin address'); }
      if (asked && status === 422) { throw failure('Unknown address transaction cursor', 'EADDRESSCURSOR'); }
      throw error;
    }
  }
}
