import { AddressSourceCheckpoint, verifyAddressSource } from './address-source-checkpoint';
import { HistoryProbe } from './address-history-proof';
import { AddressSummaryReads, HISTORY_READS_AT_ONCE, HISTORY_READ_TURN_MS, INDEX_READ_MAX_MS, NativeIndex, OVERDUE_READS, nativeIndex, nativeIndexSockets } from './address-summary-reads';
import { SharedAddressSource } from './shared-address-source';
import { addressHistoryProblems, addressSummaryProblems, transactionSummaryProblems } from './esplora-contract';
import { IEsploraApi } from './esplora-api.interface';
import { AddressReadDiagnosticOptions, AddressReadFailure, AddressReadPhase, AddressReadTrace, addressReadFailure } from './address-read-diagnostic';

type CheckpointReader = (height: number, hash: (height: number, signal?: AbortSignal) => Promise<unknown>, signal: AbortSignal) => Promise<AddressSourceCheckpoint>;
type BalanceReader = (signal: AbortSignal) => Promise<{ confirmed: number; unconfirmed: number }>;
const hash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const cancelled = (): Error => Object.assign(new Error('Address HTTP timeout or cancellation'), { code: 'ETIMEDOUT' });
const mismatch = (): Error => Object.assign(new Error('Address source disagreement'), { code: 'EADDRESSSOURCE' });
/** A block or a transaction arrived while we were reading. The answer is not used, but nothing is wrong either. */
class MovedDuringRead extends Error {
  readonly code = 'EADDRESSSOURCE';
  constructor() { super('Address source disagreement'); }
}

/** Bound lag using the Core observations already made by the existing proof. */
export function verifyAddressHttpSource(height: number, readHash: (height: number, signal?: AbortSignal) => Promise<unknown>,
  core: { rpc: { call: (method: string, params: unknown[], options: { signal?: AbortSignal }) => Promise<unknown> } }, signal: AbortSignal,
  maximumBehind = 2): Promise<AddressSourceCheckpoint> {
  if (!Number.isSafeInteger(maximumBehind) || maximumBehind < 0) {throw new Error('Invalid address HTTP maximum lag');}
  return verifyAddressSource(height, readHash, { rpc: { call: /** @asyncUnsafe */ async (method: string, params: unknown[], options: { signal?: AbortSignal }) => {
    const value = await core.rpc.call(method, params, options);
    const info = value as { blocks?: number } | null;
    if (method === 'getblockchaininfo' && typeof info?.blocks === 'number' && Number.isSafeInteger(info.blocks) && height < info.blocks - maximumBehind) {throw mismatch();}
    return value;
  } } }, 15000, signal);
}

/** Nobody waited for this source check any more, so it was ended. */
class SourceCheckGivenUp extends Error {}

/** Part of an address's history: both, only what is in blocks, or only what is waiting. */
export type AddressHistoryPart = 'all' | 'chain' | 'mempool';
/** Transactions per page, as the API documentation promises for each call. */
const HISTORY_PAGE: Readonly<Record<AddressHistoryPart, number>> = { all: 10, chain: 25, mempool: 50 };

function historyPath(address: string, part: AddressHistoryPart, cursor: string): string {
  const base = '/address/' + encodeURIComponent(address) + '/txs', size = '?max_txs=' + HISTORY_PAGE[part];
  if (part === 'all') {return base + size + (cursor ? '&after_txid=' + cursor : '');}
  return base + '/' + part + (cursor ? '/' + cursor : '') + size;
}

