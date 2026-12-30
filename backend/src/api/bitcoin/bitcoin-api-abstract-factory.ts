import { IBitcoinApi, SubmitPackageResult, TestMempoolAcceptResult } from './bitcoin-api.interface';
import { IEsploraApi } from './esplora-api.interface';

export interface BatchedMempoolRead {
  transactions: IEsploraApi.Transaction[];
  /** The node answered that these are not in its mempool. */
  departed: string[];
  /** Batches that brought back no usable answer at all, and the longest any batch took. */
  failedBatches: number;
  slowestMs: number;
}

export interface AbstractBitcoinApi {
  /** Close a read-only transport only after producer and HTTP completion. */
  closeTransport?(): void;
  $getRawMempool(): Promise<IEsploraApi.Transaction['txid'][]>;
  $getRawTransaction(txId: string, skipConversion?: boolean, addPrevout?: boolean, lazyPrevouts?: boolean): Promise<IEsploraApi.Transaction>;
  $getRawTransactions(txids: string[]): Promise<IEsploraApi.Transaction[]>;
  $getMempoolTransactions(txids: string[]): Promise<IEsploraApi.Transaction[]>;
  $getAllMempoolTransactions(lastTxid?: string, max_txs?: number);
  $getTransactionHex(txId: string): Promise<string>;
  $getTransactionMerkleProof(txId: string): Promise<IEsploraApi.MerkleProof>;
  $getBlockHeightTip(): Promise<number>;
  $getBlockHashTip(): Promise<string>;
  $getTxIdsForBlock(hash: string, fallbackToCore?: boolean): Promise<string[]>;
  $getTxsForBlock(hash: string, fallbackToCore?: boolean): Promise<IEsploraApi.Transaction[]>;
  /** Core-backed APIs only: a block's transactions from one verbose read, or from one already received, without prevouts. */
  $getTxsForBlockWithoutPrevouts?(hash: string, received?: IBitcoinApi.VerboseBlock): Promise<IEsploraApi.Transaction[]>;
  $getBlockHash(height: number): Promise<string>;
  $getBlockHeader(hash: string): Promise<string>;
  $getBlock(hash: string): Promise<IEsploraApi.Block>;
  $getRawBlock(hash: string): Promise<Buffer>;
  $getAddress(address: string, signal?: AbortSignal): Promise<IEsploraApi.Address>;
  $getAddressTransactions(address: string, lastSeenTxId: string, signal?: AbortSignal): Promise<IEsploraApi.Transaction[]>;
  /** Only confirmed or only waiting transactions. Absent where the source cannot tell them apart by itself. */
  $getAddressTransactionsPart?(address: string, part: 'chain' | 'mempool', lastSeenTxId: string, signal?: AbortSignal): Promise<IEsploraApi.Transaction[]>;
  $getAddressUtxos(address: string, signal?: AbortSignal): Promise<IEsploraApi.UTXO[]>;
  $getAddressPrefix(prefix: string): string[];
  $getScriptHash(scripthash: string): Promise<IEsploraApi.ScriptHash>;
  $getScriptHashTransactions(address: string, lastSeenTxId: string): Promise<IEsploraApi.Transaction[]>;
  $getScriptHashUtxos(scripthash: string, signal?: AbortSignal): Promise<IEsploraApi.UTXO[]>;
  $sendRawTransaction(rawTransaction: string): Promise<string>;
  $testMempoolAccept(rawTransactions: string[], maxfeerate?: number): Promise<TestMempoolAcceptResult[]>;
  $submitPackage(rawTransactions: string[], maxfeerate?: number, maxburnamount?: number): Promise<SubmitPackageResult>;
  $getOutspend(txId: string, vout: number): Promise<IEsploraApi.Outspend>;
  $getOutspends(txId: string): Promise<IEsploraApi.Outspend[]>;
  $getMempoolTransactionsBatched?(txids: string[]): Promise<BatchedMempoolRead>;
  $getBatchedOutspends(txId: string[]): Promise<IEsploraApi.Outspend[][]>;
  $getBatchedOutspendsInternal(txId: string[]): Promise<IEsploraApi.Outspend[][]>;
  $getOutSpendsByOutpoint(outpoints: { txid: string, vout: number }[]): Promise<IEsploraApi.Outspend[]>;
  $getCoinbaseTx(blockhash: string): Promise<IEsploraApi.Transaction>;
  $getAddressTransactionSummary(address: string, afterTxid?: string): Promise<IEsploraApi.AddressTxSummary[]>;
  $getScriptHashTransactionSummary(scriptHash: string, afterTxid?: string): Promise<IEsploraApi.AddressTxSummary[]>;

  startHealthChecks(): void;
  getHealthStatus(): HealthCheckHost[];
}
export interface BitcoinRpcCredentials {
  host: string;
  port: number;
  user: string;
  pass: string;
  timeout: number;
  cookie?: string;
  maxSockets?: number;
  /** Keeps one connection for the main update loop. Only for a pool the loop uses. */
  keepOneForTip?: boolean;
}

export interface HealthCheckHost {
  host: string;
  active: boolean;
  rtt: number;
  latestHeight: number;
  socket: boolean;
  outOfSync: boolean;
  unreachable: boolean;
  checked: boolean;
  lastChecked: number;
}
