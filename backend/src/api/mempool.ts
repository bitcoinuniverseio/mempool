import { IntervalHistogram, monitorEventLoopDelay } from 'perf_hooks';
import config from '../config';
import bitcoinApi from './bitcoin/bitcoin-api-factory';
import { MempoolTransactionExtended, TransactionExtended, VbytesPerSecond, GbtCandidates } from '../mempool.interfaces';
import logger from '../logger';
import { Common } from './common';
import transactionUtils from './transaction-utils';
import { IBitcoinApi } from './bitcoin/bitcoin-api.interface';
import loadingIndicators from './loading-indicators';
import bitcoinClient from './bitcoin/bitcoin-client';
import bitcoinSecondClient from './bitcoin/bitcoin-second-client';
import rbfCache from './rbf-cache';
import { Acceleration } from './services/acceleration';
import accelerationApi from './services/acceleration';
import redisCache from './redis-cache';
import blocks from './blocks';
import { MempoolIndex } from './mempool-index';
import { MainThreadTurn } from './main-thread-turn';
import type { PollTiming } from './fee-api';

class Mempool {
  private inSync: boolean = false;
  private observedPollCallback?: (added: MempoolTransactionExtended[], removed: MempoolTransactionExtended[], complete: boolean, poll: PollTiming) => void;
  private syncProgressCallback?: () => void;

  public setObservedPollCallback(callback: (added: MempoolTransactionExtended[], removed: MempoolTransactionExtended[], complete: boolean, poll: PollTiming) => void): void {
    this.observedPollCallback = callback;
  }
  private mempoolCacheDelta: number = -1;
  private mempoolCache: { [txId: string]: MempoolTransactionExtended } = {};
  /** Holds the same transactions as mempoolCache: change both together. */
  private index = new MempoolIndex();
  private mempoolCandidates: { [txid: string ]: boolean } = {};
  private spendMap = new Map<string, MempoolTransactionExtended>();
  private recentlyDeleted: MempoolTransactionExtended[][] = []; // buffer of transactions deleted in recent mempool updates
  private mempoolInfo: IBitcoinApi.MempoolInfo;
  private mempoolChangedCallback: ((newMempool: {[txId: string]: MempoolTransactionExtended; }, newTransactions: MempoolTransactionExtended[],
    deletedTransactions: MempoolTransactionExtended[][], accelerationDelta: string[]) => void) | undefined;
  private $asyncMempoolChangedCallback: ((newMempool: {[txId: string]: MempoolTransactionExtended; }, mempoolSize: number, newTransactions: MempoolTransactionExtended[],
    deletedTransactions: MempoolTransactionExtended[][], accelerationDelta: string[], candidates?: GbtCandidates) => Promise<void>) | undefined;

  private accelerations: { [txId: string]: Acceleration } = {};
  private accelerationPositions: { [txid: string]: { poolId: number, pool: string, block: number, vsize: number }[] } = {};

  private txPerSecondArray: number[] = [];
  private txPerSecond: number = 0;

  private vBytesPerSecondArray: VbytesPerSecond[] = [];
  private vBytesPerSecond: number = 0;
  private mempoolProtection = 0;
  private mempoolProtectionTimer: NodeJS.Timeout | null = null;
  /**
   * After a restart the node answers while it still reads its mempool back from
   * disk. A snapshot taken then lacks most transactions, so it proves neither that
   * the others are gone nor what the fees are. Also true while the node has not said.
   */
  private nodeMempoolLoading = false;
  private latestTransactions: any[] = [];
  /**
   * When the mempool last finished an update cycle. Without this, a mempool
   * that silently stopped updating is indistinguishable from a quiet one.
   */
  private lastMempoolUpdateAt: number | null = null;
  /** How long this process could not answer anyone, whatever a slow poll was waiting for. */
  private eventLoopDelay: IntervalHistogram | null = null;

  private ESPLORA_MISSING_TX_WARNING_THRESHOLD = 100;
  private SAMPLE_TIME = 10000; // In ms
  private timer = new Date().getTime();
  private missingTxCount = 0;
  private mainLoopTimeout: number = 120000;
  private txPerSecondInterval: NodeJS.Timeout | null = null;

  public limitGBT = config.MEMPOOL.USE_SECOND_NODE_FOR_MINFEE && config.MEMPOOL.LIMIT_GBT;

