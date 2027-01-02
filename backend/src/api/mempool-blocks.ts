import { GbtGenerator, GbtResult, ThreadTransaction as RustThreadTransaction, ThreadAcceleration as RustThreadAcceleration } from 'rust-gbt';
import logger from '../logger';
import { MempoolBlock, MempoolTransactionExtended, MempoolBlockWithTransactions, MempoolBlockDelta, Ancestor, CompactThreadTransaction, EffectiveFeeStats, TransactionClassified, TransactionCompressed, MempoolDeltaChange, GbtCandidates, PoolTag } from '../mempool.interfaces';
import { Common, OnlineFeeStatsCalculator } from './common';
import config from '../config';
import { Worker } from 'worker_threads';
import path from 'path';
import mempool from './mempool';
import { MainThreadTurn } from './main-thread-turn';
import { Acceleration } from './services/acceleration';
import PoolsRepository from '../repositories/PoolsRepository';

const MAX_UINT32 = Math.pow(2, 32) - 1;

/** What a template builder found, by short numerical uid. */
interface TemplateResult {
  blocks: ArrayLike<number>[];
  blockWeights: number[] | null;
  /** One cluster after the other: its number of members, then their uids. */
  clusters: Uint32Array;
  /** Pairs of a uid and its new effective fee rate. */
  rates: ArrayLike<number>;
}

class MempoolBlocks {
  /** @asyncUnsafe The signal owner calls this only after the main loop drains. */
  public async closeSelectionWorker(): Promise<void> {
    const worker = this.txSelectionWorker;
    this.txSelectionWorker = null;
    if (worker) await worker.terminate();
  }
  private mempoolBlocks: MempoolBlockWithTransactions[] = [];
  private mempoolBlockDeltas: MempoolBlockDelta[] = [];
  private txSelectionWorker: Worker | null = null;
  private rustInitialized: boolean = false;
  private rustGbtGenerator: GbtGenerator = new GbtGenerator(config.MEMPOOL.BLOCK_WEIGHT_UNITS, config.MEMPOOL.MEMPOOL_BLOCKS_AMOUNT);

  private nextUid: number = 1;
  private txByUid: (MempoolTransactionExtended | undefined)[] = []; // transactions by short numerical uid
  private txidMap: Map<string, number> = new Map(); // map full txids back to short numerical uids

  // What the last result gave each transaction, by uid. Between two polls almost every cluster
  // stays as it is, and its members keep their lists instead of getting equal new ones.
  private clusters: Uint32Array = new Uint32Array(0);
  private clusterAt: Uint32Array = new Uint32Array(0); // place of a transaction's cluster in clusters, plus one
  private ancestorsByUid: (Ancestor[] | undefined)[] = [];
  private descendantsByUid: (Ancestor[] | undefined)[] = [];
  private classifiedByUid: (TransactionClassified | undefined)[] = [];
  private rateByUid: Float64Array = new Float64Array(0);

  private pools: { [id: number]: PoolTag } = {};

  public getMempoolBlocks(): MempoolBlock[] {
    return this.mempoolBlocks.map((block) => {
      return {
        blockSize: block.blockSize,
        blockVSize: block.blockVSize,
        nTx: block.nTx,
        totalFees: block.totalFees,
        medianFee: block.medianFee,
        feeRange: block.feeRange,
      };
    });
  }

  public getMempoolBlocksWithTransactions(): MempoolBlockWithTransactions[] {
    return this.mempoolBlocks;
  }

  public getMempoolBlockDeltas(): MempoolBlockDelta[] {
    return this.mempoolBlockDeltas;
  }

