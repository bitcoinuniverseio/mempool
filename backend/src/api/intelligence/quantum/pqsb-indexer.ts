import { Transaction } from 'bitcoinjs-lib';
import config from '../../../config';
import logger from '../../../logger';
import bitcoinClient from '../../bitcoin/bitcoin-client';
import {
  PQSB_MAINNET_START_HEIGHT,
  PQSB_RULES_REVISION,
  PqsbFeedItem,
  PqsbFeedResponse,
  PqsbHealthResponse,
  PqsbLayoutId,
  PqsbTxLookupResponse,
} from './pqsb.models';
import {
  MariaDbPqsbStorage,
  PqsbFeedCursor,
  PqsbStorage,
  decodePqsbCursor,
  deriveCoverage,
} from './pqsb-store';
import {
  PQSB_METHODOLOGY_NOTICE,
  PQSB_PROFILE_BY_ID,
  verifyPqsbSegwitInput,
} from './pqsb-verifier';

export interface CoreBlockchainInfo {
  blocks: number;
  bestblockhash: string;
  pruned?: boolean;
  pruneheight?: number;
}

export interface CoreBlockV3TxVin {
  coinbase?: string;
  txid?: string;
  vout?: number;
  txinwitness?: string[];
  prevout?: {
    height?: number;
    value?: number;
    scriptPubKey?: {
      hex?: string;
    };
  };
}

export interface CoreBlockV3Tx {
  txid: string;
  hex?: string;
  vsize?: number;
  fee?: number;
  vin: CoreBlockV3TxVin[];
  vout?: { value?: number }[];
}

export interface CoreBlockV3 {
  hash: string;
  height: number;
  time: number;
  previousblockhash: string;
  tx: CoreBlockV3Tx[];
}

export interface PqsbCoreRpc {
  getBlockchainInfo(): Promise<CoreBlockchainInfo>;
  getBlockHash(height: number): Promise<string>;
  getBlockV3(hash: string): Promise<CoreBlockV3>;
}

const defaultCoreRpc: PqsbCoreRpc = {
  getBlockchainInfo: () => bitcoinClient.getBlockchainInfo(),
  getBlockHash: (height: number) => bitcoinClient.getBlockHash(height),
  getBlockV3: (hash: string) => bitcoinClient.getBlock(hash, 3),
};

function btcToSats(btc: number | undefined | null): number | null {
  if (typeof btc !== 'number' || !Number.isFinite(btc) || btc < 0) {
    return null;
  }
  return Math.round(btc * 1e8);
}