  constructor() {
    // Initialize mempoolInfo here to avoid circular dependency issues
    // Use config directly instead of Common.isLiquid() to break circular dependency
    const isLiquid = config.MEMPOOL.NETWORK === 'liquid' || config.MEMPOOL.NETWORK === 'liquidtestnet';
    this.mempoolInfo = {
      loaded: false,
      size: 0,
      bytes: 0,
      usage: 0,
      total_fee: 0,
      maxmempool: 300000000,
      mempoolminfee: isLiquid ? 0.00000100 : 0.00001000,
      minrelaytxfee: isLiquid ? 0.00000100 : 0.00001000
    };
    this.txPerSecondInterval = setInterval(this.updateTxPerSecond.bind(this), 1000);
  }

  /**
   * Cleanup resources (timers, etc.)
   * This should only be called when shutting down or in test teardown
   */
  public destroy(): void {
    if (this.txPerSecondInterval) {
      clearInterval(this.txPerSecondInterval);
      this.txPerSecondInterval = null;
    }
    this.eventLoopDelay?.disable();
    this.clearProtectionTimer();
  }

  /**
   * Return true if we should leave resources available for mempool tx caching
   */
  public hasPriority(): boolean {
    if (this.inSync) {
      return false;
    } else {
      return this.mempoolCacheDelta == -1 || this.mempoolCacheDelta > 25;
    }
  }

  public isInSync(): boolean {
    return this.inSync;
  }

  public setOutOfSync(): void {
    this.inSync = false;
    loadingIndicators.setProgress('mempool', 99);
  }

  public getLatestTransactions() {
    return this.latestTransactions;
  }

  public setMempoolChangedCallback(fn: (newMempool: { [txId: string]: MempoolTransactionExtended; },
    newTransactions: MempoolTransactionExtended[], deletedTransactions: MempoolTransactionExtended[][], accelerationDelta: string[]) => void): void {
    this.mempoolChangedCallback = fn;
  }

  /**
   * Called for each slice fetched while the mempool is out of sync, so a
   * long initial or post-outage sync counts as progress to the main loop
   * watchdog instead of looking like a stuck run.
   */
  public setSyncProgressCallback(fn: () => void): void {
    this.syncProgressCallback = fn;
  }

  public setAsyncMempoolChangedCallback(fn: (newMempool: { [txId: string]: MempoolTransactionExtended; }, mempoolSize: number,
    newTransactions: MempoolTransactionExtended[], deletedTransactions: MempoolTransactionExtended[][], accelerationDelta: string[],
    candidates?: GbtCandidates) => Promise<void>): void {
    this.$asyncMempoolChangedCallback = fn;
  }

  public getMempool(): { [txid: string]: MempoolTransactionExtended } {
    return this.mempoolCache;
  }

  /** How many transactions the mempool holds, without listing them. */
  public getSize(): number {
    return this.index.size;
  }

  public removeTransaction(txid: string): void {
    delete this.mempoolCache[txid];
    this.index.delete(txid);
  }

  public getSpendMap(): Map<string, MempoolTransactionExtended> {
    return this.spendMap;
  }

  public getFromSpendMap(txid, index): MempoolTransactionExtended | void {
    return this.spendMap.get(`${txid}:${index}`);
  }

