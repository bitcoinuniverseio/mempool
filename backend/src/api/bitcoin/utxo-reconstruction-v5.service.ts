import { IEsploraApi } from './esplora-api.interface';
import { addressHistoryProblems } from './esplora-contract';
import { AddressSourceCheckpoint } from './address-source-checkpoint';
import { ReconstructionError, ReconstructionOutput } from './utxo-reconstruction.service';
import { PendingObservation, ReconstructionSession, ReconstructionV3Source, UtxoReconstructionV3Service, requireActive } from './utxo-reconstruction-v3.service';
import { UtxoReconstructionV3View } from './utxo-reconstruction-v3.types';
import { UtxoReconstructionV5View } from './utxo-reconstruction-v5.types';

export interface ReconstructionV5Source extends ReconstructionV3Source {
  /** Checks coins against the confirmed chain and names those a waiting transaction spends. */
  verifyConfirmedOutputs(outputs: ReconstructionOutput[], signal: AbortSignal, checkpoint: AddressSourceCheckpoint): Promise<string[]>;
}
const PENDING_PAGE = 500, RECHECK = 100;
const key = (output: { txid: string; vout: number }): string => `${output.txid}:${output.vout}`;

/**
 * The reader of V3 without its last step. V3 pins the whole mempool, which on
 * mainnet is too large and changes every second, so its lists never finished.
 */
class ConfirmedReader extends UtxoReconstructionV3Service {
  protected override readonly confirmedOnly = true;
  constructor(private readonly confirmed: ReconstructionV5Source, network: string, now?: () => number) { super(confirmed, network, now); }

  protected override afterTail(session: ReconstructionSession): void { this.finishHistory(session); session.reason = undefined; }

  /** @asyncUnsafe */
  protected override async verifyPage(session: ReconstructionSession, outputs: ReconstructionOutput[], signal: AbortSignal): Promise<void> {
    const waiting = await this.confirmed.verifyConfirmedOutputs(outputs, signal, session.tailAnchor!.checkpoint);
    requireActive(signal);
    this.matchesTail(session, await this.source.confirmedSnapshot(session.address, signal, session.snapshot.checkpoint));
    for (const point of waiting) { session.pendingSpent.add(point); }
  }

  /**
   * Reads what waits for this address. A failure here leaves the confirmed list
   * as it is and the pending part unverified. @asyncUnsafe
   */
  protected override async observePending(session: ReconstructionSession, signal: AbortSignal): Promise<void> {
    if (session.pending) {
      // A spend that was replaced or dropped must not stay on the coin for ever.
      const marked = session.candidates.filter(output => session.pendingSpent.has(key(output))).slice(0, RECHECK);
      try {
        const still = new Set(await this.confirmed.verifyConfirmedOutputs(marked, signal, session.tailAnchor!.checkpoint));
        for (const output of marked) { if (!still.has(key(output))) { session.pendingSpent.delete(key(output)); } }
      } catch (error) {
        requireActive(signal);
        // Not reachable: the mark stays. A contradiction with the chain is no such thing.
        if (error instanceof ReconstructionError && error.status === 409) { throw error; }
      }
    }
    let pending: PendingObservation = { state: 'unverified', observedAt: null, receipts: [] };
    try {
      const rows = await this.source.mempool(session.address, PENDING_PAGE, signal);
      if (!addressHistoryProblems(rows, PENDING_PAGE).length && rows.every(row => row.status.confirmed === false)) {
        const own = session.snapshot.scriptPubKey, coins = new Set(session.candidates.map(key));
        const receipts = rows.flatMap(row => row.vout.flatMap((output, vout) => output.scriptpubkey === own
          ? [{ txid: row.txid, vout, valueAtomic: String(output.value) }] : []));
        for (const row of rows) { for (const input of row.vin) { if (coins.has(key(input))) { session.pendingSpent.add(key(input)); } } }
        pending = { state: rows.length < PENDING_PAGE ? 'observed' : 'partial', observedAt: new Date(this.now()).toISOString(), receipts };
      }
    } catch (error) { requireActive(signal); }
    session.pending = pending;
  }

  pendingOf(id: string): { observation: PendingObservation; spent: Set<string> } {
    const session = this.sessions.get(id);
    return { observation: session?.pending ?? { state: 'unverified', observedAt: null, receipts: [] }, spent: session?.pendingSpent ?? new Set() };
  }
}

/** Every confirmed coin of an address at one block, with waiting payments told apart from it. */
export class UtxoReconstructionV5Service {
  private readonly reader: ConfirmedReader;
  constructor(source: ReconstructionV5Source, network: string, now?: () => number) { this.reader = new ConfirmedReader(source, network, now); }

  /** @asyncUnsafe */
  async create(address: string, signal: AbortSignal): Promise<UtxoReconstructionV5View> { return this.view(await this.reader.create(address, signal)); }
  /** @asyncUnsafe */
  async next(address: string, id: string, cursor: number, signal: AbortSignal): Promise<UtxoReconstructionV5View> { return this.view(await this.reader.next(address, id, cursor, signal)); }
  cancel(address: string, id: string): UtxoReconstructionV5View { return this.view(this.reader.cancel(address, id)); }

  private view(view: UtxoReconstructionV3View): UtxoReconstructionV5View {
    const { phase } = view.progress;
    if (phase === 'acquire-mempool' || phase === 'mempool') { throw new ReconstructionError(503, 'A confirmed list has no mempool phase'); }
    const done = view.status === 'COMPLETE_AT_OBSERVED_TIP', { observation, spent } = this.reader.pendingOf(view.sessionId);
    const sum = (items: { valueAtomic: string }[]): string => items.reduce((total, item) => total + BigInt(item.valueAtomic), 0n).toString();
    const items = view.result?.items.map(item => ({ ...item, status: item.status as Required<IEsploraApi.Status>, pendingSpend: spent.has(key(item)) }));
    return {
      schema: 'universe-address-utxo-reconstruction-v5', scope: 'confirmed', sessionId: view.sessionId, cursor: view.cursor,
      address: view.address, network: view.network, status: view.status === 'COMPLETE_AT_OBSERVED_TIP' ? 'COMPLETE_CONFIRMED' : view.status, reason: view.reason,
      confirmedAnchor: view.confirmedAnchor, latestObservedTip: view.latestObservedTip, confirmedTailAnchor: view.confirmedTailAnchor,
      observedAt: view.observedAt, expiresAt: view.expiresAt,
      progress: {
        phase, pageLimit: view.progress.pageLimit, confirmedEpoch: view.progress.confirmedEpoch,
        confirmedTransactionsProcessed: view.progress.confirmedTransactionsProcessed, confirmedTransactionsExpected: view.progress.confirmedTransactionsExpected,
        confirmedTailTransactionsProcessed: view.progress.confirmedTailTransactionsProcessed, confirmedTailTransactionsExpected: view.progress.confirmedTailTransactionsExpected,
        candidateOutputs: view.progress.candidateOutputs, verifiedOutputs: view.progress.verifiedOutputs, retainedBytes: view.progress.retainedBytes,
      },
      ...(done && items ? {
        result: {
          outputCount: items.length, balanceAtomic: view.result!.balanceAtomic,
          pendingSpendCount: items.filter(item => item.pendingSpend).length, pendingSpendAtomic: sum(items.filter(item => item.pendingSpend)), items,
        },
        pending: { ...observation, completeness: 'not-proven' as const, receiptsAtomic: sum(observation.receipts) },
      } : {}),
    };
  }
}
