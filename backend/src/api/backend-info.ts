import fs from 'fs';
import path from 'path';
import os from 'os';
import { IBackendInfo } from '../mempool.interfaces';
import config from '../config';
import bitcoinClient, { addressBitcoinClient } from './bitcoin/bitcoin-client';
import logger from '../logger';

export class BackendInfo {
  private backendInfo: IBackendInfo;
  private timer;
  private syncTimer;
  private syncInflight: Promise<void> | null = null;

  constructor() {
    // This file is created by ./fetch-version.ts during building
    const versionFile = path.join(__dirname, 'version.json');
    let versionInfo;
    if (fs.existsSync(versionFile)) {
      versionInfo = JSON.parse(fs.readFileSync(versionFile).toString());
    } else {
      // Use dummy values if `versionFile` doesn't exist (e.g., during testing)
      versionInfo = {
        version: '?',
        gitCommit: '?'
      };
    }
    this.backendInfo = {
      hostname: os.hostname(),
      version: versionInfo.version,
      gitCommit: versionInfo.gitCommit,
      releaseSha: versionInfo.releaseSha ?? null,
      lightning: config.LIGHTNING.ENABLED,
      backend: config.MEMPOOL.BACKEND,
      coreVersion: '?',
      osVersion: `${os.type()} ${os.release()}`,
      chainSync: null,
    };

    this.timer = setInterval(async () => {
      try {
        await this.$updateCoreVersion();
      } catch (e) {
        logger.err(`Exception in $updateCoreVersion. Reason: ${(e instanceof Error ? e.message : e)}`);
      }
    }, 10 * 60 * 1000); // every 10 minutes
    this.timer.unref(); // Background metadata polling does not own process lifetime.
    void this.$updateCoreVersion(); // starting immediately

    // Sync state changes far more often than the version does, and a stale
    // answer here would defeat the point of publishing it at all. The poll reads
    // the interactive RPC pool and skips a tick while one read is in flight.
    this.syncTimer = setInterval(async () => {
      await this.$updateChainSync();
    }, 30 * 1000);
    this.syncTimer.unref();
    void this.$updateChainSync();
  }

  public stopPolling(): void {
    clearInterval(this.timer);
    clearInterval(this.syncTimer);
  }

  /** @asyncSafe */
  private async $updateCoreVersion(): Promise<void> {
    try {
      const networkInfo = await bitcoinClient.getNetworkInfo();
      this.backendInfo.coreVersion = networkInfo.subversion;
    } catch (e) {
      logger.err(`Exception in $updateCoreVersion. Reason: ${(e instanceof Error ? e.message : e)}`);
    }
  }

  /**
   * Reads how far the node has got. Never throws: a node that cannot answer
   * leaves the previous reading in place rather than replacing it with a
   * fabricated one.
   *
   * @asyncSafe
   */
  public $updateChainSync(): Promise<void> {
    // A caller that needs the new tip waits for the reading already on its way.
    this.syncInflight ??= this.$readChainSync().finally(() => { this.syncInflight = null; });
    return this.syncInflight;
  }

  /** @asyncSafe */
  private async $readChainSync(): Promise<void> {
    try {
      const info = await addressBitcoinClient.getBlockchainInfo();
      this.backendInfo.chainSync = {
        blocks: info.blocks,
        headers: info.headers,
        initialBlockDownload: !!info.initialblockdownload,
        verificationProgress: info.verificationprogress,
        checkedAt: new Date().toISOString(),
        chain: typeof (info as { chain?: unknown }).chain === 'string' ? String(info.chain) : null,
        blockHash: typeof info.bestblockhash === 'string' ? info.bestblockhash : null,
        signetChallenge: typeof info.signet_challenge === 'string' ? info.signet_challenge : null,
      };
    } catch (e) {
      logger.debug(`Could not read chain sync state. Reason: ${(e instanceof Error ? e.message : e)}`);
    }
  }

  public getBackendInfo(): IBackendInfo {
    return this.backendInfo;
  }

  public getShortCommitHash(): string {
    return this.backendInfo.gitCommit.slice(0, 7);
  }
}

export default new BackendInfo();