  /** @asyncUnsafe */
  public async $setMempool(mempoolData: { [txId: string]: MempoolTransactionExtended }) {
    this.mempoolCache = mempoolData;
    this.index.rebuild(Object.keys(mempoolData));
    let count = 0;
    const redisTimer = Date.now();
    if (config.MEMPOOL.CACHE_ENABLED && config.REDIS.ENABLED) {
      logger.debug(`Migrating ${Object.keys(this.mempoolCache).length} transactions from disk cache to Redis cache`);
    }
    for (const txid of Object.keys(this.mempoolCache)) {
      if (!this.mempoolCache[txid].adjustedVsize || this.mempoolCache[txid].sigops == null || this.mempoolCache[txid].effectiveFeePerVsize == null) {
        this.mempoolCache[txid] = transactionUtils.extendMempoolTransaction(this.mempoolCache[txid]);
      }
      if (this.mempoolCache[txid].order == null) {
        this.mempoolCache[txid].order = transactionUtils.txidToOrdering(txid);
      }
      for (const vin of this.mempoolCache[txid].vin) {
        transactionUtils.addInnerScriptsToVin(vin);
      }
      count++;
      if (config.MEMPOOL.CACHE_ENABLED && config.REDIS.ENABLED) {
        await redisCache.$addTransaction(this.mempoolCache[txid]);
      }
      this.mempoolCache[txid].flags = Common.getTransactionFlags(this.mempoolCache[txid]);
      this.mempoolCache[txid].cpfpChecked = false;
      this.mempoolCache[txid].cpfpDirty = true;
      this.mempoolCache[txid].cpfpUpdated = undefined;
    }
    if (config.MEMPOOL.CACHE_ENABLED && config.REDIS.ENABLED) {
      await redisCache.$flushTransactions();
      logger.debug(`Finished migrating cache transactions in ${((Date.now() - redisTimer) / 1000).toFixed(2)} seconds`);
    }
    if (this.mempoolChangedCallback) {
      this.mempoolChangedCallback(this.mempoolCache, [], [], []);
    }
    if (this.$asyncMempoolChangedCallback) {
      await this.$asyncMempoolChangedCallback(this.mempoolCache, count, [], [], [], this.limitGBT ? { txs: {}, added: [], removed: [] } : undefined);
    }
    this.addToSpendMap(Object.values(this.mempoolCache));
  }

  public async $reloadMempool(expectedCount: number): Promise<MempoolTransactionExtended[]> {
    let count = 0;
    let done = false;
    let last_txid;
    const newTransactions: MempoolTransactionExtended[] = [];
    loadingIndicators.setProgress('mempool', count / expectedCount * 100);
    while (!done) {
      try {
        const result = await bitcoinApi.$getAllMempoolTransactions(last_txid, config.ESPLORA.BATCH_QUERY_BASE_SIZE);
        if (result) {
          for (const tx of result) {
            const extendedTransaction = transactionUtils.extendMempoolTransaction(tx);
            if (!this.mempoolCache[extendedTransaction.txid]) {
              newTransactions.push(extendedTransaction);
              this.mempoolCache[extendedTransaction.txid] = extendedTransaction;
              this.index.add(extendedTransaction.txid);
            }
            count++;
          }
          logger.info(`Fetched ${count} of ${expectedCount} mempool transactions from esplora`);
          if (result.length > 0) {
            last_txid = result[result.length - 1].txid;
          } else {
            done = true;
          }
          if (Math.floor((count / expectedCount) * 100) < 100) {
            loadingIndicators.setProgress('mempool', count / expectedCount * 100);
          }
        } else {
          done = true;
        }
      } catch(err) {
        logger.err('failed to fetch bulk mempool transactions from esplora');
      }
    }
    logger.info(`Done inserting loaded mempool transactions into local cache`);
    return newTransactions;
  }

  public getMempoolCandidates(): { [txid: string]: boolean } {
    return this.mempoolCandidates;
  }

  /** @asyncUnsafe */
  public async $updateMemPoolInfo() {
    this.mempoolInfo = await this.$getMempoolInfo();
  }

  /** Null until the first update cycle finishes. */
  public getLastMempoolUpdateAt(): number | null {
    return this.lastMempoolUpdateAt;
  }

  public getMempoolInfo(): IBitcoinApi.MempoolInfo {
    return this.mempoolInfo;
  }

  public getTxPerSecond(): number {
    return this.txPerSecond;
  }

  public getVBytesPerSecond(): number {
    return this.vBytesPerSecond;
  }

  public getFirstSeenForTransactions(txIds: string[]): number[] {
    const txTimes: number[] = [];
    txIds.forEach((txId: string) => {
      const tx = this.mempoolCache[txId];
      if (tx && tx.firstSeen) {
        txTimes.push(tx.firstSeen);
      } else {
        txTimes.push(0);
      }
    });
    return txTimes;
  }

  /**
   * `snapshotAt` is when the node was asked for `transactions`. What this poll
   * publishes is only as fresh as that, however long the poll then takes.
   *
   * @asyncUnsafe
   */
  public async $updateMempool(transactions: string[], accelerations: Record<string, Acceleration> | null, minFeeMempool: string[], minFeeTip: number, pollRate: number, snapshotAt: number = Date.now()): Promise<void> {
    logger.debug(`Updating mempool...`);

    // warn if this run stalls the main loop for more than 2 minutes
    const timer = this.startTimer();

    // The stall timer belongs to this run only; clear it on every exit path.
    try {
      await this.$runUpdateMempool(timer, transactions, accelerations, minFeeMempool, minFeeTip, pollRate, snapshotAt);
    } finally {
      this.clearTimer(timer);
    }
  }