/** Explicit operated native HTTP reader. No fallback, timer, full-history read or UTXO path. */
export class AddressHttpReader {
  private readonly origin: string;
  private readonly connection: NativeIndex['connection'];
  // Separate connections, so that a slow address holds up neither the source
  // check nor the history of another one.
  private readonly checkpointAgent = nativeIndexSockets(1);
  private readonly historyAgent = nativeIndexSockets(HISTORY_READS_AT_ONCE + OVERDUE_READS);
  private readonly summaries: NativeIndex['summaries'];
  // The index finishes a history page after its reader has gone, as it does a
  // summary, so pages are shared too, with places of their own.
  private readonly histories = new AddressSummaryReads(/** @asyncUnsafe */ async (path, signal) =>
    (await this.connection.get<string>(this.origin + path, { signal, httpAgent: this.historyAgent, timeout: INDEX_READ_MAX_MS })).data,
  HISTORY_READS_AT_ONCE, HISTORY_READ_TURN_MS, 'history');

  // Every read checks the chain before and after itself, two heights each time.
  // Reads at the same time share those checks; see SharedAddressSource.
  private readonly source = new SharedAddressSource();
  private sourceCheck: AbortController | null = null;
  private sourceWaiters = 0;

  constructor(url: string, private readonly verify: CheckpointReader, private readonly budgetMs = 15000,
    private readonly diagnostic: AddressReadDiagnosticOptions = {}) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(parsed.hostname)
      || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
      throw new Error('ADDRESS_HTTP_URL requires an explicit operated loopback HTTP origin');
    }
    this.origin = parsed.origin;
    ({ connection: this.connection, summaries: this.summaries } = nativeIndex(this.origin));
  }

  /** @asyncUnsafe Caller owns the bounded operation and handles rejection. */
  private async read(path: string, signal: AbortSignal): Promise<unknown> {
    if (signal.aborted) {throw new Error('Address HTTP timeout or cancellation');}
    const response = await this.connection.get<string>(this.origin + path, { signal, httpAgent: this.checkpointAgent });
    if (signal.aborted) {throw new Error('Address HTTP timeout or cancellation');}
    if (path.startsWith('/block-height/') && hash(response.data.trim())) {return response.data.trim();}
    return JSON.parse(response.data);
  }

  /** @asyncUnsafe */
  private async readSummary(path: string, signal: AbortSignal, after?: number): Promise<{ value: unknown; answered: number }> {
    const { text, answered } = await this.summaries.read(path, signal, after);
    return { value: JSON.parse(text), answered };
  }

  /** @asyncUnsafe */
  private async checkpoint(signal: AbortSignal): Promise<AddressSourceCheckpoint> {
    const raw = await this.read('/blocks/tip/height', signal);
    if (!Number.isSafeInteger(raw) || (raw as number) < 0) {throw mismatch();}
    return this.verify(raw as number, (height, selectedSignal) => this.read('/block-height/' + height, selectedSignal || signal), signal);
  }

  /** One check for everyone. It ends at its own deadline, or when nobody waits for it any more. @asyncUnsafe */
  private async checkSource(): Promise<AddressSourceCheckpoint> {
    const check = this.sourceCheck = new AbortController();
    const timer = setTimeout(() => check.abort(), 15000);
    timer.unref?.();
    try {
      return await this.checkpoint(check.signal);
    } catch (error) {
      throw check.signal.reason instanceof SourceCheckGivenUp ? check.signal.reason : error;
    } finally {
      clearTimeout(timer);
      if (this.sourceCheck === check) {this.sourceCheck = null;}
    }
  }

  /**
   * The shared check for one reader, who may leave at any time without ending
   * it for the others. With `notBefore` it is one that started after that time,
   * so a block that arrives or is replaced during a read is always noticed.
   * @asyncUnsafe
   */
  private async sharedCheckpoint(signal: AbortSignal, notBefore?: number): Promise<AddressSourceCheckpoint> {
    for (;;) {
      if (signal.aborted) {throw cancelled();}
      let leave = (): void => undefined;
      const gone = new Promise<never>((_, reject) => {
        leave = (): void => reject(cancelled());
        signal.addEventListener('abort', leave, { once: true });
      });
      this.sourceWaiters++;
      try {
        return await Promise.race([this.source.verify(null, () => this.checkSource(), notBefore), gone]);
      } catch (error) {
        // Joined a check that its last reader had just given up: ask again.
        if (!(error instanceof SourceCheckGivenUp)) {throw error;}
      } finally {
        signal.removeEventListener('abort', leave);
        if (--this.sourceWaiters === 0) {this.sourceCheck?.abort(new SourceCheckGivenUp());}
      }
    }
  }

  private async run<T>(read: (signal: AbortSignal, checkpoint: AddressSourceCheckpoint, phase: (value: AddressReadPhase) => void) => Promise<T>, caller?: AbortSignal,
    trace?: AddressReadTrace): Promise<T> {
    const controller = new AbortController();
    let cancellation: AddressReadFailure | null = null;
    const cancel = (): void => { cancellation ??= 'caller-cancelled'; controller.abort(); };
    if (caller?.aborted) {cancel();} else {caller?.addEventListener('abort', cancel, { once: true });}
    const timer = setTimeout(() => { cancellation ??= 'operation-deadline'; controller.abort(); }, this.budgetMs);
    const aborted = new Promise<never>((_, reject) => {
      const fail = (): void => reject(Object.assign(new Error('Address HTTP timeout or cancellation'), { code: 'ETIMEDOUT' }));
      if (controller.signal.aborted) {fail();} else {controller.signal.addEventListener('abort', fail, { once: true });}
    });
    try {
      const checkedRead = async (): Promise<T> => {
        if (controller.signal.aborted) {throw new Error('Address HTTP timeout or cancellation');}
        trace?.mark('checkpoint-before');
        const before = await this.sharedCheckpoint(controller.signal);
        const value = await read(controller.signal, before, phase => trace?.mark(phase));
        trace?.mark('checkpoint-after');
        const after = await this.sharedCheckpoint(controller.signal, Date.now());
        if (controller.signal.aborted || ['network', 'genesisHash', 'signetChallenge'].some(key => before[key] !== after[key])) {throw mismatch();}
        if (after.blockHeight > before.blockHeight) {throw new MovedDuringRead();}
        if (after.blockHeight !== before.blockHeight || after.blockHash !== before.blockHash) {throw mismatch();}
        return value;
      };
      // Once more, with every check from the start and within the same deadline.
      // Whoever still disagrees then is refused as before.
      return await Promise.race([aborted, Promise.resolve().then(checkedRead).catch(/** @asyncUnsafe */ error => {
        if (!(error instanceof MovedDuringRead) || controller.signal.aborted) {throw error;}
        return checkedRead();
      })]);
    } catch (error) {
      trace?.failure(cancellation ?? addressReadFailure(error));
      throw error;
    } finally {
      trace?.close();
      clearTimeout(timer); caller?.removeEventListener('abort', cancel); controller.abort();
    }
  }

  summary(address: string, balance: BalanceReader, signal?: AbortSignal,
    validate?: (signal: AbortSignal) => Promise<void>): Promise<IEsploraApi.Address> {
    const trace = new AddressReadTrace(this.budgetMs, this.diagnostic.report ?? (/** @asyncUnsafe The trace handles reporter rejection. */ async (record): Promise<void> => {
      // Reuse the existing private logger; no eager producer/provider import.
      const { default: logger } = await import('../../logger');
      logger.warn(JSON.stringify(record), 'address-read');
    }), this.diagnostic.now);
    return this.run(/** @asyncUnsafe */ async (active, _checkpoint, phase) => {
      const path = '/address/' + encodeURIComponent(address);
      if (validate) { phase('address-validation'); await validate(active); }
      phase('balance-first');
      let observed = await balance(active);
      phase('http-summary-first');
      // The repeat must be asked for after this answer, never shared with it.
      const { value: first, answered } = await this.readSummary(path, active);
      const checked = (candidate: unknown): IEsploraApi.Address => {
        if (addressSummaryProblems(candidate, address).length) {throw mismatch();}
        const value = candidate as IEsploraApi.Address;
        if (value.chain_stats.funded_txo_count < value.chain_stats.spent_txo_count
          || value.chain_stats.funded_txo_sum < value.chain_stats.spent_txo_sum) {throw mismatch();}
        return value;
      };
      const value = checked(first);
      for (let round = 0; round < 2; round++) {
        if (!Number.isSafeInteger(observed?.confirmed) || observed.confirmed < 0 || !Number.isSafeInteger(observed?.unconfirmed)
          || BigInt(value.chain_stats.funded_txo_sum) - BigInt(value.chain_stats.spent_txo_sum) !== BigInt(observed.confirmed)
          || BigInt(value.mempool_stats.funded_txo_sum) - BigInt(value.mempool_stats.spent_txo_sum) !== BigInt(observed.unconfirmed)) {throw mismatch();}
        if (round === 0) {
          phase('http-summary-repeat');
          if (JSON.stringify(checked((await this.readSummary(path, active, answered)).value)) !== JSON.stringify(first)) {throw new MovedDuringRead();}
          phase('balance-repeat');
          observed = await balance(active);
        }
      }
      return { ...value, electrum: true };
    }, signal, trace);
  }

  /**
   * Compact rows hold confirmed transactions only, and never need the node: an
   * electrs in light mode asks it for every whole transaction. The caller has
   * already tied the block at this height to its hash. @asyncUnsafe
   */
  async hasConfirmed(probe: HistoryProbe, signal: AbortSignal): Promise<boolean> {
    const rows = await this.read('/address/' + encodeURIComponent(probe.address) + '/txs/summary?max_txs=50', signal);
    if (transactionSummaryProblems(rows).length) {throw mismatch();}
    return (rows as { txid: string; height: number }[]).some(row => row.txid === probe.txid && row.height === probe.height);
  }

  history(address: string, cursor: string, signal?: AbortSignal, validate?: (signal: AbortSignal) => Promise<void>,
    part: AddressHistoryPart = 'all'): Promise<IEsploraApi.Transaction[]> {
    if (cursor && (!hash(cursor) || part === 'mempool')) {return Promise.reject(new Error('Invalid address transaction cursor'));}
    const path = historyPath(address, part, cursor);
    return this.run(/** @asyncUnsafe */ async (active, checkpoint) => {
      if (validate) {await validate(active);}
      // The repeat must be asked for after this answer, never shared with it.
      const { text, answered } = await this.histories.read(path, active), first = JSON.parse(text) as unknown;
      const checked = (candidate: unknown): IEsploraApi.Transaction[] => {
        if (addressHistoryProblems(candidate, HISTORY_PAGE[part]).length) {throw mismatch();}
        const rows = candidate as IEsploraApi.Transaction[];
        if (new Set(rows.map(row => row.txid)).size !== rows.length || rows.some(row => row.txid === cursor
          || part !== 'all' && row.status.confirmed !== (part === 'chain')
          || row.status.confirmed && !Number.isSafeInteger(row.status.block_height)
          || !Number.isSafeInteger(row.fee) || row.fee < 0 || !Number.isSafeInteger(row.weight) || row.weight < 1
          || row.vout.some(output => !Number.isSafeInteger(output.value) || output.value < 0 || output.value > 21000000 * 100000000)
          || row.vin.some(input => input.prevout && (!Number.isSafeInteger(input.prevout.value) || input.prevout.value < 0 || input.prevout.value > 21000000 * 100000000)))) {throw mismatch();}
        for (let index = 1; index < rows.length; index++) {
          const previous = rows[index - 1].status, current = rows[index].status;
          if (previous.confirmed && (!current.confirmed || (current.block_height ?? Infinity) > (previous.block_height ?? -Infinity))) {throw mismatch();}
        }
        return rows;
      };
      const rows = checked(first);
      // A sound page that holds a block above the one just checked: that block is newer than the check.
      if (rows.some(row => row.status.confirmed && (row.status.block_height ?? Infinity) > checkpoint.blockHeight)) {throw new MovedDuringRead();}
      if (JSON.stringify(checked(JSON.parse((await this.histories.read(path, active, answered)).text))) !== JSON.stringify(first)) {throw new MovedDuringRead();}
      return rows;
    }, signal);
  }
}