export function scanBlockVerbose3(
  block: CoreBlockV3,
  network: string
): { events: PqsbFeedItem[]; recognizedSpends: number; unknownCandidates: number } {
  const events: PqsbFeedItem[] = [];
  let recognizedSpends = 0;
  let unknownCandidates = 0;

  for (const tx of block.tx) {
    if (!tx || !Array.isArray(tx.vin) || tx.vin.length === 0) {
      continue;
    }
    // Fast candidate pre-filter before parsing raw tx hex
    const candidateVins: number[] = [];
    for (let vinIdx = 0; vinIdx < tx.vin.length; vinIdx++) {
      const vin = tx.vin[vinIdx];
      if (!vin || vin.coinbase) {
        continue;
      }
      const spkHex = vin.prevout?.scriptPubKey?.hex;
      if (typeof spkHex !== 'string' || spkHex.length !== 68 || !spkHex.startsWith('0020')) {
        continue;
      }
      const wit = vin.txinwitness;
      if (!Array.isArray(wit) || wit.length < 2) {
        continue;
      }
      const wsHex = wit[wit.length - 1];
      if (typeof wsHex !== 'string' || wsHex.length < 840) {
        continue;
      }
      candidateVins.push(vinIdx);
    }

    if (candidateVins.length === 0) {
      continue;
    }

    let parsedTx: Transaction | null = null;
    if (tx.hex) {
      try {
        parsedTx = Transaction.fromHex(tx.hex);
      } catch {
        parsedTx = null;
      }
    }

    let txOutputTotalSats: string | null = null;
    if (Array.isArray(tx.vout)) {
      let sum = 0n;
      let valid = true;
      for (const out of tx.vout) {
        const sats = btcToSats(out?.value);
        if (sats === null) {
          valid = false;
          break;
        }
        sum += BigInt(sats);
      }
      if (valid) {
        txOutputTotalSats = sum.toString();
      }
    }
    const txFeeSatsNum = btcToSats(tx.fee);

    for (const vinIdx of candidateVins) {
      const vin = tx.vin[vinIdx];
      const prevoutValueSats = btcToSats(vin.prevout?.value);
      const result = verifyPqsbSegwitInput({
        network,
        rawTxHex: tx.hex ?? null,
        parsedTx,
        vinIndex: vinIdx,
        prevoutScriptPubKeyHex: vin.prevout?.scriptPubKey?.hex ?? null,
        prevoutValueSats,
        witnessHex: vin.txinwitness ?? null,
      });

      if (result.outcome !== 'recognized_spend' && result.outcome !== 'unknown_layout') {
        continue;
      }
      if (!vin.txid || typeof vin.vout !== 'number' || prevoutValueSats === null) {
        continue;
      }

      if (result.outcome === 'recognized_spend') {
        recognizedSpends += 1;
      } else {
        unknownCandidates += 1;
      }

      events.push({
        eventKey: `${tx.txid.toLowerCase()}:${vinIdx}`,
        txid: tx.txid.toLowerCase(),
        vin: vinIdx,
        height: block.height,
        blockHash: block.hash.toLowerCase(),
        blockTime: block.time,
        status: 'confirmed',
        funding: {
          txid: vin.txid.toLowerCase(),
          vout: vin.vout,
          height: typeof vin.prevout?.height === 'number' ? vin.prevout.height : null,
        },
        inputValueSats: String(prevoutValueSats),
        txFeeSats: txFeeSatsNum !== null ? String(txFeeSatsNum) : null,
        txVsize: typeof tx.vsize === 'number' ? tx.vsize : null,
        txOutputTotalSats,
        outcome: result.outcome,
        layout: result.layout,
        layoutTitle: result.layoutTitle,
        layoutDetail: result.layoutDetail,
        witnessScriptSha256: result.witnessScriptSha256,
        witnessScriptBytes: result.witnessScriptBytes,
        witnessItems: result.witnessItems,
        dLengths: result.dLengths,
        checks: result.checks,
        attributedEstimate: result.attributedEstimate,
        rulesRevision: result.rulesRevision,
      });
    }
  }

  return { events, recognizedSpends, unknownCandidates };
}

export class PqsbValidationError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 400) {
    super(message);
  }
}

export class PqsbSegwitService {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;
  private activeSync: Promise<void> | null = null;

  constructor(
    private readonly storage: PqsbStorage = new MariaDbPqsbStorage(),
    private readonly rpc: PqsbCoreRpc = defaultCoreRpc,
    private readonly options: {
      chain?: 'bitcoin';
      network?: string;
      startHeight?: number;
      enabled?: boolean;
      pollIntervalMs?: number;
      backfillYieldMs?: number;
    } = {}
  ) {}

  get chain(): 'bitcoin' {
    return this.options.chain ?? 'bitcoin';
  }

  get network(): string {
    return this.options.network ?? config.MEMPOOL.NETWORK;
  }

  get startHeight(): number {
    return this.options.startHeight ?? PQSB_MAINNET_START_HEIGHT;
  }

  isEnabled(): boolean {
    if (this.options.enabled !== undefined) {
      return this.options.enabled;
    }
    return (
      process.env.PQSB_INDEXER_DISABLED !== 'true' &&
      config.DATABASE.ENABLED === true &&
      this.network === 'mainnet'
    );
  }