  /** @asyncUnsafe */
  private async $runUpdateMempool(timer, transactions: string[], accelerations: Record<string, Acceleration> | null, minFeeMempool: string[], minFeeTip: number, pollRate: number, snapshotAt: number): Promise<void> {
    const start = new Date().getTime();
    this.eventLoopDelay ??= monitorEventLoopDelay({ resolution: 20 });
    this.eventLoopDelay.enable();
    this.eventLoopDelay.reset();
    let hasChange: boolean = false;
    // As the node stated it before this snapshot was taken.
    const nodeLoading = this.nodeMempoolLoading;
    const currentMempoolSize = this.index.size;
    this.updateTimerProgress(timer, 'got raw mempool');
    const diff = transactions.length - currentMempoolSize;
    let newTransactions: MempoolTransactionExtended[] = [];
    // Snapshot txids the node confirmed it no longer holds by the time they were fetched.
    let departed = 0;
    // Why a slow or incomplete poll was one, for the log lines below.
    const reading = { slowestMs: 0, failedBatches: 0, oneByOne: 0, held: 0, unanswered: 0 };

    this.mempoolCacheDelta = Math.abs(diff);

    if (!this.inSync) {
      loadingIndicators.setProgress('mempool', currentMempoolSize / transactions.length * 100);
    }

    // https://github.com/mempool/mempool/issues/3283
    const logEsplora404 = (missingTxCount, threshold, time) => {
      const log = `In the past ${time / 1000} seconds, esplora tx API replied ${missingTxCount} times with a 404 error code while updating nodejs backend mempool`;
      if (missingTxCount >= threshold) {
        logger.warn(log);
      } else if (missingTxCount > 0) {
        logger.debug(log);
      }
    };

    let intervalTimer = Date.now();

    this.index.beginSnapshot();
    let loaded = false;
    if (config.MEMPOOL.BACKEND === 'esplora' && currentMempoolSize < transactions.length * 0.5 && transactions.length > 20_000) {
      this.inSync = false;
      logger.info(`Missing ${transactions.length - currentMempoolSize} mempool transactions, attempting to reload in bulk from esplora`);
      try {
        newTransactions = await this.$reloadMempool(transactions.length);
        if (config.REDIS.ENABLED) {
          for (const tx of newTransactions) {
            await redisCache.$addTransaction(tx);
          }
        }
        for (const txid of transactions) {
          this.index.list(txid);
        }
        loaded = true;
      } catch (e) {
        logger.err('failed to load mempool in bulk from esplora, falling back to fetching individual transactions');
      }
    }

    if (!loaded) {
      const remainingTxids: string[] = [];
      const turn = new MainThreadTurn();
      for (let i = 0; i < transactions.length; i++) {
        if (!this.index.list(transactions[i])) {
          remainingTxids.push(transactions[i]);
        }
        if (i % 1024 === 1023 && turn.over) {
          await turn.end();
        }
      }
      // The esplora bound is a query size. Against Core the batched read takes a
      // post-block backlog in one pass instead of one time-limited slice per poll.
      const sliceLength = config.MEMPOOL.BACKEND === 'esplora' ? config.ESPLORA.BATCH_QUERY_BASE_SIZE : 5000;
      const retried = new Set<string>();
      const firstReads = remainingTxids.length;
      // A cursor rather than a slice count: txids queued for a second read extend the list.
      for (let cursor = 0; cursor < remainingTxids.length;) {
        const slice = remainingTxids.slice(cursor, cursor + sliceLength);
        cursor += slice.length;
        const { txs, gone } = await this.$readSnapshotTransactions(slice, reading);
        departed += gone.size;
        logger.debug(`fetched ${txs.length} transactions`);
        this.updateTimerProgress(timer, 'fetched new transactions');
        if (!this.inSync && txs.length) {
          this.syncProgressCallback?.();
        }

        for (const transaction of txs) {
          this.mempoolCache[transaction.txid] = transaction;
          this.index.add(transaction.txid);
          this.index.list(transaction.txid);
          if (this.inSync) {
            this.txPerSecondArray.push(new Date().getTime());
            this.vBytesPerSecondArray.push({
              unixTime: new Date().getTime(),
              vSize: transaction.vsize,
            });
          }
          hasChange = true;
          newTransactions.push(transaction);

          if (config.REDIS.ENABLED) {
            await redisCache.$addTransaction(transaction);
          }
        }

        if (txs.length + gone.size < slice.length) {
          const missing = slice.length - txs.length - gone.size;
          if (config.MEMPOOL.BACKEND === 'esplora') {
            this.missingTxCount += missing;
          }
          logger.debug(`Error finding ${missing} transactions in the mempool: `);
          const unfetched = await this.$classifyUnfetched(slice.filter(txid => !this.mempoolCache[txid] && !gone.has(txid)));
          departed += unfetched.departed;
          reading.unanswered += unfetched.unanswered;
          // The node still holds these, so the read failed for a passing reason: read them once more in this poll.
          for (const txid of unfetched.held) {
            if (!retried.has(txid)) {
              retried.add(txid);
              remainingTxids.push(txid);
            } else {
              reading.held++;
            }
          }
        }

        if (Date.now() - intervalTimer > Math.max(pollRate * 2, 5_000)) {
          if (this.inSync && cursor >= firstReads) {
            // Only second reads are left. They are few, and without them this poll cannot be
            // complete: a slow first read used to end here and leave fees to expire.
            intervalTimer = Date.now();
          } else if (this.inSync) {
            // Break and restart mempool loop if we spend too much time processing
            // new transactions that may lead to falling behind on block height
            logger.debug('Breaking mempool loop because the 5s time limit exceeded.');
            break;
          } else {
            const progress = (currentMempoolSize + newTransactions.length) / transactions.length * 100;
            logger.debug(`Mempool is synchronizing. Processed ${newTransactions.length}/${diff} txs (${Math.round(progress)}%)`);
            if (Math.floor(progress) < 100) {
              loadingIndicators.setProgress('mempool', progress);
            }
            intervalTimer = Date.now();
          }
        }
      }
    }

    // Reset esplora 404 counter and log a warning if needed
    const elapsedTime = new Date().getTime() - this.timer;
    if (elapsedTime > this.SAMPLE_TIME) {
      logEsplora404(this.missingTxCount, this.ESPLORA_MISSING_TX_WARNING_THRESHOLD, elapsedTime);
      this.timer = new Date().getTime();
      this.missingTxCount = 0;
    }

    // The node is whole again: its snapshot can be trusted without waiting out the timer.
    if (this.mempoolProtection === 1 && !nodeLoading && transactions.length / currentMempoolSize > 0.80) {
      this.clearProtectionTimer();
      this.mempoolProtection = 2;
      logger.notice(`Mempool clear protection ended early, the node has loaded its mempool: ${transactions.length} transactions.`);
    }

    // Prevent mempool from clear on bitcoind restart by delaying the deletion
    if (this.mempoolProtection === 0
      && currentMempoolSize > 20000
      && transactions.length / currentMempoolSize <= 0.80
    ) {
      this.mempoolProtection = 1;
      this.inSync = false;
      logger.warn(`Mempool clear protection triggered because transactions.length: ${transactions.length} and currentMempoolSize: ${currentMempoolSize}.`);
      this.clearProtectionTimer();
      this.mempoolProtectionTimer = setTimeout(() => {
        this.mempoolProtectionTimer = null;
        this.mempoolProtection = 2;
        logger.warn('Mempool clear protection ended, normal operation resumed.');
      }, 1000 * 60 * config.MEMPOOL.CLEAR_PROTECTION_MINUTES);
    }

    const deletedTransactions: MempoolTransactionExtended[] = [];

    if (this.mempoolProtection !== 1 && !nodeLoading) {
      this.mempoolProtection = 0;
      // Delete evicted transactions from mempool
      for (const txid of this.index.unlisted()) {
        deletedTransactions.push(this.mempoolCache[txid]);
      }
      for (const tx of deletedTransactions) {
        // The old RBF cache retained this shared object. Freeze its final complete DTO
        // before the mempool releases ownership; immutable body storage must not lose annotations.
        rbfCache.freezeLiveBody(tx);
        this.removeTransaction(tx.txid);
      }
    }

    const readDone = Date.now();
    const candidates = await this.getNextCandidates(minFeeMempool, minFeeTip, deletedTransactions);

    const newMempoolSize = currentMempoolSize + newTransactions.length - deletedTransactions.length;
    const newTransactionsStripped = newTransactions.map((tx) => Common.stripTransaction(tx));
    this.latestTransactions = newTransactionsStripped.concat(this.latestTransactions).slice(0, 6);

    const accelerationDelta = accelerations != null ? await this.updateAccelerations(accelerations) : [];
    if (accelerationDelta.length) {
      hasChange = true;
    }

    this.mempoolCacheDelta = Math.abs(transactions.length - newMempoolSize);

    const candidatesChanged = candidates?.added?.length || candidates?.removed?.length;

    this.recentlyDeleted.unshift(deletedTransactions);
    this.recentlyDeleted.length = Math.min(this.recentlyDeleted.length, 10); // truncate to the last 10 mempool updates

    if (this.mempoolChangedCallback && (hasChange || newTransactions.length || deletedTransactions.length)) {
      this.mempoolChangedCallback(this.mempoolCache, newTransactions, this.recentlyDeleted, accelerationDelta);
    }
    if (this.$asyncMempoolChangedCallback && (hasChange || newTransactions.length || deletedTransactions.length || candidatesChanged)) {
      this.updateTimerProgress(timer, 'running async mempool callback');
      await this.$asyncMempoolChangedCallback(this.mempoolCache, newMempoolSize, newTransactions, this.recentlyDeleted, accelerationDelta, candidates);
      this.updateTimerProgress(timer, 'completed async mempool callback');
    }

    const callbacksDone = Date.now();

    // Every snapshot txid is either cached or confirmed gone from the node's mempool.
    const accounted = transactions.length - departed === newMempoolSize;
    const complete = accounted && !nodeLoading;
    if (this.inSync && nodeLoading) {
      logger.info(`Mempool poll not used as complete: the node is still loading its mempool, or did not say (${transactions.length} transactions so far)`);
    } else if (this.inSync && !complete) {
      logger.info(`Mempool poll incomplete: ${transactions.length - departed - newMempoolSize} of ${transactions.length} snapshot transactions unaccounted for (${departed} departed, ${reading.held} held but unreadable, ${reading.unanswered} unanswered)`);
    }
    if (!this.inSync && complete) {
      this.inSync = true;
      logger.notice('The mempool is now in sync!');
      loadingIndicators.setProgress('mempool', 100);
    }

    // Update Redis cache
    if (config.REDIS.ENABLED) {
      await redisCache.$flushTransactions();
      await redisCache.$removeTransactions(deletedTransactions.map(tx => tx.txid));
      // Like below, unsaved history must not cost the poll its observation.
      await rbfCache.saveDue();
    } else {
      // Replacement history goes to disk. A busy disk held this poll for minutes, which left
      // fees without a fresh mempool and took them offline, so nothing here waits for it.
      rbfCache.saveInBackground();
    }

    const completedAt = Date.now();
    this.observedPollCallback?.(newTransactions, deletedTransactions, this.mempoolProtection !== 1 && complete, { snapshotAt, completedAt });
    this.lastMempoolUpdateAt = completedAt;

    const end = new Date().getTime();
    const time = end - start;
    if (this.inSync && time > 10_000) {
      logger.info(`Mempool poll took ${time} ms: ${readDone - start} ms reading ${newTransactions.length} new and removing ${deletedTransactions.length}, ${end - readDone} ms publishing (${callbacksDone - readDone} ms templates and clients), longest event loop delay ${Math.round((this.eventLoopDelay?.max ?? 0) / 1e6)} ms, from a snapshot now ${end - snapshotAt} ms old; slowest batch ${reading.slowestMs} ms, ${reading.failedBatches} failed batches, ${reading.oneByOne} read one by one`);
    }
    logger.debug(`Mempool updated in ${time / 1000} seconds. New size: ${this.index.size} (${diff > 0 ? '+' + diff : diff})`);
  }

