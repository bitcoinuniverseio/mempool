import * as fs from 'fs';
const fsPromises = fs.promises;
import cluster from 'cluster';
import memPool from './mempool';
import blocks from './blocks';
import logger from '../logger';
import config from '../config';
import { TransactionExtended } from '../mempool.interfaces';
import { Common } from './common';
import rbfCache from './rbf-cache';
import { TaskDrain } from './task-drain';
import { isTransientDiskError, RbfSnapshotError, rbfRestoreState } from './rbf-snapshot';
import { RbfRawBackingCandidate } from './rbf-raw-backing';
import { RbfGenerationPublisher } from './rbf-generation';
import { readRbfHistoryManifest } from './rbf-history-manifest';
import { join, relative } from 'path';

class DiskCache {
  private readonly work = new TaskDrain();

  public drain(): Promise<void> { return this.work.drain(); }
  private cacheSchemaVersion = 3;

  private static TMP_FILE_NAME = config.MEMPOOL.CACHE_DIR + '/tmp-cache.json';
  private static TMP_FILE_NAMES = config.MEMPOOL.CACHE_DIR + '/tmp-cache{number}.json';
  private static FILE_NAME = config.MEMPOOL.CACHE_DIR + '/cache.json';
  private static FILE_NAMES = config.MEMPOOL.CACHE_DIR + '/cache{number}.json';
  private static RBF_FILE_NAME = config.MEMPOOL.CACHE_DIR + '/rbfcache.json';
  private static CHUNK_FILES = 25;
  private isWritingCache = false;
  private savingCache: Promise<void> | null = null;
  private ignoreBlocksCache = false;

  private semaphore: { resume: (() => void)[], locks: number } = {
    resume: [],
    locks: 0,
  };

  constructor() {
    if (!cluster.isPrimary || !config.MEMPOOL.CACHE_ENABLED) {
      return;
    }
    // The server owns signal handling and saves only after writers drain.
  }

  /** @asyncSafe */
  $saveCacheToDisk(sync: boolean = false): Promise<void> {
    if (!this.savingCache) {
      this.savingCache = this.work.track(this.saveCacheToDisk(sync)).finally(() => { this.savingCache = null; });
    }
    return this.savingCache;
  }

