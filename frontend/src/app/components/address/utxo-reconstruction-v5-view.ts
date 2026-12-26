import { checkedReconstructionOutputs, UtxoReconstructionView } from './utxo-reconstruction-view';
import { UtxoReconstructionV3View } from './utxo-reconstruction-v3-view';

type Coin = NonNullable<UtxoReconstructionView['result']>['items'][number] & { pendingSpend: boolean };
/** Every confirmed coin at one block. What waits in the mempool is told apart and never proven complete. */
export interface UtxoReconstructionV5View extends Pick<UtxoReconstructionV3View,
  'sessionId' | 'cursor' | 'address' | 'network' | 'reason' | 'observedAt' | 'expiresAt' | 'confirmedAnchor' | 'latestObservedTip' | 'confirmedTailAnchor'> {
  schema: 'universe-address-utxo-reconstruction-v5'; scope: 'confirmed';
  status: 'PARTIAL' | 'COMPLETE_CONFIRMED' | 'INVALIDATED' | 'CANCELLED' | 'BLOCKED';
  progress: Pick<UtxoReconstructionV3View['progress'], 'pageLimit' | 'confirmedEpoch' | 'confirmedTransactionsProcessed' | 'confirmedTransactionsExpected'
    | 'confirmedTailTransactionsProcessed' | 'confirmedTailTransactionsExpected' | 'candidateOutputs' | 'verifiedOutputs' | 'retainedBytes'>
    & { phase: 'confirmed' | 'reconcile-confirmed' | 'outspends' | 'complete' };
  result?: { outputCount: number; balanceAtomic: string; pendingSpendCount: number; pendingSpendAtomic: string; items: Coin[] };
  pending?: { state: 'observed' | 'partial' | 'unverified'; completeness: 'not-proven'; observedAt: string | null;
    receipts: { txid: string; vout: number; valueAtomic: string }[]; receiptsAtomic: string };
}

const PHASES = ['confirmed', 'reconcile-confirmed', 'outspends', 'complete'];
const MAX_MONEY = 2100000000000000;
const hash = (value: unknown): boolean => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const count = (value: unknown): boolean => Number.isSafeInteger(value) && Number(value) >= 0;
const date = (value: unknown): boolean => typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value));
const hex = (value: unknown): boolean => typeof value === 'string' && /^(?:[0-9a-f]{2}){1,10000}$/.test(value);
const amount = (value: unknown): bigint => {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,15})$/.test(value) || BigInt(value) > BigInt(MAX_MONEY)) { throw Error('V5 contains an invalid exact amount.'); }
  return BigInt(value);
};
const total = (rows: { valueAtomic: string }[]): bigint => rows.reduce((sum, row) => sum + amount(row.valueAtomic), 0n);
type Tip = UtxoReconstructionV5View['latestObservedTip'];
type Stats = UtxoReconstructionV5View['confirmedAnchor']['chainStats'];
const stats = (value: Stats): boolean => !!value && [value.funded_txo_count, value.spent_txo_count, value.funded_txo_sum, value.spent_txo_sum, value.tx_count].every(count)
  && value.funded_txo_sum >= value.spent_txo_sum && value.funded_txo_count >= value.spent_txo_count;
const at = (tip: Tip): string => `${tip.network}/${tip.genesisHash}/${tip.signetChallenge}/${tip.blockHeight}/${tip.blockHash}`;