  public getAccelerations(): { [txid: string]: Acceleration } {
    return this.accelerations;
  }

  public updateAccelerations(newAccelerationMap: Record<string, Acceleration>): string[] {
    try {
      const accelerationDelta = accelerationApi.getAccelerationDelta(this.accelerations, newAccelerationMap);
      this.accelerations = newAccelerationMap;
      return accelerationDelta;
    } catch (e: any) {
      logger.debug(`Failed to update accelerations: ` + (e instanceof Error ? e.message : e));
      return [];
    }
  }

  public getNextCandidates(minFeeTransactions: string[], blockHeight: number, deletedTransactions: MempoolTransactionExtended[]): GbtCandidates | undefined {
    if (this.limitGBT) {
      const deletedTxsMap = {};
      for (const tx of deletedTransactions) {
        deletedTxsMap[tx.txid] = tx;
      }
      const newCandidateTxMap = {};
      for (const txid of minFeeTransactions) {
        if (this.mempoolCache[txid]) {
          newCandidateTxMap[txid] = true;
        }
      }
      const accelerations = this.getAccelerations();
      for (const txid of Object.keys(accelerations)) {
        if (this.mempoolCache[txid]) {
          newCandidateTxMap[txid] = true;
        }
      }
      const removed: MempoolTransactionExtended[] = [];
      const added: MempoolTransactionExtended[] = [];
      // don't prematurely remove txs included in a new block
      if (blockHeight > blocks.getCurrentBlockHeight()) {
        for (const txid of Object.keys(this.mempoolCandidates)) {
          newCandidateTxMap[txid] = true;
        }
      } else {
        for (const txid of Object.keys(this.mempoolCandidates)) {
          if (!newCandidateTxMap[txid]) {
            if (this.mempoolCache[txid]) {
              removed.push(this.mempoolCache[txid]);
              this.mempoolCache[txid].effectiveFeePerVsize = this.mempoolCache[txid].adjustedFeePerVsize;
              this.mempoolCache[txid].ancestors = [];
              this.mempoolCache[txid].descendants = [];
              this.mempoolCache[txid].bestDescendant = null;
              this.mempoolCache[txid].cpfpChecked = false;
              this.mempoolCache[txid].cpfpUpdated = undefined;
            } else if (deletedTxsMap[txid]) {
              removed.push(deletedTxsMap[txid]);
            }
          }
        }
      }

      for (const txid of Object.keys(newCandidateTxMap)) {
        if (!this.mempoolCandidates[txid]) {
          added.push(this.mempoolCache[txid]);
        }
      }

      this.mempoolCandidates = newCandidateTxMap;
      return {
        txs: this.mempoolCandidates,
        added,
        removed
      };
    }
  }