  /** @asyncSafe */
  private async saveCacheToDisk(sync: boolean): Promise<void> {
    if (!cluster.isPrimary || !config.MEMPOOL.CACHE_ENABLED) {
      return;
    }
    if (this.isWritingCache) {
      logger.debug('Saving cache already in progress. Skipping.');
      return;
    }
    try {
      logger.debug(`Writing mempool and blocks data to disk cache (${ sync ? 'sync' : 'async' })...`);
      this.isWritingCache = true;

      const mempool = memPool.getMempool();
      const mempoolArray: TransactionExtended[] = [];
      for (const tx in mempool) {
        if (mempool[tx]) {
          mempoolArray.push(mempool[tx]);
        }
      }

      Common.shuffleArray(mempoolArray);

      const chunkSize = Math.ceil(mempoolArray.length / DiskCache.CHUNK_FILES);

      if (sync) {
        fs.writeFileSync(DiskCache.TMP_FILE_NAME, JSON.stringify({
          network: config.MEMPOOL.NETWORK,
          cacheSchemaVersion: this.cacheSchemaVersion,
          blocks: blocks.getBlocks(),
          blockSummaries: blocks.getBlockSummaries(),
          mempool: {},
          mempoolArray: mempoolArray.splice(0, chunkSize),
        }), { flag: 'w' });
        for (let i = 1; i < DiskCache.CHUNK_FILES; i++) {
          fs.writeFileSync(DiskCache.TMP_FILE_NAMES.replace('{number}', i.toString()), JSON.stringify({
            mempool: {},
            mempoolArray: mempoolArray.splice(0, chunkSize),
          }), { flag: 'w' });
        }

        fs.renameSync(DiskCache.TMP_FILE_NAME, DiskCache.FILE_NAME);
        for (let i = 1; i < DiskCache.CHUNK_FILES; i++) {
          fs.renameSync(DiskCache.TMP_FILE_NAMES.replace('{number}', i.toString()), DiskCache.FILE_NAMES.replace('{number}', i.toString()));
        }
      } else {
        await this.$yield();
        await fsPromises.writeFile(DiskCache.TMP_FILE_NAME, JSON.stringify({
          network: config.MEMPOOL.NETWORK,
          cacheSchemaVersion: this.cacheSchemaVersion,
          blocks: blocks.getBlocks(),
          blockSummaries: blocks.getBlockSummaries(),
          mempool: {},
          mempoolArray: mempoolArray.splice(0, chunkSize),
        }), { flag: 'w' });
        for (let i = 1; i < DiskCache.CHUNK_FILES; i++) {
          await this.$yield();
          await fsPromises.writeFile(DiskCache.TMP_FILE_NAMES.replace('{number}', i.toString()), JSON.stringify({
            mempool: {},
            mempoolArray: mempoolArray.splice(0, chunkSize),
          }), { flag: 'w' });
        }

        await fsPromises.rename(DiskCache.TMP_FILE_NAME, DiskCache.FILE_NAME);
        for (let i = 1; i < DiskCache.CHUNK_FILES; i++) {
          await fsPromises.rename(DiskCache.TMP_FILE_NAMES.replace('{number}', i.toString()), DiskCache.FILE_NAMES.replace('{number}', i.toString()));
        }
      }

      logger.debug('Mempool and blocks data saved to disk cache');
      this.isWritingCache = false;
    } catch (e) {
      logger.warn('Error writing to cache file: ' + (e instanceof Error ? e.message : e));
      this.isWritingCache = false;
      throw e;
    }

    // Preserve a rejected/partially restored file. New observations cannot replace retained history.
    if (rbfRestoreState.unavailable) { return; }
    try {
      logger.debug('Writing rbf data to disk cache (async)...');
      this.isWritingCache = true;
      await rbfCache.saveHistory(config.MEMPOOL.CACHE_DIR, config.MEMPOOL.NETWORK);
      logger.debug('Rbf data saved to disk cache');
      this.isWritingCache = false;
    } catch (e) {
      logger.warn('Error writing rbf data to cache file: ' + (e instanceof Error ? e.message : e));
      this.isWritingCache = false;
      throw e;
    }
  }

  wipeCache(): void {
    logger.notice(`Wiping nodejs backend cache/cache*.json files`);
    try {
      fs.unlinkSync(DiskCache.FILE_NAME);
    } catch (e: any) {
      if (e?.code !== 'ENOENT') {
        logger.err(`Cannot wipe cache file ${DiskCache.FILE_NAME}. Exception ${JSON.stringify(e)}`);
      }
    }

    for (let i = 1; i < DiskCache.CHUNK_FILES; i++) {
      const filename = DiskCache.FILE_NAMES.replace('{number}', i.toString());
      try {
        fs.unlinkSync(filename);
      } catch (e: any) {
        if (e?.code !== 'ENOENT') {
          logger.err(`Cannot wipe cache file ${filename}. Exception ${JSON.stringify(e)}`);
        }
      }
    }
  }

  wipeRbfCache() {
    logger.notice(`Wipping nodejs backend cache/rbfcache.json file`);

    try {
      fs.unlinkSync(DiskCache.RBF_FILE_NAME);
    } catch (e: any) {
      if (e?.code !== 'ENOENT') {
        logger.err(`Cannot wipe cache file ${DiskCache.RBF_FILE_NAME}. Exception ${JSON.stringify(e)}`);
      }
    }
  }

  /**
   * With historyInBackground it returns as soon as the mempool and blocks are there. The history of
   * replaced transactions follows; until then rbfRestoreState says that it is still being restored.
   * @asyncSafe
   */
  $loadMempoolCache(historyInBackground = false): Promise<void> { return this.work.track(this.loadMempoolCache(historyInBackground)); }