  start(): void {
    if (!this.isEnabled() || this.timer) {
      return;
    }
    this.stopped = false;
    const pollMs = this.options.pollIntervalMs ?? 20_000;
    const kick = () => {
      if (this.stopped || this.running) {
        return;
      }
      this.activeSync = this.syncOnce().catch((err) => {
        logger.warn(`PQSB-SegWit indexer sync error: ${err instanceof Error ? err.message : String(err)}`);
      });
    };
    setTimeout(kick, 2500).unref();
    this.timer = setInterval(kick, pollMs);
    this.timer.unref();
    logger.info(`PQSB-SegWit indexer scheduled from block ${this.startHeight} on ${this.chain}/${this.network}`);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.activeSync) {
      await this.activeSync.catch(() => undefined);
    }
  }

  async syncOnce(): Promise<void> {
    if (!this.isEnabled() || this.running || this.stopped) {
      return;
    }
    this.running = true;
    try {
      await this.storage.ensureSchema();
      const info = await this.rpc.getBlockchainInfo();
      const observedTipHeight = info.blocks;
      const observedTipHash = info.bestblockhash.toLowerCase();

      if (observedTipHeight < this.startHeight) {
        await this.storage.updateObservedTip(
          this.chain,
          this.network,
          observedTipHeight,
          observedTipHash,
          null,
          null
        );
        return;
      }

      let state = await this.storage.getState(this.chain, this.network);

      // Reorg check on existing stored tip before advancing
      if (state && state.indexedTipHeight !== null && state.indexedTipHash) {
        let checkHeight = Math.min(state.indexedTipHeight, observedTipHeight);
        let chainHash = (await this.rpc.getBlockHash(checkHeight)).toLowerCase();
        const storedAtCheck = await this.storage.getBlock(this.chain, this.network, checkHeight);
        if (!storedAtCheck || storedAtCheck.blockHash !== chainHash || state.indexedTipHeight > observedTipHeight) {
          let ancestor = checkHeight - 1;
          while (ancestor >= this.startHeight) {
            const stored = await this.storage.getBlock(this.chain, this.network, ancestor);
            const expectedHash = (await this.rpc.getBlockHash(ancestor)).toLowerCase();
            if (stored && stored.blockHash === expectedHash) {
              break;
            }
            ancestor -= 1;
          }
          const rollbackFrom = Math.max(this.startHeight, ancestor + 1);
          const newTipHeight = ancestor >= this.startHeight ? ancestor : null;
          const newTipHash =
            newTipHeight !== null
              ? (await this.storage.getBlock(this.chain, this.network, newTipHeight))?.blockHash ?? null
              : null;
          logger.notice(
            `PQSB-SegWit reorg detected; rolling back blocks >= ${rollbackFrom} (new tip: ${newTipHeight ?? 'none'})`
          );
          await this.storage.rollbackFromHeight(
            this.chain,
            this.network,
            rollbackFrom,
            newTipHeight,
            newTipHash,
            observedTipHeight,
            observedTipHash
          );
          state = await this.storage.getState(this.chain, this.network);
        }
      }

      let nextHeight =
        state && state.indexedTipHeight !== null
          ? state.indexedTipHeight + 1
          : this.startHeight;

      if (nextHeight > observedTipHeight) {
        await this.storage.updateObservedTip(
          this.chain,
          this.network,
          observedTipHeight,
          observedTipHash,
          null,
          null
        );
        return;
      }

      if (info.pruned && typeof info.pruneheight === 'number' && info.pruneheight > nextHeight) {
        const note = `Bitcoin Core node is pruned above height ${nextHeight} (pruneheight=${info.pruneheight}); historical PQSB coverage is incomplete.`;
        logger.warn(note);
        await this.storage.updateObservedTip(
          this.chain,
          this.network,
          observedTipHeight,
          observedTipHash,
          note,
          null
        );
        return;
      }

      const yieldMs = this.options.backfillYieldMs ?? 20;
      let processedThisPass = 0;

      while (!this.stopped && nextHeight <= observedTipHeight) {
        const hash = (await this.rpc.getBlockHash(nextHeight)).toLowerCase();
        const block = await this.rpc.getBlockV3(hash);

        // Verify linkage against stored parent block (detects mid-sync reorgs)
        if (nextHeight > this.startHeight) {
          const prevStored = await this.storage.getBlock(this.chain, this.network, nextHeight - 1);
          if (prevStored && prevStored.blockHash !== block.previousblockhash.toLowerCase()) {
            let ancestor = nextHeight - 2;
            while (ancestor >= this.startHeight) {
              const stored = await this.storage.getBlock(this.chain, this.network, ancestor);
              const expectedHash = (await this.rpc.getBlockHash(ancestor)).toLowerCase();
              if (stored && stored.blockHash === expectedHash) {
                break;
              }
              ancestor -= 1;
            }
            const rollbackFrom = Math.max(this.startHeight, ancestor + 1);
            const newTipHeight = ancestor >= this.startHeight ? ancestor : null;
            const newTipHash =
              newTipHeight !== null
                ? (await this.storage.getBlock(this.chain, this.network, newTipHeight))?.blockHash ?? null
                : null;
            logger.notice(`PQSB-SegWit mid-sync reorg detected; rolling back >= ${rollbackFrom}`);
            await this.storage.rollbackFromHeight(
              this.chain,
              this.network,
              rollbackFrom,
              newTipHeight,
              newTipHash,
              observedTipHeight,
              observedTipHash
            );
            nextHeight = rollbackFrom;
            continue;
          }
        }

        const scanned = scanBlockVerbose3(block, this.network);
        await this.storage.commitBlock(
          this.chain,
          this.network,
          {
            height: block.height,
            blockHash: block.hash.toLowerCase(),
            prevBlockHash: block.previousblockhash.toLowerCase(),
            blockTime: block.time,
            txCount: block.tx.length,
            recognizedSpends: scanned.recognizedSpends,
            unknownCandidates: scanned.unknownCandidates,
            rulesRevision: PQSB_RULES_REVISION,
          },
          scanned.events,
          observedTipHeight,
          observedTipHash
        );

        processedThisPass += 1;
        if (processedThisPass % 100 === 0 || nextHeight === observedTipHeight) {
          logger.info(
            `PQSB-SegWit indexed through block ${nextHeight}/${observedTipHeight} (+${processedThisPass} blocks this pass)`
          );
        }
        nextHeight += 1;
        if (yieldMs > 0 && nextHeight <= observedTipHeight) {
          await new Promise((r) => setTimeout(r, yieldMs));
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`PQSB-SegWit sync failed: ${msg}`);
      try {
        const existing = await this.storage.getState(this.chain, this.network);
        if (existing && existing.observedTipHeight !== null && existing.observedTipHash) {
          await this.storage.updateObservedTip(
            this.chain,
            this.network,
            existing.observedTipHeight,
            existing.observedTipHash,
            existing.gapNote,
            msg.slice(0, 250)
          );
        }
      } catch {
        // Ignore secondary error logging failure
      }
    } finally {
      this.running = false;
    }
  }

  /** @asyncUnsafe */
  async getFeed(params: {
    limitRaw?: unknown;
    cursorRaw?: unknown;
    layoutRaw?: unknown;
    includeUnknownRaw?: unknown;
  }): Promise<PqsbFeedResponse> {
    if (!this.isEnabled()) {
      throw new PqsbValidationError(
        'pqsb-indexer-unavailable',
        'PQSB-SegWit index is only served on Bitcoin mainnet with the Explorer database enabled.',
        503
      );
    }

    let limit = 25;
    if (params.limitRaw !== undefined && params.limitRaw !== '') {
      const parsed = Number(params.limitRaw);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
        throw new PqsbValidationError('invalid-limit', 'limit must be an integer between 1 and 100.', 400);
      }
      limit = parsed;
    }

    let cursor: PqsbFeedCursor | null = null;
    if (params.cursorRaw !== undefined && params.cursorRaw !== '') {
      if (typeof params.cursorRaw !== 'string') {
        throw new PqsbValidationError('invalid-cursor', 'cursor must be a valid opaque pagination token.', 400);
      }
      cursor = decodePqsbCursor(params.cursorRaw);
      if (!cursor) {
        throw new PqsbValidationError('invalid-cursor', 'cursor is malformed.', 400);
      }
    }

    let layout: PqsbLayoutId | null = null;
    if (params.layoutRaw !== undefined && params.layoutRaw !== '') {
      if (typeof params.layoutRaw !== 'string' || !(params.layoutRaw in PQSB_PROFILE_BY_ID)) {
        throw new PqsbValidationError(
          'invalid-layout',
          `layout must be one of: ${Object.keys(PQSB_PROFILE_BY_ID).join(', ')}.`,
          400
        );
      }
      layout = params.layoutRaw as PqsbLayoutId;
    }

    let includeUnknown = false;
    if (params.includeUnknownRaw !== undefined && params.includeUnknownRaw !== '') {
      if (params.includeUnknownRaw === 'true' || params.includeUnknownRaw === true) {
        includeUnknown = true;
      } else if (params.includeUnknownRaw === 'false' || params.includeUnknownRaw === false) {
        includeUnknown = false;
      } else {
        throw new PqsbValidationError('invalid-include-unknown', 'include_unknown must be true or false.', 400);
      }
    }

    const [state, summary, page] = await Promise.all([
      this.storage.getState(this.chain, this.network),
      this.storage.getSummary(this.chain, this.network),
      this.storage.queryFeed(this.chain, this.network, { limit, cursor, layout, includeUnknown }),
    ]);

    return {
      schemaVersion: 'universe-pqsb-segwit-feed-v1',
      chain: this.chain,
      network: this.network,
      rulesRevision: PQSB_RULES_REVISION,
      coverage: deriveCoverage(state, true),
      summary,
      items: page.items,
      nextCursor: page.nextCursor,
      methodology: PQSB_METHODOLOGY_NOTICE,
    };
  }

  /** @asyncUnsafe */
  async getTransactionLookup(txidRaw: string): Promise<PqsbTxLookupResponse> {
    if (!this.isEnabled()) {
      throw new PqsbValidationError(
        'pqsb-indexer-unavailable',
        'PQSB-SegWit index is only served on Bitcoin mainnet with the Explorer database enabled.',
        503
      );
    }
    if (typeof txidRaw !== 'string' || !/^[0-9a-fA-F]{64}$/.test(txidRaw)) {
      throw new PqsbValidationError('invalid-txid', 'Provide a valid 64-character hexadecimal txid.', 400);
    }
    const txid = txidRaw.toLowerCase();
    const [state, lookup] = await Promise.all([
      this.storage.getState(this.chain, this.network),
      this.storage.queryByTxid(this.chain, this.network, txid),
    ]);

    return {
      schemaVersion: 'universe-pqsb-segwit-tx-v1',
      chain: this.chain,
      network: this.network,
      txid,
      rulesRevision: PQSB_RULES_REVISION,
      coverage: deriveCoverage(state, true),
      hasRecognizedSpend: lookup.spends.length > 0,
      hasFundingLink: lookup.fundingLinks.length > 0,
      spends: lookup.spends,
      fundingLinks: lookup.fundingLinks,
      unknownCandidatesExcluded: lookup.unknownCandidatesExcluded,
      methodology: PQSB_METHODOLOGY_NOTICE,
    };
  }

  /** @asyncUnsafe */
  async getHealth(): Promise<PqsbHealthResponse> {
    const enabled = this.isEnabled();
    if (!enabled) {
      return {
        schemaVersion: 'universe-pqsb-segwit-health-v1',
        chain: this.chain,
        network: this.network,
        enabled: false,
        rulesRevision: PQSB_RULES_REVISION,
        coverage: deriveCoverage(null, false),
        summary: {
          recognizedSpendInputs: 0,
          recognizedSpendTransactions: 0,
          recognizedInputValueSats: '0',
          byLayout: {},
          unknownSegwitCandidatesExcluded: 0,
        },
      };
    }
    const [state, summary] = await Promise.all([
      this.storage.getState(this.chain, this.network),
      this.storage.getSummary(this.chain, this.network),
    ]);
    return {
      schemaVersion: 'universe-pqsb-segwit-health-v1',
      chain: this.chain,
      network: this.network,
      enabled: true,
      rulesRevision: PQSB_RULES_REVISION,
      coverage: deriveCoverage(state, true),
      summary,
    };
  }
}

export const pqsbSegwitService = new PqsbSegwitService();
