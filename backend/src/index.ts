import { attachWatchlistStream } from './api/intelligence/watchlists/watchlist-stream';
import express from 'express';
import { Application, Request, Response, NextFunction } from 'express';
import * as http from 'http';
import * as WebSocket from 'ws';
import bitcoinApi, { bitcoinCoreApi } from './api/bitcoin/bitcoin-api-factory';
import cluster from 'cluster';
import DB from './database';
import config from './config';
import { refuseOtherChains } from './api/bitcoin-only';
import blocks from './api/blocks';
import memPool from './api/mempool';
import { MainLoopWatchdog } from './api/main-loop-watchdog';
import diskCache from './api/disk-cache';
import statistics from './api/statistics/statistics';
import websocketHandler from './api/websocket-handler';
import logger from './logger';
import backendInfo from './api/backend-info';
import loadingIndicators from './api/loading-indicators';
import mempool from './api/mempool';
import elementsParser from './api/liquid/elements-parser';
import databaseMigration from './api/database-migration';
import syncAssets from './sync-assets';
import icons from './api/liquid/icons';
import { Common } from './api/common';
import poolsUpdater from './tasks/pools-updater';
import indexer from './indexer';
import nodesRoutes from './api/explorer/nodes.routes';
import channelsRoutes from './api/explorer/channels.routes';
import generalLightningRoutes from './api/explorer/general.routes';
import lightningStatsUpdater from './tasks/lightning/stats-updater.service';
import networkSyncService from './tasks/lightning/network-sync.service';
import statisticsRoutes from './api/statistics/statistics.routes';
import pricesRoutes from './api/prices/prices.routes';
import miningRoutes from './api/mining/mining-routes';
import liquidRoutes from './api/liquid/liquid.routes';
import { unknownRoute, unreadableBody } from './api/api-errors';
import bitcoinRoutes from './api/bitcoin/bitcoin.routes';
import servicesRoutes from './api/services/services-routes';
import fundingTxFetcher from './tasks/lightning/sync-tasks/funding-tx-fetcher';
import forensicsService from './tasks/lightning/forensics.service';
import priceUpdater from './tasks/price-updater';
import chainTips from './api/chain-tips';
import { AxiosError } from 'axios';
import v8 from 'v8';
import { formatBytes, getBytesUnit } from './utils/format';
import redisCache from './api/redis-cache';
import accelerationApi from './api/services/acceleration';
import bitcoinCoreRoutes from './api/bitcoin/bitcoin-core.routes';
import bitcoinSecondClient from './api/bitcoin/bitcoin-second-client';
import accelerationRoutes from './api/acceleration/acceleration.routes';
import aboutRoutes from './api/about.routes';
import capabilities from './api/capabilities';
import capabilitiesRoutes from './api/capabilities.routes';
import mempoolIntelligenceRoutes from './api/mempool-intelligence/mempool-intelligence.routes';
import nodeConsoleRoutes from './api/node-console/node-console.routes';
import mempoolBlocks from './api/mempool-blocks';
import walletApi from './api/services/wallets';
import stratumApi from './api/services/stratum';
import adminAdapterRoutes from './api/admin-adapter/admin-adapter.routes';
import { adminAdapterJsonParser } from './api/admin-adapter/admin-adapter.security';
import adminAdapterRunStore from './api/admin-adapter/admin-adapter.runs';
import { runtimeMetrics, runtimeMetricsMiddleware } from './api/admin-adapter/admin-adapter.runtime';
import fractalRoutes from './api/fractal/fractal.routes';
import { startFractalRuntime, closeFractalRuntime } from './api/fractal/fractal.runtime';
import zcashPrivacyRoutes from './api/zcash-privacy/zcash-privacy.routes';
import liquidObservatoryRoutes from './api/liquid-observatory/liquid-observatory.routes';
import dataStudioRoutes from './api/data-studio/data-studio.routes';
import networkObservatoryRoutes from './api/network-observatory/network-observatory.routes';
import taprootAssetsRoutes from './api/taproot-assets/taproot-assets.routes';
import arkRoutes from './api/ark/ark.routes';
import stratumV2Routes from './api/stratum-v2/stratum-v2.routes';
import l2ObservatoryRoutes from './api/l2-observatory/l2-observatory.routes';
import utxoSetRoutes from './api/utxo-set/utxo-set.routes';
import wildkinRoutes from './api/wildkin/wildkin.routes';
import { FEE_ESTIMATE_MAX_AGE_MS } from './api/fee-api';
import { failuresLoseSync, MAIN_LOOP_FAILURE_LIMIT } from './api/main-loop-failures';
import { withTipPriority, withoutTipPriority } from './rpc-api/rpc-priority';
import policyLabRoutes from './api/intelligence/policy-lab/policy-lab.routes';
import relayRoutes from './api/intelligence/relay/relay.routes';
import timeMachineRoutes from './api/intelligence/time-machine/time-machine.routes';
import templatesRoutes from './api/intelligence/templates/templates.routes';
import utxoRoutes from './api/intelligence/utxo/utxo.routes';
import graphRoutes from './api/intelligence/graph/graph.routes';
import workbenchRoutes from './api/intelligence/workbench/workbench.routes';
import { registerBip353Routes } from './api/payment-discovery/bip353.routes';
import verificationRoutes from './api/intelligence/verification/verification.routes';
import queryStudioRoutes from './api/intelligence/query-studio/query-studio.routes';
import watchlistsRoutes from './api/intelligence/watchlists/watchlists.routes';
import knowledgeRoutes from './api/intelligence/knowledge/knowledge.routes';
import protocolsRoutes from './api/intelligence/protocols/protocols.routes';
import { protocolRegistryService } from './api/intelligence/protocols/protocol-registry.service';
import { ProtocolActivityObserver } from './api/intelligence/protocols/protocol-activity';
import { blockObservationHub } from './api/intelligence/observation/block-observation-hub';
import { CanonicalPollFence } from './api/intelligence/time-machine/canonical-poll-fence';
import { watchlistMatcher } from './api/intelligence/watchlists/watchlist-matcher';
import { blockspaceService } from './api/intelligence/blockspace/blockspace.service';
import { timeMachineService } from './api/intelligence/time-machine/time-machine.service';
import { relayCollectorService } from './api/intelligence/relay/relay-collector.service';
import { gracefulShutdown, ShutdownProgress } from './api/graceful-shutdown';
import { startShutdownBackstop } from './api/shutdown-backstop';
import { endStuckProcess } from './api/end-stuck-process';
import { TaskDrain } from './api/task-drain';
import { templateCollectorService } from './api/intelligence/templates/template-collector.service';
import { eventBus } from './api/intelligence/events/intelligence-event-bus';
import { orderingEvidenceService } from './api/intelligence/private-submission/ordering-evidence.service';
import { globalNetworkService } from './api/intelligence/global-network/global-network.service';
import { developerIdentity } from './api/intelligence/identity/developer-identity';
import bootstrapService from './api/intelligence/bootstrap/bootstrap.service';
import { startPrivateRelayWorker, stopPrivateRelayWorker, drainPrivateRelayWorker } from './api/intelligence/private-submission/private-relay.runtime';
import rbfCache from './api/rbf-cache';
import { rbfRestoreState } from './api/rbf-snapshot';
import memoryCache from './api/memory-cache';
import globalNetworkRoutes from './api/intelligence/global-network/global-network.routes';
import lightningReliabilityRoutes from './api/intelligence/lightning/lightning-reliability.routes';
import silentPaymentsRoutes from './api/intelligence/silent-payments/silent-payments.routes';
import payjoinRoutes from './api/intelligence/payjoin/payjoin.routes';
import rgbRoutes from './api/intelligence/rgb/rgb.routes';
import ecashRoutes from './api/intelligence/ecash/ecash.routes';
import consensusRoutes from './api/intelligence/consensus/consensus.routes';
import quantumRoutes from './api/intelligence/quantum/quantum.routes';
import { pqsbSegwitService } from './api/intelligence/quantum/pqsb-indexer';
import blockspaceRoutes from './api/intelligence/blockspace/blockspace.routes';
import reservesRoutes from './api/intelligence/reserves/reserves.routes';
import dlcRoutes from './api/intelligence/dlc/dlc.routes';
import simplicityRoutes from './api/intelligence/simplicity/simplicity.routes';
import offchainRoutes from './api/intelligence/offchain/offchain.routes';
import compactFiltersRoutes from './api/intelligence/compact-filters/compact-filters.routes';
import bootstrapRoutes from './api/intelligence/bootstrap/bootstrap.routes';
import multipartyRoutes from './api/intelligence/multiparty/multiparty.routes';
import decentralizedMiningRoutes from './api/intelligence/mining-decentralized/mining-decentralized.routes';
import paymentConnectivityRoutes from './api/intelligence/payment-connectivity/payment-connectivity.routes';
import bitcoinStakingRoutes from './api/intelligence/bitcoin-staking/bitcoin-staking.routes';
import swapsRoutes from './api/intelligence/swaps/swaps.routes';
import arkVpackRoutes from './api/intelligence/ark-vpack/ark-vpack.routes';
import lightningResilienceRoutes from './api/intelligence/lightning-resilience/lightning-resilience.routes';
import blockPropagationRoutes from './api/intelligence/block-propagation/block-propagation.routes';
import privateSubmissionRoutes from './api/intelligence/private-submission/private-submission.routes';
import openTimestampsRoutes from './api/intelligence/opentimestamps/opentimestamps.routes';
import consensusConformanceRoutes from './api/intelligence/consensus-conformance/consensus-conformance.routes';
import nodeSecurityRoutes from './api/intelligence/node-security/node-security.routes';
import collaborativePrivacyRoutes from './api/intelligence/collaborative-privacy/collaborative-privacy.routes';