export function checkedReconstructionV5(value: unknown, address: string, network: string,
  previous?: UtxoReconstructionV5View, action: 'create' | 'next' | 'cancel' = 'create'): UtxoReconstructionV5View {
  const view = value as UtxoReconstructionV5View;
  const need = (ok: unknown, what: string): void => { if (!ok) { throw Error('V5 ' + what); } };
  need(['mainnet', 'testnet', 'testnet4', 'signet', 'regtest'].includes(network) && view?.schema === 'universe-address-utxo-reconstruction-v5' && view.scope === 'confirmed'
    && view.address === address && view.network === network && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(view.sessionId) && count(view.cursor)
    && ['PARTIAL', 'COMPLETE_CONFIRMED', 'INVALIDATED', 'CANCELLED', 'BLOCKED'].includes(view.status) && date(view.observedAt) && date(view.expiresAt)
    && (view.reason == null || typeof view.reason === 'string' && view.reason.length <= 4096), 'receipt does not match this address and network.');

  const { confirmedAnchor: anchor, latestObservedTip: tip, confirmedTailAnchor: tail, progress: p } = view;
  const terminal = ['INVALIDATED', 'CANCELLED', 'BLOCKED'].includes(view.status), done = view.status === 'COMPLETE_CONFIRMED';
  const beyond = (point: Tip): boolean => !!point && hash(point.blockHash) && count(point.blockHeight) && date(point.verifiedAt) && point.network === network
    && point.genesisHash === anchor.genesisHash && point.signetChallenge === anchor.signetChallenge
    && (point.blockHeight > anchor.blockHeight || point.blockHeight === anchor.blockHeight && point.blockHash === anchor.blockHash);
  need(anchor && hash(anchor.genesisHash) && hash(anchor.sourceId) && hex(anchor.scriptPubKey) && stats(anchor.chainStats)
    && (network === 'signet' ? hex(anchor.signetChallenge) : anchor.signetChallenge === null) && beyond(anchor) && beyond(tip), 'confirmed anchor is invalid.');
  need(p && PHASES.includes(p.phase) && p.pageLimit === 100 && [p.confirmedEpoch, p.confirmedTransactionsProcessed, p.confirmedTailTransactionsProcessed,
    p.candidateOutputs, p.verifiedOutputs, p.retainedBytes].every(count) && p.confirmedTransactionsExpected === anchor.chainStats.tx_count
    && p.confirmedTransactionsProcessed <= p.confirmedTransactionsExpected && p.confirmedTransactionsExpected <= 100000 && p.candidateOutputs <= 100000
    && (p.confirmedTailTransactionsExpected === null ? p.confirmedTailTransactionsProcessed === 0 : count(p.confirmedTailTransactionsExpected)
      && p.confirmedTailTransactionsProcessed <= p.confirmedTailTransactionsExpected), 'progress is out of bounds.');
  need(tail === null || stats(tail.chainStats) && beyond(tail.checkpoint) && at(tail.checkpoint) === at(tip)
    && tail.chainStats.tx_count - anchor.chainStats.tx_count === p.confirmedTailTransactionsExpected
    && p.confirmedTailTransactionsProcessed === p.confirmedTailTransactionsExpected || terminal, 'list is not bound to its latest block.');
  if (!terminal) {
    need(p.verifiedOutputs <= p.candidateOutputs && done === (p.phase === 'complete')
      && (['outspends', 'complete'].includes(p.phase) ? tail !== null && p.confirmedTransactionsProcessed === p.confirmedTransactionsExpected
        : tail === null && p.candidateOutputs === 0 && p.verifiedOutputs === 0), 'phase and evidence disagree.');
  }

  if (previous) {
    const same = (key: 'sessionId' | 'expiresAt' | 'confirmedAnchor'): boolean => JSON.stringify(view[key]) === JSON.stringify(previous[key]);
    need(same('sessionId') && same('expiresAt') && same('confirmedAnchor'), 'session or anchor changed.');
    const reset = view.status === 'PARTIAL' && view.reason === 'CONFIRMED_TAIL_CHANGED' && p.confirmedEpoch === previous.progress.confirmedEpoch + 1;
    if (action === 'cancel') {
      need(view.status === 'CANCELLED', 'cancellation was not confirmed.');
    } else if (!terminal) {
      // A finished list may be read again under the same cursor, to look at what waits.
      need(reset ? view.cursor > previous.cursor && view.cursor <= previous.cursor + 2 && p.phase === 'reconcile-confirmed'
        : view.cursor === previous.cursor + (previous.status === 'COMPLETE_CONFIRMED' ? 0 : 1) && p.confirmedEpoch === previous.progress.confirmedEpoch
          && PHASES.indexOf(p.phase) >= PHASES.indexOf(previous.progress.phase)
          && (previous.confirmedTailAnchor === null || !!tail && at(tail.checkpoint) === at(previous.confirmedTailAnchor.checkpoint)), 'progress moved without a stated reason.');
      need(p.confirmedTransactionsProcessed >= previous.progress.confirmedTransactionsProcessed, 'confirmed progress moved backwards.');
    }
  } else {
    need(view.status === 'PARTIAL' && view.cursor === 0 && p.phase === 'confirmed' && p.confirmedTransactionsProcessed === 0, 'session must start at the beginning.');
  }

  if (!done) { need(view.result === undefined && view.pending === undefined, 'published coins before every one was checked.'); return view; }
  const { result, pending } = view, chain = tail!.chainStats;
  checkedReconstructionOutputs(result, { ...p, mempoolTransactionsProcessed: 0, mempoolTransactionsExpected: 0 }, tip.blockHeight);
  need(result!.items.every(item => item.status.confirmed === true && typeof item.pendingSpend === 'boolean'), 'lists a coin that is not confirmed.');
  need(result!.outputCount === chain.funded_txo_count - chain.spent_txo_count
    && amount(result!.balanceAtomic) === BigInt(chain.funded_txo_sum) - BigInt(chain.spent_txo_sum), 'coins do not add up to the confirmed balance.');
  const spends = result!.items.filter(item => item.pendingSpend);
  need(result!.pendingSpendCount === spends.length && amount(result!.pendingSpendAtomic) === total(spends), 'waiting spends do not add up.');
  need(pending && ['observed', 'partial', 'unverified'].includes(pending.state) && pending.completeness === 'not-proven' && Array.isArray(pending.receipts)
    && (pending.state === 'unverified' ? pending.observedAt === null && !pending.receipts.length : date(pending.observedAt))
    && pending.receipts.every(row => hash(row.txid) && count(row.vout)) && amount(pending.receiptsAtomic) === total(pending.receipts), 'waiting payments are invalid.');
  return view;
}