  setAccelerationPositions(positions: { [txid: string]: { poolId: number, pool: string, block: number, vsize: number }[] }): void {
    this.accelerationPositions = positions;
  }

  getAccelerationPositions(txid: string): { [pool: number]: { poolId: number, pool: string, block: number, vsize: number } } | undefined {
    return this.accelerationPositions[txid];
  }

  /**
   * Against Core, reads the snapshot's new transactions in batches and then
   * one by one for whatever a batch did not return. A block is followed by
   * thousands of new transactions; two round trips each cannot keep up.
   *
   * @asyncUnsafe
   */
  private async $readSnapshotTransactions(txids: string[], reading: { slowestMs: number; failedBatches: number; oneByOne: number }): Promise<{ txs: MempoolTransactionExtended[]; gone: Set<string> }> {
    if (config.MEMPOOL.BACKEND === 'esplora' || !bitcoinApi.$getMempoolTransactionsBatched || txids.length < 8) {
      return { txs: await transactionUtils.$getMempoolTransactionsExtended(txids, false, false, false), gone: new Set() };
    }
    const read = await bitcoinApi.$getMempoolTransactionsBatched(txids);
    reading.slowestMs = Math.max(reading.slowestMs, read.slowestMs);
    reading.failedBatches += read.failedBatches;
    const txs = read.transactions.map(tx => transactionUtils.extendMempoolTransaction(tx));
    const gone = new Set(read.departed);
    const answered = new Set(txs.map(tx => tx.txid));
    const rest = txids.filter(txid => !answered.has(txid) && !gone.has(txid));
    reading.oneByOne += rest.length;
    return { txs: rest.length ? txs.concat(await transactionUtils.$getMempoolTransactionsExtended(rest, false, false, false)) : txs, gone };
  }