  /** @asyncSafe */
  private async loadMempoolCache(historyInBackground: boolean): Promise<void> {
    if (!config.MEMPOOL.CACHE_ENABLED) {
      return;
    }
    if (!rbfRestoreState.beginRestore()) { return; }
    try {
      const start = Date.now();
      let data: any = {};
      const cacheData = fs.readFileSync(DiskCache.FILE_NAME, 'utf8');
      if (cacheData) {
        logger.info('Restoring mempool and blocks data from disk cache');
        data = JSON.parse(cacheData);
        if (data.cacheSchemaVersion === undefined || data.cacheSchemaVersion !== this.cacheSchemaVersion) {
          logger.notice('Disk cache contains an outdated schema version. Clearing it and skipping the cache loading.');
          this.wipeCache();
          throw new Error('Ordinary disk cache failed schema or network validation.');
        }
        if (data.network && data.network !== config.MEMPOOL.NETWORK) {
          logger.notice('Disk cache contains data from a different network. Clearing it and skipping the cache loading.');
          this.wipeCache();
          throw new Error('Ordinary disk cache failed schema or network validation.');
        }

        if (data.mempoolArray) {
          for (const tx of data.mempoolArray) {
            delete tx.uid;
            data.mempool[tx.txid] = tx;
          }
        }
      }

      for (let i = 1; i < DiskCache.CHUNK_FILES; i++) {
        const fileName = DiskCache.FILE_NAMES.replace('{number}', i.toString());
        try {
          if (fs.existsSync(fileName)) {
            const cacheData2 = JSON.parse(fs.readFileSync(fileName, 'utf8'));
            if (cacheData2.mempoolArray) {
              for (const tx of cacheData2.mempoolArray) {
                delete tx.uid;
                data.mempool[tx.txid] = tx;
              }
            } else {
              Object.assign(data.mempool, cacheData2.mempool);
            }
          }
        } catch (e) {
          logger.err('Error parsing ' + fileName + '. Skipping. Reason: ' + (e instanceof Error ? e.message : e));
        }
      }

      logger.info(`Loaded mempool from disk cache in ${Date.now() - start} ms`);

      await memPool.$setMempool(data.mempool);
      if (!this.ignoreBlocksCache) {
        blocks.setBlocks(data.blocks);
        blocks.setBlockSummaries(data.blockSummaries || []);
      } else {
        logger.info('Re-saving cache with empty recent blocks data');
        await this.$saveCacheToDisk(true);
      }
    } catch (e) {
      logger.warn('Failed to parse mempoool and blocks cache. Skipping. Reason: ' + (e instanceof Error ? e.message : e));
    }

    if (!historyInBackground) { await this.restoreHistory(memPool.getMempool(), memPool.getSpendMap()); return; }
    rbfCache.holdChanges();
    // The history is matched with the mempool of this moment. What happens from now on is held and applied after it.
    this.work.track(this.restoreHistoryLater({ ...memPool.getMempool() }, new Map(memPool.getSpendMap()))).catch(() => undefined);
  }

  /** @asyncUnsafe restoreHistory records every outcome in rbfRestoreState, so nothing is left to reject. */
  private async restoreHistoryLater(mempool: ReturnType<typeof memPool.getMempool>, spendMap: ReturnType<typeof memPool.getSpendMap>): Promise<void> {
    const start = Date.now();
    // The first response should not wait for the index, which is read in one piece.
    await new Promise<void>(resolve => { setImmediate(resolve); });
    await this.restoreHistory(mempool, spendMap);
    logger.info(`Restoring replaced transactions in the background ended after ${Date.now() - start} ms: ${rbfRestoreState.diagnostic().status}`);
  }

