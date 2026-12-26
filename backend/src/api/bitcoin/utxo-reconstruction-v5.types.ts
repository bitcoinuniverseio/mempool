import { IEsploraApi } from './esplora-api.interface';
import { UtxoReconstructionV3View } from './utxo-reconstruction-v3.types';

/** A complete list of confirmed coins at one block. Nothing in it says that the mempool was read to the end. */
export interface UtxoReconstructionV5View extends Pick<UtxoReconstructionV3View,
  'sessionId' | 'cursor' | 'address' | 'network' | 'reason' | 'confirmedAnchor' | 'latestObservedTip' | 'confirmedTailAnchor' | 'observedAt' | 'expiresAt'> {
  schema: 'universe-address-utxo-reconstruction-v5';
  scope: 'confirmed';
  status: Exclude<UtxoReconstructionV3View['status'], 'COMPLETE_AT_OBSERVED_TIP'> | 'COMPLETE_CONFIRMED';
  progress: Pick<UtxoReconstructionV3View['progress'], 'pageLimit' | 'confirmedEpoch' | 'confirmedTransactionsProcessed' | 'confirmedTransactionsExpected'
    | 'confirmedTailTransactionsProcessed' | 'confirmedTailTransactionsExpected' | 'candidateOutputs' | 'verifiedOutputs' | 'retainedBytes'>
    & { phase: 'confirmed' | 'reconcile-confirmed' | 'outspends' | 'complete' };
  result?: {
    outputCount: number;
    /** The sum of all confirmed coins, those with a waiting spend included. */
    balanceAtomic: string;
    pendingSpendCount: number;
    pendingSpendAtomic: string;
    items: { txid: string; vout: number; valueAtomic: string; status: Required<IEsploraApi.Status>; pendingSpend: boolean }[];
  };
  pending?: {
    state: 'observed' | 'partial' | 'unverified';
    completeness: 'not-proven';
    observedAt: string | null;
    receipts: { txid: string; vout: number; valueAtomic: string }[];
    receiptsAtomic: string;
  };
}