class Server {
  private readonly work = new TaskDrain();
  private readonly timers = new Set<NodeJS.Timeout>();
  private shutdownHold: NodeJS.Timeout | undefined;

  private schedule(callback: () => void, delayMs: number): void {
    if (this.shuttingDown) return;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (!this.shuttingDown) callback();
    }, delayMs);
    this.timers.add(timer);
  }
  private wss: WebSocket.Server | undefined;
  private wssUnixSocket: WebSocket.Server | undefined;
  private server: http.Server | undefined;
  private serverUnixSocket: http.Server | undefined;
  private app: Application;
  private currentBackendRetryInterval = 1;
  private backendRetryCount = 0;

  private maxHeapSize: number = 0;
  private heapLogInterval: number = 60;
  private warnedHeapCritical: boolean = false;
  private lastHeapLogTime: number | null = null;

  constructor() {
    this.app = express();
    this.app.use((_request, response, next) => {
      if (this.shuttingDown) {
        response.setHeader('Connection', 'close');
        response.status(503).json({ error: 'Backend is draining.' });
        return;
      }
      next();
    });

    if (!config.MEMPOOL.SPAWN_CLUSTER_PROCS) {
      this.work.track(this.startServer()).catch(error => this.forceExit('startup-failure', 1));
      return;
    }

    if (cluster.isPrimary) {
      logger.notice(`Mempool Server (Master) is running on port ${config.MEMPOOL.HTTP_PORT} (${backendInfo.getShortCommitHash()})`);

      const numCPUs = config.MEMPOOL.SPAWN_CLUSTER_PROCS;
      for (let i = 0; i < numCPUs; i++) {
        const env = { workerId: i };
        const worker = cluster.fork(env);
        worker.process['env'] = env;
      }

      cluster.on('exit', (worker, code, signal) => {
        if (this.shuttingDown) return;
        const workerId = worker.process['env'].workerId;
        logger.warn(`Mempool Worker PID #${worker.process.pid} workerId: ${workerId} died. Restarting in 10 seconds... ${signal || code}`);
        this.schedule(() => {
          if (this.shuttingDown) return;
          const env = { workerId: workerId };
          const newWorker = cluster.fork(env);
          newWorker.process['env'] = env;
        }, 10000);
      });
    } else {
      this.work.track(this.startServer(true)).catch(error => this.forceExit('startup-failure', 1));
    }
  }

  /** @asyncSafe */
  async startServer(worker = false): Promise<void> {
    logger.notice(`Starting Mempool Server${worker ? ' (worker)' : ''}... (${backendInfo.getShortCommitHash()})`);

    // Register cleanup listeners for exit events
    ['SIGHUP', 'SIGINT', 'SIGTERM', 'SIGUSR1', 'SIGUSR2'].forEach(event => {
      process.on(event, () => { this.forceExit(event); });
    });
    process.on('exit', () => {
      logger.debug(`'exit' event triggered`);
      this.exitCleanup();
    });
    process.on('uncaughtException', (error) => {
      console.error(`uncaughtException:`, error);
      this.forceExit('uncaughtException', 1);
    });
    process.on('unhandledRejection', (reason, promise) => {
      console.error(`unhandledRejection:`, reason, promise);
      this.forceExit('unhandledRejection', 1);
    });

    if (config.MEMPOOL.BACKEND === 'esplora') {
      bitcoinApi.startHealthChecks();
    }

    // Refuse to start on a configuration that would advertise a public feature
    // this deployment cannot serve. Failing here is loud and recoverable; a
    // half-configured backend is neither.
    const preflightFailures = capabilities.preflight();
    if (preflightFailures.length > 0) {
      for (const failure of preflightFailures) {
        logger.err(`Configuration preflight failed for ${failure.feature}: ${failure.reason}`);
      }
      throw new Error('The backend configuration is incoherent; see the preflight errors above.');
    }

    try {
      await startFractalRuntime(config.FRACTAL);
    } catch {
      throw new Error('The selected Fractal reader configuration or read-only role failed startup validation.');
    }
    if (this.shuttingDown) return;

    if (config.DATABASE.ENABLED) {
      DB.getPidLock();

      await DB.checkDbConnection();
      if (this.shuttingDown) return;
      try {
        if (process.env.npm_config_reindex_blocks === 'true') { // Re-index requests
          await databaseMigration.$blocksReindexingTruncate();
          if (this.shuttingDown) return;
        }
        await databaseMigration.$initializeOrMigrateDatabase();
        if (this.shuttingDown) return;
      } catch (e) {
        throw new Error(e instanceof Error ? e.message : 'Error');
      }
    }

    this.app
      .disable('x-powered-by')
      .use((req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Accept,Authorization,Cache-Control,Content-Type,DNT,If-Modified-Since,Keep-Alive,Origin,User-Agent,X-Requested-With');
        res.setHeader('Access-Control-Expose-Headers', 'X-Total-Count,X-Mempool-Auth');
        next();
      })
      .use(refuseOtherChains)
      .use('/internal/admin/v1', adminAdapterJsonParser())
      // Bootstrap operator jobs reuse the admin adapter signature, which is
      // computed over the raw body: the raw bytes must be captured before the
      // general JSON parser consumes them.
      .use('/api/v1/intelligence/bootstrap/operator', adminAdapterJsonParser())
      .use(express.urlencoded({ extended: true, limit: '10mb' }))
      .use(express.text({ type: ['text/plain', 'application/base64'], limit: '10mb' }))
      .use(express.json({ limit: '10mb' }))
      .use(runtimeMetricsMiddleware())
      ;

    if (config.DATABASE.ENABLED) {
      /** @asyncUnsafe */
      await priceUpdater.$initializeLatestPriceWithDb();
      if (this.shuttingDown) return;
    }

    this.server = http.createServer(this.app);
    this.wss = new WebSocket.Server({ server: this.server });
    if (config.MEMPOOL.UNIX_SOCKET_PATH) {
      this.serverUnixSocket = http.createServer(this.app);
      this.wssUnixSocket = new WebSocket.Server({ server: this.serverUnixSocket });
    }

    this.setUpWebsocketHandling();

    await poolsUpdater.updatePoolsJson(); // Needs to be done before loading the disk cache because we sometimes wipe it
    if (this.shuttingDown) return;
    if (config.DATABASE.ENABLED === true && config.MEMPOOL.ENABLED && ['mainnet', 'testnet', 'signet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK) && !poolsUpdater.currentSha) {
      logger.err(`Failed to retreive pools-v2.json sha, cannot run block indexing. Please make sure you've set valid urls in your mempool-config.json::MEMPOOL::POOLS_JSON_URL and mempool-config.json::MEMPOOL::POOLS_JSON_TREE_UR, aborting now`);
      throw new Error('Mining pool source initialization failed.');
    }

    await syncAssets.syncAssets$();
    if (this.shuttingDown) return;
    if (config.DATABASE.ENABLED) {
      /** @asyncUnsafe */
      await mempoolBlocks.updatePools$();
      if (this.shuttingDown) return;
    }
    if (config.MEMPOOL.ENABLED) {
      if (config.MEMPOOL.CACHE_ENABLED) {
        await diskCache.$loadMempoolCache(true);
      } else if (config.REDIS.ENABLED) {
        /** @asyncUnsafe */
        await redisCache.$loadCache();
      } else {
        // Deliberately memory-only mode; this does not prove an absent historical file.
        if (rbfRestoreState.beginRestore()) { rbfRestoreState.completeRestore('not-configured'); }
      }
    }

    if (this.shuttingDown) return;

    if (config.STATISTICS.ENABLED && config.DATABASE.ENABLED && cluster.isPrimary) {
      statistics.startStatistics();
    }

    if (Common.isLiquid()) {
      const refreshIcons = () => {
        try {
          icons.loadIcons();
        } catch (e) {
          logger.err('Cannot load liquid icons. Ignoring. Reason: ' + (e instanceof Error ? e.message : e));
        }
      };
      // Run once on startup.
      refreshIcons();
      // Matches crontab refresh interval for asset db.
      this.timers.add(setInterval(refreshIcons, 3600_000));
    }

    if (config.FIAT_PRICE.ENABLED) {
      this.work.track(priceUpdater.$run()).catch(error => logger.err(`Price update failed: ${error}`));
    }
    await chainTips.updateOrphanedBlocks();
    if (this.shuttingDown) return;

    runtimeMetrics.start();
    // A restart in the middle of an operation leaves a run with an expired
    // lease. Reclaiming here is what stops the panel from showing a spinner
    // nothing will ever resolve.
    this.work.track(adminAdapterRunStore.reconcileAbandonedRuns()).catch(error => logger.err(`Run reconciliation failed: ${error}`));

    this.setUpHttpApiRoutes();

    if (config.MEMPOOL.ENABLED) {
      // Every processed block is progress: a catch-up that keeps advancing is
      // not a stuck run, however long it takes.
      blocks.setNewBlockCallback(() => { this.mainLoopWatchdog.progress(); });
      // So is each slice of a mempool sync after a restart or an outage.
      memPool.setSyncProgressCallback(() => { this.mainLoopWatchdog.progress(); });
      void this.runMainUpdateLoop();
      this.timers.add(setInterval(() => { if (!this.shuttingDown) this.mainLoopWatchdog.check(); }, 30_000));
    }

    this.timers.add(setInterval(() => { if (!this.shuttingDown) this.healthCheck(); }, 2500));

    if (pqsbSegwitService.isEnabled()) {
      pqsbSegwitService.start();
    }

    if (config.LIGHTNING.ENABLED) {
      void this.$runLightningBackend();
    }

    this.server.listen(config.MEMPOOL.HTTP_PORT, config.MEMPOOL.HTTP_HOST, () => {
      if (worker) {
        logger.info(`Mempool Server worker #${process.pid} started`);
      } else {
        logger.notice(`Mempool Server is running on ${config.MEMPOOL.HTTP_HOST}:${config.MEMPOOL.HTTP_PORT}`);
      }
    });

    if (this.serverUnixSocket) {
      this.serverUnixSocket.listen(config.MEMPOOL.UNIX_SOCKET_PATH, () => {
        if (worker) {
          logger.info(`Mempool Server worker #${process.pid} started`);
        } else {
          logger.notice(`Mempool Server is listening on ${config.MEMPOOL.UNIX_SOCKET_PATH}`);
        }
      });
    }

    this.work.track(poolsUpdater.$startService()).catch(error => logger.err(`Pool updater failed: ${error}`));
  }

  /**
   * Watches each main loop run from outside it. Ten minutes without finishing
   * is reported and marks the mempool out of sync; thirty minutes hands the
   * process to the service manager, whose restart policy brings a fresh one
   * back with the disk cache in well under that time.
   */
  private readonly mainLoopWatchdog = new MainLoopWatchdog({
    stallAfterMs: 10 * 60_000,
    exitAfterMs: 30 * 60_000,
    onStall: (elapsedMs) => {
      logger.err(`runMainUpdateLoop() has not finished for ${Math.round(elapsedMs / 1000)} s; marking the mempool out of sync`);
      memPool.setOutOfSync();
    },
    onExit: (elapsedMs) => {
      logger.err(`runMainUpdateLoop() has not finished for ${Math.round(elapsedMs / 1000)} s; exiting so the service manager restarts the backend`);
      if (!this.shuttingDown) endStuckProcess();
    },
  });

  /** @asyncSafe */
  runMainUpdateLoop(): Promise<void> {
    if (this.shuttingDown) return Promise.resolve();
    return this.work.track(withTipPriority(() => this.executeMainUpdateLoop()));
  }

  /** @asyncSafe */
  private async executeMainUpdateLoop(): Promise<void> {
    if (this.shuttingDown) return;
    const start = Date.now();
    this.mainLoopWatchdog.begin();
    try {
      try {
        await memPool.$updateMemPoolInfo();
      } catch (e) {
        const msg = `updateMempoolInfo: ${(e instanceof Error ? e.message : e)}`;
        if (config.MEMPOOL.USE_SECOND_NODE_FOR_MINFEE) {
          logger.warn(msg);
        } else {
          logger.debug(msg);
        }
      }
      const pendingCanonicalTip = timeMachineService.getPendingCanonicalTip();
      const reorgNetwork = config.MEMPOOL.NETWORK;
      const reorgFence = await CanonicalPollFence.begin(pendingCanonicalTip, async () => {
        const height = await bitcoinCoreApi.$getBlockHeightTip();
        if (!Number.isSafeInteger(height) || height < 0 || config.MEMPOOL.NETWORK !== reorgNetwork) throw new Error('Reentry source context changed.');
        const hash = await bitcoinCoreApi.$getBlockHash(height);
        if (config.MEMPOOL.NETWORK !== reorgNetwork) throw new Error('Reentry source context changed.');
        return { height, hash };
      });
      // Everything this poll publishes is dated from here, not from when it finishes.
      const snapshotAt = Date.now();
      const newMempool = await bitcoinApi.$getRawMempool();
      const minFeeMempool = memPool.limitGBT ? await bitcoinSecondClient.getRawMemPool() : null;
      const minFeeTip = memPool.limitGBT ? await bitcoinSecondClient.getBlockCount() : -1;
      const latestAccelerations = await accelerationApi.$updateAccelerations();
      const numHandledBlocks = await blocks.$updateBlocks();
      const pollRate = config.MEMPOOL.POLL_RATE_MS * (indexer.indexerIsRunning() ? 10 : 1);
      if (numHandledBlocks === 0) {
        if (pendingCanonicalTip) await reorgFence.verify();
        const reentryPollGeneration = timeMachineService.getPollGeneration();
        await memPool.$updateMempool(newMempool, latestAccelerations, minFeeMempool, minFeeTip, pollRate, snapshotAt);
        if (pendingCanonicalTip) {
          if (!await reorgFence.verify() || !timeMachineService.observeVerifiedReentries(newMempool, pendingCanonicalTip, reentryPollGeneration)) {
            timeMachineService.markObservationFailure(Date.now(), 'Canonical source or exact complete poll changed or was unavailable during verified reentry polling.');
          }
        }
      }
      if (this.shuttingDown) return;
      withoutTipPriority(() => { void indexer.$run(); });
      if (config.WALLETS.ENABLED) {
        // might take a while, so run in the background
        this.work.track(withoutTipPriority(() => walletApi.$syncWallets())).catch(error => logger.err(`Wallet sync failed: ${error}`));
      }
      if (config.FIAT_PRICE.ENABLED) {
        this.work.track(withoutTipPriority(() => priceUpdater.$run())).catch(error => logger.err(`Price update failed: ${error}`));
      }

      // rerun immediately if we skipped the mempool update, otherwise wait POLL_RATE_MS
      const elapsed = Date.now() - start;
      const remainingTime = Math.max(0, pollRate - elapsed);
      this.schedule(() => { void this.runMainUpdateLoop(); }, numHandledBlocks > 0 ? 0 : remainingTime);
      this.backendRetryCount = 0;
    } catch (e: any) {
      this.backendRetryCount++;
      timeMachineService.markObservationFailure();
      relayCollectorService.markPollFailure();
      let loggerMsg = `Exception in runMainUpdateLoop() (count: ${this.backendRetryCount}). Retrying in ${this.currentBackendRetryInterval} sec.`;
      loggerMsg += ` Reason: ${(e instanceof Error ? e.message : e)}.`;
      if (e?.stack) {
        loggerMsg += ` Stack trace: ${e.stack}`;
      }
      // When we get a first Exception, only `logger.debug` it and retry after 5 seconds
      // From the second Exception, `logger.warn` the Exception and increase the retry delay
      if (this.backendRetryCount >= MAIN_LOOP_FAILURE_LIMIT) {
        logger.warn(loggerMsg);
        if (failuresLoseSync(this.backendRetryCount, memPool.getLastMempoolUpdateAt(), Date.now(), FEE_ESTIMATE_MAX_AGE_MS)) {
          mempool.setOutOfSync();
        }
      } else {
        logger.debug(loggerMsg);
      }
      if (e instanceof AxiosError) {
        logger.debug(`AxiosError: ${e?.message}`);
      }
      this.schedule(() => { void this.runMainUpdateLoop(); }, 1000 * this.currentBackendRetryInterval);
    } finally {
      this.mainLoopWatchdog.end();
      diskCache.unlock();
    }
  }

  /** @asyncSafe */
  async $runLightningBackend(): Promise<void> {
    try {
      await fundingTxFetcher.$init();
      await networkSyncService.$startService();
      await lightningStatsUpdater.$startService();
      await forensicsService.$startService();
    } catch(e) {
      logger.err(`Exception in $runLightningBackend. Restarting in 1 minute. Reason: ${(e instanceof Error ? e.message : e)}`);
      await Common.sleep$(1000 * 60);
      void this.$runLightningBackend();
    };
  }

  setUpWebsocketHandling(): void {
    if (this.wss) {
      websocketHandler.addWebsocketServer(this.wss);
      attachWatchlistStream(this.wss);
    }
    if (this.wssUnixSocket) {
      websocketHandler.addWebsocketServer(this.wssUnixSocket);
      attachWatchlistStream(this.wssUnixSocket);
    }

    if (Common.isLiquid() && config.DATABASE.ENABLED) {
      blocks.setNewBlockCallback(async () => {
        try {
          await elementsParser.$parse();
          await elementsParser.$updateFederationUtxos();
        } catch (e) {
          logger.warn('Elements parsing error: ' + (e instanceof Error ? e.message : e));
        }
      });
    }
    // Every block the main loop processes is handed once to the intelligence
    // observers through one hub: protocol activity metrics and the watchlist
    // matcher read the same copy. Replacements reach the matcher from the
    // RBF cache, and webhook deliveries drain from their durable outbox.
    const protocolActivity = new ProtocolActivityObserver(config.MEMPOOL.NETWORK);
    protocolRegistryService.attachObserver(protocolActivity);
    blockObservationHub.subscribe('protocol-activity', (block, transactions) => { protocolActivity.observeBlock(block, transactions); });
    blockObservationHub.subscribe('blockspace', (block, transactions) => { blockspaceService.observeBlock(block, transactions); });
    blockObservationHub.subscribe('time-machine', (block, transactions) => {
      if (memPool.isInSync()) timeMachineService.observeBlock(block, transactions);
      else timeMachineService.markObservationFailure();
    });
    blockObservationHub.subscribeCanonical('time-machine', change => timeMachineService.observeCanonicalChange(change));
    blocks.setCanonicalChangeCallback(change => blockObservationHub.dispatchCanonical(change), () => timeMachineService.getCanonicalRecoveryRequest());
    blockObservationHub.subscribe('templates', (block, transactions) => { templateCollectorService.observeBlock(block, transactions); });
    // Ordering evidence compares the mined order with the templates recorded for the height, so it reads after the template collector.
    blockObservationHub.subscribe('ordering-evidence', (block, transactions) => { orderingEvidenceService.observeBlock(block, transactions); });
    // The hub contains each observer's failure; the matcher's own rejection is reported there.
    blockObservationHub.subscribe('watchlist-matcher', (block, transactions) => watchlistMatcher.observeBlock(block, transactions).then(() => undefined));
    blocks.setNewAsyncBlockCallback((block, _txIds, transactions) => blockObservationHub.dispatch(block, transactions).then(() => undefined));
    rbfCache.onReplacement((replaced, replacement) => {
      watchlistMatcher.observeReplacement(replaced, replacement).catch(e => logger.warn('watchlist replacement match failed: ' + (e instanceof Error ? e.message : e)));
      const replacedTx = memPool.getMempool()[replaced];
      if (replacedTx) { timeMachineService.observeReplacement(replacedTx, replacement); }
    });
    // Record the current poll delta exactly once, including unchanged complete
    // polls. Recently-deleted history belongs to other consumers, not replay.
    memPool.setObservedPollCallback((newTransactions, deletedTransactions, complete, poll) => {
      websocketHandler.handleMempoolObservation(complete, poll);
      timeMachineService.observePoll(newTransactions, deletedTransactions, complete);
      relayCollectorService.observeMempoolPoll(newTransactions, deletedTransactions, complete);
    });
    if (config.MEMPOOL.ENABLED) {
      developerIdentity.startOutboxWorker();
      // Cold schedule: one getblocktemplate every two minutes plus one after each block.
      templateCollectorService.startPolling();
      // Leased relay worker: reclaims expired leases on start, so a restart
      // mid-relay resumes instead of stranding the row.
      startPrivateRelayWorker();
      globalNetworkService.startSnapshots(10 * 60_000, () => blocks.getCurrentBlockHeight());
    }
    websocketHandler.setupConnectionHandling();
    if (config.MEMPOOL.ENABLED) {
      statistics.setNewStatisticsEntryCallback(websocketHandler.handleNewStatistic.bind(websocketHandler));
      memPool.setAsyncMempoolChangedCallback(websocketHandler.$handleMempoolChange.bind(websocketHandler));
      blocks.setNewAsyncBlockCallback(websocketHandler.handleNewBlock.bind(websocketHandler));
    }
    if (config.FIAT_PRICE.ENABLED) {
      priceUpdater.setRatesChangedCallback(websocketHandler.handleNewConversionRates.bind(websocketHandler));
    }
    loadingIndicators.setProgressChangedCallback(websocketHandler.handleLoadingChanged.bind(websocketHandler));

    void accelerationApi.connectWebsocket();
    if (config.STRATUM.ENABLED) {
      void stratumApi.connectWebsocket();
    }
  }

  setUpHttpApiRoutes(): void {
    bitcoinRoutes.initRoutes(this.app);
    capabilitiesRoutes.initRoutes(this.app);
    registerBip353Routes(this.app);
    // Who owns the address family depends on the backend, and the capability
    // report has to say so rather than assume it. With `esplora` this process
    // deliberately does not mount those routes: the Esplora index serves them
    // and the gateway sends `/api/` there. With `electrum` they are mounted
    // here. With `none` nothing serves them at all, which is the state that
    // reached production.
    if (capabilities.addressLookupEnabled()) {
      capabilities.markRoutesRegistered('addressLookup');
    }
    if (config.MEMPOOL.OFFICIAL) {
      bitcoinCoreRoutes.initRoutes(this.app);
    }
    // Clusters, chunks and the fee rate diagram are read from the mempool
    // this process already holds, so they cost no Bitcoin Core RPC call. With
    // the mempool switched off there is nothing to describe and the routes
    // stay unmounted rather than answering with an empty mempool.
    if (config.MEMPOOL.ENABLED) {
      mempoolIntelligenceRoutes.initRoutes(this.app);
      capabilities.markRoutesRegistered('mempoolIntelligence');
    }
    // The node console reads Bitcoin Core through an allowlist and never
    // through a name taken from a request. Mounted in every deployment,
    // because this process talks to Core whatever the address backend is,
    // and each section of the console reports its own unavailability rather
    // than the whole page going missing when one method is quiet.
    nodeConsoleRoutes.initRoutes(this.app);
    pricesRoutes.initRoutes(this.app);
    if (capabilities.statisticsEnabled()) {
      statisticsRoutes.initRoutes(this.app);
      capabilities.markRoutesRegistered('statistics');
    }
    if (capabilities.miningEnabled()) {
      miningRoutes.initRoutes(this.app);
      capabilities.markRoutesRegistered('mining');
    }
    if (Common.isLiquid()) {
      liquidRoutes.initRoutes(this.app);
    }
    if (config.LIGHTNING.ENABLED) {
      generalLightningRoutes.initRoutes(this.app);
      nodesRoutes.initRoutes(this.app);
      channelsRoutes.initRoutes(this.app);
    }
    if (config.MEMPOOL_SERVICES.ACCELERATIONS) {
      accelerationRoutes.initRoutes(this.app);
    }
    if (config.WALLETS.ENABLED) {
      servicesRoutes.initRoutes(this.app);
    }
    // These routes only proxy a hosted mempool API. With no such API
    // configured they could answer nothing but 500; leaving them unmounted
    // makes them 404 like any other route this deployment does not serve.
    if (!config.MEMPOOL.OFFICIAL && config.EXTERNAL_DATA_SERVER.MEMPOOL_API) {
      aboutRoutes.initRoutes(this.app);
    }
    // Capability route registration the optional reports read. Doing this
    // here keeps "the routes were mounted" a fact rather than a guess.
    if (Common.isLiquid()) {
      capabilities.markRoutesRegistered('liquid');
    }
    if (config.LIGHTNING.ENABLED) {
      capabilities.markRoutesRegistered('lightning');
    }
    capabilities.markRoutesRegistered('prices');
    if (config.MEMPOOL_SERVICES.ACCELERATIONS) {
      capabilities.markRoutesRegistered('accelerations');
    }
    if (config.WALLETS.ENABLED) {
      capabilities.markRoutesRegistered('wallets');
    }
    // The private Control Center adapter. Its guard refuses anything that
    // did not arrive over a private path with a valid signature.
    adminAdapterRoutes.initRoutes(this.app);
    fractalRoutes.initRoutes(this.app);
    zcashPrivacyRoutes.initRoutes(this.app);
    liquidObservatoryRoutes.initRoutes(this.app);
    dataStudioRoutes.initRoutes(this.app);
    networkObservatoryRoutes.initRoutes(this.app);
    taprootAssetsRoutes.initRoutes(this.app);
    arkRoutes.initRoutes(this.app);
    stratumV2Routes.initRoutes(this.app);
    l2ObservatoryRoutes.initRoutes(this.app);
    utxoSetRoutes.initRoutes(this.app);
    wildkinRoutes.initRoutes(this.app);
    policyLabRoutes.initRoutes(this.app);
    relayRoutes.initRoutes(this.app);
    timeMachineRoutes.initRoutes(this.app);
    templatesRoutes.initRoutes(this.app);
    utxoRoutes.initRoutes(this.app);
    graphRoutes.initRoutes(this.app);
    workbenchRoutes.initRoutes(this.app);
    verificationRoutes.initRoutes(this.app);
    queryStudioRoutes.initRoutes(this.app);
    watchlistsRoutes.initRoutes(this.app);
    knowledgeRoutes.initRoutes(this.app);
    protocolsRoutes.initRoutes(this.app);
    globalNetworkRoutes.initRoutes(this.app);
    lightningReliabilityRoutes.initRoutes(this.app);
    silentPaymentsRoutes.initRoutes(this.app);
    payjoinRoutes.initRoutes(this.app);
    rgbRoutes.initRoutes(this.app);
    ecashRoutes.initRoutes(this.app);
    consensusRoutes.initRoutes(this.app);
    quantumRoutes.initRoutes(this.app);
    blockspaceRoutes.initRoutes(this.app);
    reservesRoutes.initRoutes(this.app);
    dlcRoutes.initRoutes(this.app);
    simplicityRoutes.initRoutes(this.app);
    offchainRoutes.initRoutes(this.app);
    compactFiltersRoutes.initRoutes(this.app);
    bootstrapRoutes.initRoutes(this.app);
    multipartyRoutes.initRoutes(this.app);
    decentralizedMiningRoutes.initRoutes(this.app);
    paymentConnectivityRoutes.initRoutes(this.app);
    bitcoinStakingRoutes.initRoutes(this.app);
    swapsRoutes.initRoutes(this.app);
    arkVpackRoutes.initRoutes(this.app);
    lightningResilienceRoutes.initRoutes(this.app);
    blockPropagationRoutes.initRoutes(this.app);
    privateSubmissionRoutes.initRoutes(this.app);
    openTimestampsRoutes.initRoutes(this.app);
    consensusConformanceRoutes.initRoutes(this.app);
    nodeSecurityRoutes.initRoutes(this.app);
    collaborativePrivacyRoutes.initRoutes(this.app);
    // Nothing may be registered after these two.
    this.app.use(unknownRoute);
    this.app.use(unreadableBody);
  }

  healthCheck(): void {
    const now = Date.now();
    const stats = v8.getHeapStatistics();
    this.maxHeapSize = Math.max(stats.used_heap_size, this.maxHeapSize);
    const warnThreshold = 0.8 * stats.heap_size_limit;

    const byteUnits = getBytesUnit(Math.max(this.maxHeapSize, stats.heap_size_limit));

    if (!this.warnedHeapCritical && this.maxHeapSize > warnThreshold) {
      this.warnedHeapCritical = true;
      logger.warn(`Used ${(this.maxHeapSize / stats.heap_size_limit * 100).toFixed(2)}% of heap limit (${formatBytes(this.maxHeapSize, byteUnits, true)} / ${formatBytes(stats.heap_size_limit, byteUnits)})!`);
    }
    if (this.lastHeapLogTime === null || (now - this.lastHeapLogTime) > (this.heapLogInterval * 1000)) {
      logger.debug(`Memory usage: ${formatBytes(this.maxHeapSize, byteUnits)} / ${formatBytes(stats.heap_size_limit, byteUnits)}`);
      this.warnedHeapCritical = false;
      this.maxHeapSize = 0;
      this.lastHeapLogTime = now;
    }
  }

  private shuttingDown = false;
  /** Bound on the whole signal shutdown. The unit's TimeoutStopSec must be longer than this and the grace below, or systemd kills the process mid-save. */
  static readonly SHUTDOWN_DEADLINE_MS = 120_000;
  /** The off-thread backstop fires this long after the deadline, for a main thread blocked in a syscall. */
  static readonly SHUTDOWN_BACKSTOP_GRACE_MS = 30_000;
  /** After a complete drain nothing is left to save; open handles get this long to close on their own. */
  static readonly LEFTOVER_HANDLES_GRACE_MS = 5_000;
  /** In-flight HTTP responses get this long before their sockets are destroyed. */
  static readonly HTTP_DRAIN_GRACE_MS = 10_000;

  forceExit(exitEvent, code?: number): void {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    logger.debug(`triggering exit for signal: ${exitEvent}`);
    // An uncaught failure leaves application state uncertain: never serialize
    // fresh state from that process. The last atomic snapshot remains valid.
    // Nothing is left to save, and process.exit() would wait for a stuck disk sync.
    if (exitEvent === 'uncaughtException' || exitEvent === 'unhandledRejection') {
      endStuckProcess();
      return;
    }
    // Keep an incomplete or rejected drain alive for diagnosis, but only until
    // the deadline. Every snapshot is replaced by atomic rename (disk cache
    // chunks synchronously, RBF history by manifest pointer), so exiting at an
    // await leaves the previous complete snapshot; a hung owner otherwise
    // needs a manual kill -9, which loses the same work without the diagnosis.
    this.shutdownHold = setInterval(() => undefined, 60_000);
    const progress = new ShutdownProgress(startShutdownBackstop(Server.SHUTDOWN_DEADLINE_MS + Server.SHUTDOWN_BACKSTOP_GRACE_MS));
    // Unref'd: after a complete drain it fires only if a leftover handle keeps the process alive.
    setTimeout(() => {
      const complete = progress.phase === 'complete';
      logger.err(`Graceful shutdown did not exit within ${Server.SHUTDOWN_DEADLINE_MS / 1000} s; ${complete ? 'writers drained but open handles remain' : 'stuck in ' + progress.describe()}. Exiting.`);
      // Its writers are done, or one of them is stuck: only the first can exit normally.
      if (complete) process.exit(process.exitCode ?? 0);
      else endStuckProcess();
    }, Server.SHUTDOWN_DEADLINE_MS).unref();
    const track = <T>(owner: string, work: Promise<T>): Promise<T> => progress.track(owner, work);
    // A database refusal (a connection lost or a commit unconfirmed at any
    // point in this process's life) cannot be repaired by holding. The disk
    // cache does not depend on it, and runtime saves already ignore it, so
    // shutdown still saves and releases, then reports the refusal as status 1.
    let databaseRefusal: string | undefined;
    /** @asyncSafe A refusal is recorded instead of rejecting. */
    const drainDatabase = async (): Promise<void> => {
      try {
        await track('pqsb-indexer', pqsbSegwitService.stop());
        await track('database', DB.drain());
      } catch (error) {
        if (databaseRefusal === undefined) {
          databaseRefusal = error instanceof Error ? error.message : String(error);
          logger.err(`${databaseRefusal}; saving the disk cache and releasing resources anyway, exit status will be 1.`);
        }
      }
    };
    const httpDrain: Promise<void>[] = [];
    gracefulShutdown({
      stopAdmission: () => {
        for (const timer of this.timers) clearTimeout(timer);
        this.timers.clear();
        this.mainLoopWatchdog.end();
        rbfCache.stopRestore();
        indexer.stop();
        statistics.stop();
        poolsUpdater.stop();
        templateCollectorService.stopPolling();
        stopPrivateRelayWorker();
        developerIdentity.stopOutboxWorker();
        bootstrapService.stopWorker();
        backendInfo.stopPolling();
        runtimeMetrics.stop();
        // Upgraded sockets are independent of HTTP request completion. Close
        // their admission and start the close handshake before HTTP drain.
        for (const server of [this.wss, this.wssUnixSocket]) {
          if (server) {
            httpDrain.push(new Promise<void>((resolve, reject) => {
              server.close(error => error ? reject(error) : resolve());
            }));
            for (const client of server.clients) client.close(1001, 'Backend shutdown');
          }
        }
        // server.close() waits for every open response, and Server-Sent Event
        // streams never end on their own. Destroying the sockets only stops
        // delivery; handlers keep running and their writes drain below.
        for (const server of [this.server, this.serverUnixSocket]) {
          if (server?.listening) httpDrain.push(new Promise<void>((resolve, reject) => {
            const forceClose = setTimeout(() => {
              logger.warn(`HTTP connections still open after ${Server.HTTP_DRAIN_GRACE_MS / 1000} s of shutdown; closing them.`);
              server.closeAllConnections();
            }, Server.HTTP_DRAIN_GRACE_MS);
            server.close(error => { clearTimeout(forceClose); return error ? reject(error) : resolve(); });
          }));
        }
      },
      drainProducers: /** @asyncUnsafe The shutdown owner catches and holds on failure. */ async () => {
        await track('main loop and startup work', this.work.drain());
        await track('HTTP and WebSocket servers', Promise.all(httpDrain));
        await Promise.all([track('indexer', indexer.drain()), track('statistics', statistics.drain()), track('blocks', blocks.drain()),
          track('disk cache', diskCache.drain()), track('template collector', templateCollectorService.drain()),
          track('private relay worker', drainPrivateRelayWorker()), track('developer identity outbox', developerIdentity.drainOutboxWorker()),
          track('bootstrap worker', bootstrapService.drainWorker())]);
        // These independent recurrent owners still require their own source
        // completion contracts. Refuse to release resources in those profiles.
        if (config.LIGHTNING.ENABLED || config.REDIS.ENABLED || config.MEMPOOL.SPAWN_CLUSTER_PROCS || Common.isLiquid()) {
          throw new Error('Graceful drain is unavailable for enabled Lightning, Redis, clustered workers, or Liquid parser callbacks.');
        }
      },
      drainDatabase,
      flushHistory: /** @asyncUnsafe The shutdown owner catches and holds on failure. */ async () => {
        // The mempool is saved whatever these say, a refusal among them is reported afterwards.
        const others = await Promise.allSettled([track('time machine history', timeMachineService.closeHistory()), track('event bus', eventBus.drain()), track('fractal runtime', closeFractalRuntime())]);
        await track('disk cache save', diskCache.$saveCacheToDisk(true));
        await track('disk cache', diskCache.drain());
        const refused = others.find((result): result is PromiseRejectedResult => result.status === 'rejected');
        if (refused) throw refused.reason;
      },
      releaseResources: /** @asyncUnsafe The shutdown owner catches and holds on failure. */ async () => {
        await drainDatabase();
        await track('database pool close', DB.close());
        await track('selection worker', mempoolBlocks.closeSelectionWorker());
        await track('RBF body store', rbfCache.closeBodies());
        bitcoinApi.closeTransport?.();
        memPool.destroy();
        rbfCache.destroy();
        memoryCache.destroy();
        if (this.shutdownHold) clearInterval(this.shutdownHold);
        process.exitCode = databaseRefusal === undefined ? (code ?? 0) : 1;
        logger.notice('Native writers drained; waiting for remaining transport handles to close.');
      },
    }, progress).then(() => {
      // Unref'd: it fires only if a handle keeps the process alive. On 2026-12-26 that cost a release 100 s.
      setTimeout(() => {
        const kinds: Record<string, number> = {};
        for (const kind of (process as unknown as { getActiveResourcesInfo(): string[] }).getActiveResourcesInfo()) kinds[kind] = (kinds[kind] ?? 0) + 1;
        logger.warn(`Everything is saved, but handles are still open after ${Server.LEFTOVER_HANDLES_GRACE_MS / 1000} s: ${JSON.stringify(kinds)}. Exiting.`);
        process.exit(process.exitCode ?? 0);
      }, Server.LEFTOVER_HANDLES_GRACE_MS).unref();
    }).catch((error: unknown) => {
      logger.err(`Graceful shutdown held in ${progress.describe()} until the deadline: ` + (error instanceof Error ? error.message : String(error)));
      process.exitCode = code ?? 1;
    });
  }
  exitCleanup(): void {
    backendInfo.stopPolling();
    if (config.DATABASE.ENABLED) {
      // An error here would cancel the exit. The next start recognizes a lock file without its process.
      try { DB.releasePidLock(); } catch (e) { logger.warn('Database lock file could not be removed: ' + (e instanceof Error ? e.message : String(e))); }
    }
    this.server?.close();
    this.serverUnixSocket?.close();
    this.wss?.close();
    if (this.wssUnixSocket) {
      this.wssUnixSocket.close();
    }
  }
}

((): Server => new Server())();