  /**
   * Sorts unfetched snapshot txids by what the node says about them now.
   * departed: no longer in its mempool (-5) - replaced, evicted or mined after the snapshot.
   * held: still in its mempool, so the failed read is worth one more attempt.
   * Any other answer leaves the txid unaccounted for, so the poll stays incomplete.
   */
  private async $classifyUnfetched(txids: string[]): Promise<{ departed: number; held: string[]; unanswered: number }> {
    const checked = txids.slice(0, 500);
    const answers = await Promise.allSettled(checked.map(txid => bitcoinClient.getMempoolEntry(txid)));
    const departed = answers.filter(answer => answer.status === 'rejected' && answer.reason?.code === -5).length;
    const held = checked.filter((_txid, index) => answers[index].status === 'fulfilled');
    return { departed, held, unanswered: txids.length - departed - held.length };
  }

  private startTimer() {
    const state: any = {
      start: Date.now(),
      progress: 'begin $updateMempool',
      timer: null,
    };
    // Repeats until cleared: a run that stays stuck keeps saying so, instead
    // of one line two minutes in and then silence for the rest of the stall.
    state.timer = setInterval(() => {
      logger.err(`$updateMempool stalled at "${state.progress}" for ${Math.round((Date.now() - state.start) / 1000)} s`);
    }, this.mainLoopTimeout);
    return state;
  }