  /** @asyncSafe Every outcome is recorded in rbfRestoreState. */
  private async restoreHistory(mempool: ReturnType<typeof memPool.getMempool>, spendMap: ReturnType<typeof memPool.getSpendMap>): Promise<void> {
    try {
      const manifest = readRbfHistoryManifest(config.MEMPOOL.CACHE_DIR, config.MEMPOOL.NETWORK);
      let restored = false;
      if (manifest) {
        restored = await rbfCache.loadManifest(config.MEMPOOL.CACHE_DIR, manifest, mempool, spendMap);
      } else {
        let exists = true;
        try { await fsPromises.lstat(DiskCache.RBF_FILE_NAME); }
        catch (e: any) { if (e?.code === 'ENOENT') { exists = false; } else { throw e; } }
        if (!exists) {
          if (fs.existsSync(config.MEMPOOL.CACHE_DIR)) { await rbfCache.configureBodyPersistence(config.MEMPOOL.CACHE_DIR); }
          rbfRestoreState.completeRestore('no-file'); rbfCache.applyHeldChanges(); return;
        }
        // Constant-memory full legacy migration. The old 32MiB decoder remains bounded;
        // this separate streaming path validates the complete source before publication.
        const original = await RbfRawBackingCandidate.open(DiskCache.RBF_FILE_NAME, config.MEMPOOL.NETWORK, 512 * 1024 * 1024);
        let copied: RbfRawBackingCandidate | undefined;
        try {
          const output = await new RbfGenerationPublisher().publish(config.MEMPOOL.CACHE_DIR, original);
          copied = await RbfRawBackingCandidate.open(join(output.path, 'snapshot.json'), config.MEMPOOL.NETWORK, original.sourceDescriptor().sourceBytes);
          const closure = copied.takeClosure();
          await rbfCache.configureBodyPersistence(config.MEMPOOL.CACHE_DIR);
          restored = await rbfCache.load({
            txs: closure.internalProjection.txs.map(([, value]) => ({ value })), trees: closure.internalProjection.trees,
            expiring: closure.internalProjection.expiring.map(([key, value]) => ({ key, value })),
            mempool, spendMap, backing: copied,
            backingFile: relative(config.MEMPOOL.CACHE_DIR, join(output.path, 'snapshot.json')).replace(/\\/g, '/'),
          });
          if (restored) { copied = undefined; } // Transfer only after successful complete cache qualification.
        } finally { await original.close(); if (copied) { await copied.close(); } }
      }
      if (!restored) { throw new RbfSnapshotError('snapshot-restore-failed'); }
      try { await rbfCache.saveHistory(config.MEMPOOL.CACHE_DIR, config.MEMPOOL.NETWORK); }
      catch (e) {
        // Everything was read and verified, and its files are still there. Only the new index is due.
        if (!isTransientDiskError(e)) { throw e; }
        logger.warn('Restored RBF history, but the disk refused its new index for now: ' + (e as Error).message);
      }
      // In one step, so that nobody reads the history without what happened while it was being read.
      rbfRestoreState.completeRestore('restored'); rbfCache.applyHeldChanges();
    } catch (e) {
      const reason = e instanceof RbfSnapshotError ? e.code : 'snapshot-restore-failed';
      rbfRestoreState.fail(reason); rbfCache.applyHeldChanges();
      logger.warn('RBF retained history unavailable; original snapshot preserved. Reason: ' + reason);
    }
  }

  private $yield(): Promise<void> {
    if (this.semaphore.locks) {
      logger.debug('Pause writing mempool and blocks data to disk cache (async)');
      return new Promise((resolve) => {
        this.semaphore.resume.push(resolve);
      });
    } else {
      return Promise.resolve();
    }
  }

  public lock(): void {
    this.semaphore.locks++;
  }

  public unlock(): void {
    this.semaphore.locks = Math.max(0, this.semaphore.locks - 1);
    if (!this.semaphore.locks && this.semaphore.resume.length) {
      const nextResume = this.semaphore.resume.shift();
      if (nextResume) {
        logger.debug('Resume writing mempool and blocks data to disk cache (async)');
        nextResume();
      }
    }
  }

  public setIgnoreBlocksCache(): void {
    this.ignoreBlocksCache = true;
  }
}

export default new DiskCache();