  /** @asyncUnsafe */
  public async updatePools$(): Promise<void> {
    if (['mainnet', 'testnet', 'signet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK) === false) {
      this.pools = {};
      return;
    }
    const allPools = await PoolsRepository.$getPools();
    this.pools = {};
    for (const pool of allPools) {
      this.pools[pool.uniqueId] = pool;
    }
  }

  private calculateMempoolDeltas(prevBlocks: MempoolBlockWithTransactions[], mempoolBlocks: MempoolBlockWithTransactions[]): MempoolBlockDelta[] {
    const mempoolBlockDeltas: MempoolBlockDelta[] = [];
    for (let i = 0; i < Math.max(mempoolBlocks.length, prevBlocks.length); i++) {
      let added: TransactionClassified[] = [];
      let removed: string[] = [];
      const changed: TransactionClassified[] = [];
      if (mempoolBlocks[i] && !prevBlocks[i]) {
        added = mempoolBlocks[i].transactions;
      } else if (!mempoolBlocks[i] && prevBlocks[i]) {
        removed = prevBlocks[i].transactions.map(tx => tx.txid);
      } else if (mempoolBlocks[i] && prevBlocks[i]) {
        // A transaction without a change keeps its preview object, and nearly all of them keep
        // their order: walk both lists side by side and only look up what is left over.
        const previous = prevBlocks[i].transactions;
        const left: TransactionClassified[] = [];
        const unmatched: TransactionClassified[] = [];
        let at = 0;
        for (const tx of mempoolBlocks[i].transactions) {
          let ahead = at;
          const reach = Math.min(at + 16, previous.length);
          while (ahead < reach && previous[ahead] !== tx) { ahead++; }
          if (ahead < reach) {
            while (at < ahead) { left.push(previous[at++]); }
            at++;
          } else {
            unmatched.push(tx);
          }
        }
        while (at < previous.length) { left.push(previous[at++]); }

        const before = new Map<string, TransactionClassified>();
        for (const tx of left) {
          before.set(tx.txid, tx);
        }
        for (const tx of unmatched) {
          const old = before.get(tx.txid);
          if (!old) {
            added.push(tx);
          } else {
            if (tx !== old && (tx.rate !== old.rate || tx.acc !== old.acc)) {
              changed.push(tx);
            }
            before.delete(tx.txid);
          }
        }
        removed = Array.from(before.keys());
      }
      mempoolBlockDeltas.push({
        added: added.map(this.compressTx),
        removed,
        changed: changed.map(this.compressDeltaChange),
      });
    }
    return mempoolBlockDeltas;
  }

  /** @asyncSafe */
  public async $makeBlockTemplates(transactions: string[], newMempool: { [txid: string]: MempoolTransactionExtended }, candidates: GbtCandidates | undefined, saveResults: boolean = false, useAccelerations: boolean = false, accelerationPool?: number): Promise<MempoolBlockWithTransactions[]> {
    const start = Date.now();

    // reset mempool short ids
    if (saveResults) {
      this.resetUids();
    }
    // set missing short ids
    for (const txid of transactions) {
      const tx = newMempool[txid];
      this.setUid(tx, !saveResults);
    }

    const accelerations = useAccelerations ? mempool.getAccelerations() : {};

    // prepare a stripped down version of the mempool with only the minimum necessary data
    // to reduce the overhead of passing this data to the worker thread
    const strippedMempool: Map<number, CompactThreadTransaction> = new Map();
    for (const txid of transactions) {
      const entry = newMempool[txid];
      if (entry.uid !== null && entry.uid !== undefined) {
        const stripped = {
          uid: entry.uid,
          fee: entry.fee + (useAccelerations && (!accelerationPool || accelerations[entry.txid]?.pools?.includes(accelerationPool)) ? (accelerations[entry.txid]?.feeDelta || 0) : 0),
          weight: (entry.adjustedVsize * 4),
          sigops: entry.sigops,
          feePerVsize: entry.adjustedFeePerVsize || entry.feePerVsize,
          effectiveFeePerVsize: entry.effectiveFeePerVsize || entry.adjustedFeePerVsize || entry.feePerVsize,
          inputs: entry.vin.map(v => this.getUid(newMempool[v.txid])).filter(uid => (uid !== null && uid !== undefined)) as number[],
        };
        strippedMempool.set(entry.uid, stripped);
      }
    }

    // (re)initialize tx selection worker thread
    if (!this.txSelectionWorker) {
      this.txSelectionWorker = new Worker(path.resolve(__dirname, './tx-selection-worker.js'));
      // if the thread throws an unexpected error, or exits for any other reason,
      // reset worker state so that it will be re-initialized on the next run
      this.txSelectionWorker.once('error', () => {
        this.txSelectionWorker = null;
      });
      this.txSelectionWorker.once('exit', () => {
        this.txSelectionWorker = null;
      });
    }

    // run the block construction algorithm in a separate thread, and wait for a result
    let threadErrorListener;
    try {
      const workerResultPromise = new Promise<{ blocks: number[][], rates: Map<number, number>, clusters: Map<number, number[]> }>((resolve, reject) => {
        threadErrorListener = reject;
        this.txSelectionWorker?.once('message', (result): void => {
          resolve(result);
        });
        this.txSelectionWorker?.once('error', reject);
      });
      this.txSelectionWorker.postMessage({ type: 'set', mempool: strippedMempool });
      const result = this.convertWorkerResult(await workerResultPromise);

      // clean up thread error listener
      this.txSelectionWorker?.removeListener('error', threadErrorListener);

      const processed = await this.$processBlockTemplates(newMempool, result, candidates, accelerations, accelerationPool, saveResults);

      logger.debug(`makeBlockTemplates completed in ${(Date.now() - start)/1000} seconds`);

      return processed;
    } catch (e) {
      logger.err('makeBlockTemplates failed. ' + (e instanceof Error ? e.message : e));
    }
    return this.mempoolBlocks;
  }

  /** @asyncSafe */
  public async $updateBlockTemplates(transactions: string[], newMempool: { [txid: string]: MempoolTransactionExtended }, added: MempoolTransactionExtended[], removed: MempoolTransactionExtended[], candidates: GbtCandidates | undefined, accelerationDelta: string[] = [], saveResults: boolean = false, useAccelerations: boolean = false): Promise<void> {
    if (!this.txSelectionWorker) {
      // need to reset the worker
      await this.$makeBlockTemplates(transactions, newMempool, candidates, saveResults, useAccelerations);
      return;
    }

    const start = Date.now();

    const accelerations = useAccelerations ? mempool.getAccelerations() : {};
    const addedAndChanged: MempoolTransactionExtended[] = useAccelerations ? accelerationDelta.map(txid => newMempool[txid]).filter(tx => tx != null).concat(added) : added;

    for (const tx of addedAndChanged) {
      // The number of a transaction that is already known stays: its first one would never be freed.
      this.setUid(tx, true);
    }
    const removedTxs = removed.filter(tx => tx.uid != null) as MempoolTransactionExtended[];

    // prepare a stripped down version of the mempool with only the minimum necessary data
    // to reduce the overhead of passing this data to the worker thread
    const addedStripped: CompactThreadTransaction[] = addedAndChanged.filter(entry => entry.uid != null).map(entry => {
      return {
        uid: entry.uid || 0,
        fee: entry.fee + (useAccelerations ? (accelerations[entry.txid]?.feeDelta || 0) : 0),
        weight: (entry.adjustedVsize * 4),
        sigops: entry.sigops,
        feePerVsize: entry.adjustedFeePerVsize || entry.feePerVsize,
        effectiveFeePerVsize: entry.effectiveFeePerVsize || entry.adjustedFeePerVsize || entry.feePerVsize,
        inputs: entry.vin.map(v => this.getUid(newMempool[v.txid])).filter(uid => (uid !== null && uid !== undefined)) as number[],
      };
    });

    // run the block construction algorithm in a separate thread, and wait for a result
    let threadErrorListener;
    try {
      const workerResultPromise = new Promise<{ blocks: number[][], rates: Map<number, number>, clusters: Map<number, number[]> }>((resolve, reject) => {
        threadErrorListener = reject;
        this.txSelectionWorker?.once('message', (result): void => {
          resolve(result);
        });
        this.txSelectionWorker?.once('error', reject);
      });
      this.txSelectionWorker.postMessage({ type: 'update', added: addedStripped, removed: removedTxs.map(tx => tx.uid) as number[] });
      const result = this.convertWorkerResult(await workerResultPromise);

      this.removeUids(removedTxs);

      // clean up thread error listener
      this.txSelectionWorker?.removeListener('error', threadErrorListener);

      await this.$processBlockTemplates(newMempool, result, candidates, accelerations, null, saveResults);
      logger.debug(`updateBlockTemplates completed in ${(Date.now() - start) / 1000} seconds`);
    } catch (e) {
      logger.err('updateBlockTemplates failed. ' + (e instanceof Error ? e.message : e));
    }
  }

  /** @asyncSafe */
  private resetRustGbt(): void {
    this.rustInitialized = false;
    this.rustGbtGenerator = new GbtGenerator(config.MEMPOOL.BLOCK_WEIGHT_UNITS, config.MEMPOOL.MEMPOOL_BLOCKS_AMOUNT);
  }

  /** @asyncSafe */
  public async $rustMakeBlockTemplates(txids: string[], newMempool: { [txid: string]: MempoolTransactionExtended }, candidates: GbtCandidates | undefined, saveResults: boolean = false, useAccelerations: boolean = false, accelerationPool?: number): Promise<MempoolBlockWithTransactions[]> {
    const start = Date.now();

    // reset mempool short ids
    if (saveResults) {
      this.resetUids();
    }

    const transactions = txids.map(txid => newMempool[txid]).filter(tx => tx != null);
    // set missing short ids
    for (const tx of transactions) {
      this.setUid(tx, !saveResults);
    }
    // set short ids for transaction inputs
    for (const tx of transactions) {
      tx.inputs = tx.vin.map(v => this.getUid(newMempool[v.txid])).filter(uid => (uid !== null && uid !== undefined)) as number[];
    }

    const accelerations = useAccelerations ? mempool.getAccelerations() : {};
    const acceleratedList = accelerationPool ? Object.values(accelerations).filter(acc => newMempool[acc.txid] && acc.pools.includes(accelerationPool)) : Object.values(accelerations).filter(acc => newMempool[acc.txid]);
    const convertedAccelerations = acceleratedList.map(acc => {
      this.setUid(newMempool[acc.txid], true);
      return {
        uid: this.getUid(newMempool[acc.txid]),
        delta: acc.feeDelta,
      };
    });

    // run the block construction algorithm in a separate thread, and wait for a result
    const rustGbt = saveResults ? this.rustGbtGenerator : new GbtGenerator(config.MEMPOOL.BLOCK_WEIGHT_UNITS, config.MEMPOOL.MEMPOOL_BLOCKS_AMOUNT);
    try {
      const result = await rustGbt.make(transactions as RustThreadTransaction[], convertedAccelerations as RustThreadAcceleration[], this.nextUid);
      this.checkUids(result);
      if (saveResults) {
        this.rustInitialized = true;
      }
      const expectedSize = transactions.length;
      const resultMempoolSize = result.blocks.reduce((total, block) => total + block.length, 0) + result.overflow.length;
      logger.debug(`RUST updateBlockTemplates returned ${resultMempoolSize} txs out of ${expectedSize} in the mempool, ${result.overflow.length} were unmineable`);
      const processed = await this.$processBlockTemplates(newMempool, result, candidates, accelerations, accelerationPool, saveResults);
      logger.debug(`RUST makeBlockTemplates completed in ${(Date.now() - start)/1000} seconds`);
      return processed;
    } catch (e) {
      logger.err('RUST makeBlockTemplates failed. ' + (e instanceof Error ? e.message : e));
      if (saveResults) {
        this.resetRustGbt();
      }
    }
    return this.mempoolBlocks;
  }

  /** @asyncSafe */
  public async $oneOffRustBlockTemplates(transactions: string[], newMempool: { [txid: string]: MempoolTransactionExtended }, candidates: GbtCandidates | undefined, useAccelerations: boolean, accelerationPool?: number): Promise<MempoolBlockWithTransactions[]> {
    return this.$rustMakeBlockTemplates(transactions, newMempool, candidates, false, useAccelerations, accelerationPool);
  }

  /**
   * `transactionCount` is the number of candidates, or of the whole mempool without candidates.
   *
   * @asyncSafe
   */
  public async $rustUpdateBlockTemplates(transactionCount: number, newMempool: { [txid: string]: MempoolTransactionExtended }, added: MempoolTransactionExtended[], removed: MempoolTransactionExtended[], candidates: GbtCandidates | undefined, useAccelerations: boolean, accelerationPool?: number): Promise<MempoolBlockWithTransactions[]> {
    // GBT optimization requires that uids never get too sparse
    // as a sanity check, we should also explicitly prevent uint32 uid overflow
    if (this.nextUid + added.length >= Math.min(Math.max(262144, 2 * transactionCount), MAX_UINT32)) {
      this.resetRustGbt();
    }

    if (!this.rustInitialized) {
      // need to reset the worker
      return this.$rustMakeBlockTemplates(Object.keys(candidates?.txs ?? newMempool), newMempool, candidates, true, useAccelerations, accelerationPool);
    }

    const start = Date.now();
    // set missing short ids
    for (const tx of added) {
      this.setUid(tx, false);
    }
    // set short ids for transaction inputs
    for (const tx of added) {
      tx.inputs = tx.vin.map(v => this.getUid(newMempool[v.txid])).filter(uid => (uid !== null && uid !== undefined)) as number[];
    }
    const removedTxs = removed.filter(tx => tx.uid != null) as MempoolTransactionExtended[];

    const accelerations = useAccelerations ? mempool.getAccelerations() : {};
    const acceleratedList = accelerationPool ? Object.values(accelerations).filter(acc => newMempool[acc.txid] && acc.pools.includes(accelerationPool)) : Object.values(accelerations).filter(acc => newMempool[acc.txid]);
    const convertedAccelerations = acceleratedList.map(acc => {
      this.setUid(newMempool[acc.txid], true);
      return {
        uid: this.getUid(newMempool[acc.txid]),
        delta: acc.feeDelta,
      };
    });

    // run the block construction algorithm in a separate thread, and wait for a result
    try {
      const result = await this.rustGbtGenerator.update(
        added as RustThreadTransaction[],
        removedTxs.map(tx => tx.uid) as number[],
        convertedAccelerations as RustThreadAcceleration[],
        this.nextUid,
      );
      this.checkUids(result);
      const resultMempoolSize = result.blocks.reduce((total, block) => total + block.length, 0) + result.overflow.length;
      logger.debug(`RUST updateBlockTemplates returned ${resultMempoolSize} txs out of ${transactionCount} candidates, ${result.overflow.length} were unmineable`);
      if (transactionCount !== resultMempoolSize) {
        throw new Error(`GBT returned wrong number of transactions ${transactionCount} vs ${resultMempoolSize}, cache is probably out of sync`);
      } else {
        // First: transactions that left keep the last values they had.
        this.removeUids(removedTxs);
        const processed = await this.$processBlockTemplates(newMempool, result, candidates, accelerations, accelerationPool, true);
        logger.debug(`RUST updateBlockTemplates completed in ${(Date.now() - start)/1000} seconds`);
        return processed;
      }
    } catch (e) {
      logger.err('RUST updateBlockTemplates failed. ' + (e instanceof Error ? e.message : e));
      this.resetRustGbt();
      return this.mempoolBlocks;
    }
  }

  /**
   * Others get their turn between two stretches of this. They may then find transactions with
   * their new place next to some with the last one, but never a transaction that is half done.
   * Only the main loop calls this, and it waits, so no transaction comes or goes meanwhile.
   *
   * @asyncUnsafe
   */
  private async $processBlockTemplates(mempool: { [txid: string]: MempoolTransactionExtended }, result: TemplateResult, candidates: GbtCandidates | undefined, accelerations: { [txid: string]: Acceleration }, accelerationPool, saveResults): Promise<MempoolBlockWithTransactions[]> {
    const { blocks, blockWeights } = result;
    const txByUid = this.txByUid;
    const turn = new MainThreadTurn();
    // The result was just copied and checked.
    await turn.end();
    await this.$applyRatesAndClusters(result, candidates, turn);
    await turn.end();

    const lastBlockIndex = blocks.length - 1;
    let hasBlockStack = blocks.length >= 8;
    let stackWeight;
    let feeStatsCalculator: OnlineFeeStatsCalculator | null = null;
    if (hasBlockStack) {
      if (blockWeights && blockWeights[7] !== null) {
        stackWeight = blockWeights[7];
      } else {
        stackWeight = 0;
        for (let i = 0; i < blocks[lastBlockIndex].length; i++) {
          stackWeight += txByUid[blocks[lastBlockIndex][i]]?.weight || 0;
        }
      }
      hasBlockStack = stackWeight > config.MEMPOOL.BLOCK_WEIGHT_UNITS;
      feeStatsCalculator = new OnlineFeeStatsCalculator(stackWeight, 0.5, [10, 20, 30, 40, 50, 60, 70, 80, 90]);
    }

    const isAcceleratedBy : { [txid: string]: number[] | false } = {};

    const sizeLimit = (config.MEMPOOL.BLOCK_WEIGHT_UNITS / 4) * 1.2;
    // update this thread's mempool with the results
    let mempoolTx: MempoolTransactionExtended | undefined;
    let acceleration: Acceleration;
    const hasAccelerations = Object.keys(accelerations).length > 0;
    const mempoolBlocks: MempoolBlockWithTransactions[] = [];
    for (let blockIndex = 0; blockIndex < blocks.length; blockIndex++) {
      const block = blocks[blockIndex];
      let totalSize = 0;
      let totalVsize = 0;
      let totalWeight = 0;
      let totalFees = 0;
      const transactions: MempoolTransactionExtended[] = [];

      // backfill purged transactions
      const purged: MempoolTransactionExtended[] = [];
      if (candidates?.txs && blockIndex === blocks.length - 1) {
        for (const txid of Object.keys(mempool)) {
          if (!candidates.txs[txid]) {
            purged.push(mempool[txid]);
          }
        }
      }

      const length = block.length + purged.length;
      const transactionIds: string[] = new Array(length);
      for (let i = 0; i < length; i++) {
        if (i % 1024 === 1023 && turn.over) {
          await turn.end();
        }
        mempoolTx = i < block.length ? txByUid[block[i]] : purged[i - block.length];
        transactionIds[i] = mempoolTx?.txid ?? '';
        if (mempoolTx) {
          const txid = mempoolTx.txid;
          // save position in projected blocks, in place: readers copy it
          if (mempoolTx.position) {
            mempoolTx.position.block = blockIndex;
            mempoolTx.position.vsize = totalVsize + (mempoolTx.vsize / 2);
          } else {
            mempoolTx.position = { block: blockIndex, vsize: totalVsize + (mempoolTx.vsize / 2) };
          }

          if (hasAccelerations && txid in accelerations) {
            acceleration = accelerations[txid];
            if (isAcceleratedBy[txid] || (acceleration && (!accelerationPool || acceleration.pools.includes(accelerationPool)))) {
              if (!mempoolTx.acceleration) {
                mempoolTx.cpfpDirty = true;
              }
              mempoolTx.acceleration = true;
              mempoolTx.acceleratedBy = isAcceleratedBy[txid] || acceleration?.pools;
              mempoolTx.acceleratedAt = acceleration?.added;
              mempoolTx.feeDelta = acceleration?.feeDelta;
              for (const ancestor of mempoolTx.ancestors || []) {
                if (!(ancestor.txid in mempool)) {
                  continue;
                }
                if (!mempool[ancestor.txid].acceleration) {
                  mempool[ancestor.txid].cpfpDirty = true;
                }
                mempool[ancestor.txid].acceleration = true;
                mempool[ancestor.txid].acceleratedBy = mempoolTx.acceleratedBy;
                mempool[ancestor.txid].acceleratedAt = mempoolTx.acceleratedAt;
                mempool[ancestor.txid].feeDelta = mempoolTx.feeDelta;
                isAcceleratedBy[ancestor.txid] = mempoolTx.acceleratedBy;
              }
            } else {
              if (mempoolTx.acceleration) {
                mempoolTx.cpfpDirty = true;
                delete mempoolTx.acceleration;
              }
            }
          } else {
            if (mempoolTx.acceleration) {
              mempoolTx.cpfpDirty = true;
              delete mempoolTx.acceleration;
            }
          }

          // online calculation of stack-of-blocks fee stats
          if (hasBlockStack && blockIndex === lastBlockIndex && feeStatsCalculator) {
            feeStatsCalculator.processNext(mempoolTx);
          }

          totalSize += mempoolTx.size;
          totalVsize += mempoolTx.vsize;
          totalWeight += mempoolTx.weight;
          totalFees += mempoolTx.fee;

          if (totalVsize <= sizeLimit) {
            transactions.push(mempoolTx);
          }
        }
      }
      if (turn.over) {
        await turn.end();
      }
      mempoolBlocks[blockIndex] = this.dataToMempoolBlocks(
        transactionIds,
        transactions,
        totalSize,
        totalWeight,
        totalFees,
        (hasBlockStack && blockIndex === lastBlockIndex && feeStatsCalculator) ? feeStatsCalculator.getRawFeeStats() : undefined,
      );
    };

    await turn.end();
    if (saveResults) {
      const deltas = this.calculateMempoolDeltas(this.mempoolBlocks, mempoolBlocks);
      // The last turn. From here to the messages about these blocks nobody else may run: a client
      // that subscribes in between would get the new blocks and then the changes to them again.
      await turn.end();
      this.mempoolBlocks = mempoolBlocks;
      this.mempoolBlockDeltas = deltas;
      this.updateAccelerationPositions(mempool, accelerations, mempoolBlocks);
    }

    return mempoolBlocks;
  }

  /**
   * Gives every transaction of a result its effective fee rate and its relatives. Runs over the
   * whole mempool after every change, so it only builds lists for clusters that are not the same
   * as last time. A turn only ends between two clusters: all members of one change together.
   *
   * @asyncUnsafe
   */
  private async $applyRatesAndClusters({ clusters, rates }: TemplateResult, candidates: GbtCandidates | undefined, turn: MainThreadTurn): Promise<void> {
    const { txByUid, ancestorsByUid, descendantsByUid } = this;
    if (this.rateByUid.length < this.nextUid) {
      this.rateByUid = new Float64Array(this.nextUid + 65536);
    }
    const rateByUid = this.rateByUid.fill(NaN);
    for (let i = 0; i < rates.length; i += 2) {
      rateByUid[rates[i]] = rates[i + 1];
    }
    const related = new Uint8Array(this.nextUid);
    for (let at = 0; at < clusters.length; at += clusters[at] + 1) {
      for (let i = at + 1; i <= at + clusters[at]; i++) {
        related[clusters[i]] = 1;
      }
    }

    const applyRate = (uid: number): void => {
      const tx = txByUid[uid];
      if (!tx) {
        return;
      }
      // Anything else is not part of this result and stays as it is.
      if (tx.uid === uid && (!candidates || candidates.txs[tx.txid])) {
        tx.cpfpDirty = false;
        if (!tx.ancestors || (!related[uid] && tx.ancestors.length)) { tx.ancestors = []; }
        if (!tx.descendants || (!related[uid] && tx.descendants.length)) { tx.descendants = []; }
        tx.bestDescendant = null;
      }
      const rate = rateByUid[uid];
      if (!Number.isNaN(rate)) {
        tx.cpfpDirty = (rate !== tx.effectiveFeePerVsize);
        tx.effectiveFeePerVsize = rate;
        tx.cpfpChecked = true;
      }
    };
    for (let uid = 1; uid < txByUid.length; uid++) {
      if (!related[uid]) {
        applyRate(uid);
      }
      if (uid % 1024 === 0 && turn.over) {
        await turn.end();
      }
    }

    const clusterAt = new Uint32Array(this.nextUid);
    let seen = 0;
    for (let at = 0; at < clusters.length; at += clusters[at] + 1) {
      if (++seen % 256 === 0 && turn.over) {
        await turn.end();
      }
      const same = this.sameCluster(clusters, at);
      for (let i = at + 1; i <= at + clusters[at]; i++) {
        applyRate(clusters[i]);
      }
      if (same) {
        for (let i = at + 1; i <= at + clusters[at]; i++) {
          const mempoolTx = txByUid[clusters[i]] as MempoolTransactionExtended;
          mempoolTx.cpfpDirty = true;
          mempoolTx.cpfpChecked = true;
          clusterAt[clusters[i]] = at + 1;
        }
        continue;
      }
      // One entry per member, shared by the lists of all its relatives. Nothing changes an
      // entry afterwards, and a copy per pair grows with the square of the cluster.
      const members: MempoolTransactionExtended[] = [];
      const relatives: Ancestor[] = [];
      for (let i = at + 1; i <= at + clusters[at]; i++) {
        const member = txByUid[clusters[i]];
        if (member) {
          members.push(member);
          relatives.push({ txid: member.txid, fee: member.fee, weight: (member.adjustedVsize * 4) });
        } else {
          logger.debug('A transaction of a cluster is missing from the mempool: ' + clusters[i]);
        }
      }
      for (let position = 0; position < members.length; position++) {
        const mempoolTx = members[position];
        const uid = mempoolTx.uid as number;
        for (let later = position + 1; later < members.length; later++) {
          const firstSeen = members[later].firstSeen;
          if (!mempoolTx.lastBoosted || (firstSeen && firstSeen > mempoolTx.lastBoosted)) {
            mempoolTx.lastBoosted = firstSeen;
          }
        }
        if (members.length > 1) {
          mempoolTx.cpfpDirty = true;
        }
        // New lists, never the old ones filled again: a reader may still hold those.
        mempoolTx.ancestors = ancestorsByUid[uid] = relatives.slice(0, position);
        mempoolTx.descendants = descendantsByUid[uid] = relatives.slice(position + 1);
        mempoolTx.cpfpChecked = true;
        // An incomplete cluster is built again next time.
        clusterAt[uid] = members.length === clusters[at] ? at + 1 : 0;
      }
    }
    this.clusters = clusters;
    this.clusterAt = clusterAt;
  }

  /** The members, their order and the lists they carry are those of the last result. */
  private sameCluster(clusters: Uint32Array, at: number): boolean {
    const before = this.clusters;
    const beforeAt = (this.clusterAt[clusters[at + 1]] || 0) - 1;
    if (beforeAt < 0) {
      return false;
    }
    for (let i = 0; i <= clusters[at]; i++) {
      if (before[beforeAt + i] !== clusters[at + i]) {
        return false;
      }
    }
    for (let i = 1; i <= clusters[at]; i++) {
      const uid = clusters[at + i];
      const tx = this.txByUid[uid];
      // A request for the relatives of a transaction writes its own lists into the mempool.
      if (!tx || tx.ancestors !== this.ancestorsByUid[uid] || tx.descendants !== this.descendantsByUid[uid]) {
        return false;
      }
    }
    return true;
  }

  /** The preview of a transaction, the same object for as long as nothing in it changes. */
  private classify(tx: MempoolTransactionExtended): TransactionClassified {
    // A transaction outside the candidates can hold a number that was given again since.
    const uid = tx.uid !== undefined && this.txByUid[tx.uid] === tx ? tx.uid : undefined;
    const known = uid === undefined ? undefined : this.classifiedByUid[uid];
    if (known && known.rate === tx.effectiveFeePerVsize && known.acc === (tx.acceleration || undefined) && known.fee === (tx.fee || 0)
      && known.time === (tx.firstSeen || undefined) && tx.flags && known.flags === tx.flags && tx.flags === Common.getTransactionFlags(tx)) {
      return known;
    }
    const classified = Common.classifyTransaction(tx);
    if (uid !== undefined) {
      this.classifiedByUid[uid] = classified;
    }
    return classified;
  }

  private dataToMempoolBlocks(transactionIds: string[], transactions: MempoolTransactionExtended[], totalSize: number, totalWeight: number, totalFees: number, feeStats?: EffectiveFeeStats ): MempoolBlockWithTransactions {
    if (!feeStats) {
      feeStats = Common.calcEffectiveFeeStatistics(transactions);
    }
    return {
      blockSize: totalSize,
      blockVSize: (totalWeight / 4), // fractional vsize to avoid rounding errors
      nTx: transactionIds.length,
      totalFees: totalFees,
      medianFee: feeStats.medianFee, // Common.percentile(transactions.map((tx) => tx.effectiveFeePerVsize), config.MEMPOOL.RECOMMENDED_FEE_PERCENTILE),
      feeRange: feeStats.feeRange, //Common.getFeesInRange(transactions, rangeLength),
      transactionIds: transactionIds,
      transactions: transactions.map((tx) => this.classify(tx)),
    };
  }

  private resetUids(): void {
    this.txByUid = [];
    this.txidMap.clear();
    this.clusterAt = new Uint32Array(0);
    this.ancestorsByUid = [];
    this.descendantsByUid = [];
    this.classifiedByUid = [];
    this.nextUid = 1;
  }

  private setUid(tx: MempoolTransactionExtended, skipSet = false): number {
    if (!this.txidMap.has(tx.txid) || !skipSet) {
      const uid = this.nextUid;
      this.nextUid++;
      this.txByUid[uid] = tx;
      this.txidMap.set(tx.txid, uid);
      tx.uid = uid;
      return uid;
    } else {
      tx.uid = this.txidMap.get(tx.txid) as number;
      return tx.uid;
    }
  }

  private getUid(tx: MempoolTransactionExtended): number | void {
    if (tx) {
      return this.txidMap.get(tx.txid);
    }
  }

  private removeUids(txs: MempoolTransactionExtended[]): void {
    for (const tx of txs) {
      const uid = this.txidMap.get(tx.txid);
      if (uid != null) {
        this.txByUid[uid] = undefined;
        this.ancestorsByUid[uid] = undefined;
        this.descendantsByUid[uid] = undefined;
        this.classifiedByUid[uid] = undefined;
        this.txidMap.delete(tx.txid);
      }
      tx.uid = undefined;
    }
  }

  private convertWorkerResult({ blocks, rates, clusters }: { blocks: number[][], rates: Map<number, number>, clusters: Map<number, number[]> }): TemplateResult {
    const flatClusters: number[] = [];
    for (const members of clusters.values()) {
      flatClusters.push(members.length, ...members);
    }
    return { blocks, blockWeights: null, rates: Array.from(rates).flat(), clusters: Uint32Array.from(flatClusters) };
  }

  /** Throws before anything is changed when a result names a transaction this process did not send. */
  private checkUids({ blocks, overflow, clusters, rates }: GbtResult): void {
    if (!ArrayBuffer.isView(clusters) || !ArrayBuffer.isView(rates)) {
      throw new Error('the compiled gbt module is not of this version, build rust/gbt again');
    }
    const txByUid = this.txByUid;
    for (const uids of [...blocks, overflow]) {
      for (let i = 0; i < uids.length; i++) {
        if (!txByUid[uids[i]]) {
          throw new Error('GBT returned a transaction with unknown uid');
        }
      }
    }
  }

  public compressTx(tx: TransactionClassified): TransactionCompressed {
    if (tx.acc) {
      return [
        tx.txid,
        tx.fee,
        tx.vsize,
        tx.value,
        Math.round((tx.rate || (tx.fee / tx.vsize)) * 100) / 100,
        tx.flags,
        tx.time || 0,
        1,
      ];
    } else {
      return [
        tx.txid,
        tx.fee,
        tx.vsize,
        tx.value,
        Math.round((tx.rate || (tx.fee / tx.vsize)) * 100) / 100,
        tx.flags,
        tx.time || 0,
      ];
    }
  }

  public compressDeltaChange(tx: TransactionClassified): MempoolDeltaChange {
    return [
      tx.txid,
      Math.round((tx.rate || (tx.fee / tx.vsize)) * 100) / 100,
      tx.flags,
      tx.acc ? 1 : 0,
    ];
  }

  // estimates and saves positions of accelerations in mining partner mempools
  private updateAccelerationPositions(mempoolCache: { [txid: string]: MempoolTransactionExtended }, accelerations: { [txid: string]: Acceleration }, mempoolBlocks: MempoolBlockWithTransactions[]): void {
    const accelerationPositions: { [txid: string]: { poolId: number, pool: string, block: number, vsize: number }[] } = {};
    // keep track of simulated mempool blocks for each active pool
    const pools: {
      [pool: string]: { name: string, block: number, vsize: number, accelerations: string[], complete: boolean };
    } = {};
    // prepare a list of accelerations in ascending order (we'll pop items off the end of the list)
    const accQueue: { acceleration: Acceleration, rate: number, vsize: number }[] = Object.values(accelerations).filter(acc => acc.txid in mempoolCache).map(acc => {
      let vsize = mempoolCache[acc.txid].vsize;
      for (const ancestor of mempoolCache[acc.txid].ancestors || []) {
        vsize += (ancestor.weight / 4);
      }
      return {
        acceleration: acc,
        rate: mempoolCache[acc.txid].effectiveFeePerVsize,
        vsize
      };
    }).sort((a, b) => a.rate - b.rate);
    // initialize the pool tracker
    for (const { acceleration }  of accQueue) {
      accelerationPositions[acceleration.txid] = [];
      for (const pool of acceleration.pools) {
        if (!pools[pool]) {
          pools[pool] = {
            name: this.pools[pool]?.name || 'unknown',
            block: 0,
            vsize: 0,
            accelerations: [],
            complete: false,
          };
        }
        pools[pool].accelerations.push(acceleration.txid);
      }
      for (const ancestor of mempoolCache[acceleration.txid].ancestors || []) {
        accelerationPositions[ancestor.txid] = [];
      }
    }

    for (const pool of Object.keys(pools)) {
      // if any pools accepted *every* acceleration, we can just use the GBT result positions directly
      if (pools[pool].accelerations.length === Object.keys(accelerations).length) {
        pools[pool].complete = true;
      }
    }

    let block = 0;
    let index = 0;
    let next = accQueue.pop();
    // build simulated blocks for each pool by taking the best option from
    // either the mempool or the list of accelerations.
    while (next && block < mempoolBlocks.length) {
      while (next && index < mempoolBlocks[block].transactions.length) {
        const nextTx = mempoolBlocks[block].transactions[index];
        if (next.rate >= (nextTx.rate || (nextTx.fee / nextTx.vsize))) {
          for (const pool of next.acceleration.pools) {
            if (pools[pool].vsize + next.vsize <= 999_000) {
              pools[pool].vsize += next.vsize;
            } else {
              pools[pool].block++;
              pools[pool].vsize = next.vsize;
            }
            // insert the acceleration into matching pool's blocks
            if (pools[pool].complete && mempoolCache[next.acceleration.txid]?.position !== undefined) {
              accelerationPositions[next.acceleration.txid].push({
                ...mempoolCache[next.acceleration.txid].position as { block: number, vsize: number },
                poolId: pool,
                pool: pools[pool].name
              });
            } else {
              accelerationPositions[next.acceleration.txid].push({
                poolId: pool,
                pool: pools[pool].name,
                block: pools[pool].block,
                vsize: pools[pool].vsize - (next.vsize / 2),
              });
            }
            // and any accelerated ancestors
            for (const ancestor of mempoolCache[next.acceleration.txid].ancestors || []) {
              if (pools[pool].complete && mempoolCache[ancestor.txid]?.position !== undefined) {
                accelerationPositions[ancestor.txid].push({
                  ...mempoolCache[ancestor.txid].position as { block: number, vsize: number },
                  poolId: pool,
                  pool: pools[pool].name,
                });
              } else {
                accelerationPositions[ancestor.txid].push({
                  poolId: pool,
                  pool: pools[pool].name,
                  block: pools[pool].block,
                  vsize: pools[pool].vsize - (next.vsize / 2),
                });
              }
            }
          }
          next = accQueue.pop();
        } else {
          // skip accelerated transactions and their CPFP ancestors
          if (accelerationPositions[nextTx.txid] == null) {
            // insert into all pools' blocks
            for (const pool of Object.keys(pools)) {
              if (pools[pool].vsize + nextTx.vsize <= 999_000) {
                pools[pool].vsize += nextTx.vsize;
              } else {
                pools[pool].block++;
                pools[pool].vsize = nextTx.vsize;
              }
            }
          }
          index++;
        }
      }
      block++;
      index = 0;
    }
    mempool.setAccelerationPositions(accelerationPositions);
  }
}

export default new MempoolBlocks();