  private updateTimerProgress(state, msg) {
    state.progress = msg;
  }

  private clearTimer(state) {
    if (state.timer) {
      clearInterval(state.timer);
    }
  }

  public handleRbfTransactions(rbfTransactions: { [txid: string]: { replaced: MempoolTransactionExtended[], replacedBy: TransactionExtended }}): void {
    for (const rbfTransaction in rbfTransactions) {
      if (rbfTransactions[rbfTransaction].replacedBy && rbfTransactions[rbfTransaction]?.replaced?.length) {
        // Store replaced transactions
        rbfCache.add(rbfTransactions[rbfTransaction].replaced, transactionUtils.extendMempoolTransaction(rbfTransactions[rbfTransaction].replacedBy));
      }
    }
  }

  public addToSpendMap(transactions: MempoolTransactionExtended[]): void {
    for (const tx of transactions) {
      for (const vin of tx.vin) {
        this.spendMap.set(`${vin.txid}:${vin.vout}`, tx);
      }
    }
  }

  public removeFromSpendMap(transactions: TransactionExtended[]): void {
    for (const tx of transactions) {
      for (const vin of tx.vin) {
        const key = `${vin.txid}:${vin.vout}`;
        if (this.spendMap.get(key)?.txid === tx.txid) {
          this.spendMap.delete(key);
        }
      }
    }
  }

  private updateTxPerSecond() {
    const nowMinusTimeSpan = new Date().getTime() - (1000 * config.STATISTICS.TX_PER_SECOND_SAMPLE_PERIOD);
    this.txPerSecondArray = this.txPerSecondArray.filter((unixTime) => unixTime > nowMinusTimeSpan);
    this.txPerSecond = this.txPerSecondArray.length / config.STATISTICS.TX_PER_SECOND_SAMPLE_PERIOD || 0;

    this.vBytesPerSecondArray = this.vBytesPerSecondArray.filter((data) => data.unixTime > nowMinusTimeSpan);
    if (this.vBytesPerSecondArray.length) {
      this.vBytesPerSecond = Math.round(
        this.vBytesPerSecondArray.map((data) => data.vSize).reduce((a, b) => a + b) / config.STATISTICS.TX_PER_SECOND_SAMPLE_PERIOD
      );
    }
  }

  private clearProtectionTimer(): void {
    if (this.mempoolProtectionTimer) {
      clearTimeout(this.mempoolProtectionTimer);
      this.mempoolProtectionTimer = null;
    }
  }

  private $getMempoolInfo() {
    // Snapshots come from the first node, so only its answer counts here.
    this.nodeMempoolLoading = true;
    const firstNode = bitcoinClient.getMempoolInfo().then((info) => {
      this.nodeMempoolLoading = info.loaded === false;
      return info;
    });
    if (config.MEMPOOL.USE_SECOND_NODE_FOR_MINFEE) {
      return Promise.all([
        firstNode,
        bitcoinSecondClient.getMempoolInfo()
      ]).then(([mempoolInfo, secondMempoolInfo]) => {
        mempoolInfo.maxmempool = secondMempoolInfo.maxmempool;
        mempoolInfo.mempoolminfee = secondMempoolInfo.mempoolminfee;
        mempoolInfo.minrelaytxfee = secondMempoolInfo.minrelaytxfee;
        return mempoolInfo;
      });
    }
    return firstNode;
  }
}

export default new Mempool();
