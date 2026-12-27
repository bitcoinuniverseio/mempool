import { Application, Request, Response } from 'express';
import axios from 'axios';
import * as bitcoinjs from 'bitcoinjs-lib';
import config from '../../config';
import websocketHandler from '../websocket-handler';
import mempool from '../mempool';
import feeApi from '../fee-api';
import mempoolBlocks from '../mempool-blocks';
import { FeeHistogramCache } from '../fee-histogram';
import bitcoinApi, { bitcoinCoreApi } from './bitcoin-api-factory';
import { Common } from '../common';
import backendInfo from '../backend-info';
import { indexedCheckpoint } from '../backend-info-checkpoint';
import transactionUtils from '../transaction-utils';
import { IEsploraApi } from './esplora-api.interface';
import loadingIndicators from '../loading-indicators';
import { TransactionExtended } from '../../mempool.interfaces';
import logger from '../../logger';
import blocks from '../blocks';
import bitcoinClient from './bitcoin-client';
import difficultyAdjustment from '../difficulty-adjustment';
import transactionRepository from '../../repositories/TransactionRepository';
import rbfCache from '../rbf-cache';
import { rbfRestoreState, RbfSnapshotError } from '../rbf-snapshot';
import { calculateMempoolTxCpfp } from '../cpfp';
import { describeSendFailure, SendCall } from './send-outcome';
import { handleError } from '../../utils/api';
import { classifyAddressError, sendAddressError } from './address-errors';
import { KnownBlock, LastKnownAddressReader } from './address-last-known';
import { addressReadAdmission } from './address-read-admission';
import poolsUpdater from '../../tasks/pools-updater';
import chainTips from '../chain-tips';
import { readUnsignedInteger, sourceNotFound } from './route-input';
import { BlockHashReads } from './block-hash-reads';
import { readBlockPage } from './block-page-read';
import { ConfirmedReads, liveOrProven } from './confirmed-reads';
import { OperatedIndex } from './operated-index';
import { initUtxoReconstructionRoutes } from './utxo-reconstruction.routes';
import { initChainSourceIdentityRoutes } from './chain-source-identity.routes';
import { SpvProofReader } from '../intelligence/verification/spv-proof';
import { VerificationEvidenceError } from '../intelligence/verification/verification-errors';

const TXID_REGEX = /^[a-f0-9]{64}$/i;
const BLOCK_HASH_REGEX = /^[a-f0-9]{64}$/i;
const ADDRESS_REGEX = /^[a-z0-9]{2,120}$/i;
const SCRIPT_HASH_REGEX = /^[a-f0-9]{64}$/i;
const mempoolFeeHistogram = new FeeHistogramCache();

/** Cancel optional native address reads on disconnect; completed responses are harmless. */
type IndexReaders = { confirmed: ConfirmedReads; lastKnown: LastKnownAddressReader };
let indexReaders: IndexReaders | null | undefined;
/** Built on first use. A mistake in this optional setting must not stop the backend. */
function operatedIndexReaders(): IndexReaders | null {
  if (indexReaders === undefined) {
    indexReaders = null;
    try {
      const url = config.ELECTRUM.INDEX_HTTP_URL;
      if (url) {
        const index = new OperatedIndex<KnownBlock>(url, config.MEMPOOL.NETWORK, () => blocks.getBlocks());
        indexReaders = { confirmed: new ConfirmedReads(index), lastKnown: new LastKnownAddressReader(index) };
      }
    } catch (e) {
      logger.err('Reads from the index are off: ' + (e instanceof Error ? e.message : e));
    }
  }
  return indexReaders;
}

function addressRequestSignal(req: Request, res: Response): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  const close = (): void => { if (!res.writableEnded) { abort(); } };
  req.once('aborted', abort); res.once('close', close);
  if (req.aborted || res.destroyed) { abort(); }
  return { signal: controller.signal, release: (): void => { req.removeListener('aborted', abort); res.removeListener('close', close); } };
}

/** Optional Core amounts are exact, finite, nonnegative and bounded; zero stays explicit. */
function optionalRpcAmount(value: unknown, maximum: number): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > 64) throw new Error('Invalid optional RPC amount');
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]{1,3}))?$/.exec(value);
  if (!match) throw new Error('Invalid optional RPC amount');
  const coefficient = BigInt(match[1] + (match[2] || '')), scale = 8 + Number(match[3] || 0) - (match[2]?.length || 0);
  const divisor = scale < 0 ? 10n ** BigInt(-scale) : 1n;
  if (coefficient % divisor !== 0n) throw new Error('Invalid optional RPC amount precision');
  const atomic = scale < 0 ? coefficient / divisor : coefficient * 10n ** BigInt(scale);
  if (atomic > BigInt(maximum * 100000000)) throw new Error('Optional RPC amount exceeds its bound');
  return Number(atomic) / 100000000;
}

class BitcoinRoutes {
  public initRoutes(app: Application) {
    initUtxoReconstructionRoutes(app);
    initChainSourceIdentityRoutes(app);
    app
      .get(config.MEMPOOL.API_URL_PREFIX + 'transaction-times', this.getTransactionTimes)
      .get(config.MEMPOOL.API_URL_PREFIX + 'cpfp/:txId', this.$getCpfpInfo)
      .get(config.MEMPOOL.API_URL_PREFIX + 'difficulty-adjustment', this.getDifficultyChange)
      .get(config.MEMPOOL.API_URL_PREFIX + 'fees/recommended', this.getRecommendedFees)
      .get(config.MEMPOOL.API_URL_PREFIX + 'fees/precise', this.getPreciseRecommendedFees)
      .get(config.MEMPOOL.API_URL_PREFIX + 'fees/estimate', this.getFeeEstimate)
      .get(config.MEMPOOL.API_URL_PREFIX + 'fees/mempool-blocks', this.getMempoolBlocks)
      .get(config.MEMPOOL.API_URL_PREFIX + 'backend-info', this.getBackendInfo)
      .get(config.MEMPOOL.API_URL_PREFIX + 'init-data', this.getInitData)
      .get(config.MEMPOOL.API_URL_PREFIX + 'validate-address/:address', this.validateAddress)
      .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/rbf', this.getRbfHistory)
      .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/cached', this.getCachedTx)
      .get(config.MEMPOOL.API_URL_PREFIX + 'replacements', this.getRbfReplacements)
      .get(config.MEMPOOL.API_URL_PREFIX + 'fullrbf/replacements', this.getFullRbfReplacements)
      .post(config.MEMPOOL.API_URL_PREFIX + 'tx/push', this.$postTransactionForm.bind(this))
      .get(config.MEMPOOL.API_URL_PREFIX + 'blocks', this.getBlocks.bind(this))
      .get(config.MEMPOOL.API_URL_PREFIX + 'blocks/:height', this.getBlocks.bind(this))
      .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash', this.getBlock)
      .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/summary', this.getStrippedBlockTransactions)
      .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/tx/:txid/summary', this.getStrippedBlockTransaction)
      .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/audit-summary', this.getBlockAuditSummary)
      .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/tx/:txid/audit', this.$getBlockTxAuditSummary)
      .get(config.MEMPOOL.API_URL_PREFIX + 'blocks/tip/height', this.getBlockTipHeight)
      .post(config.MEMPOOL.API_URL_PREFIX + 'psbt/addparents', this.postPsbtCompletion)
      .get(config.MEMPOOL.API_URL_PREFIX + 'blocks-bulk/:from', this.getBlocksByBulk.bind(this))
      .get(config.MEMPOOL.API_URL_PREFIX + 'blocks-bulk/:from/:to', this.getBlocksByBulk.bind(this))
      .get(config.MEMPOOL.API_URL_PREFIX + 'chain-tips', this.getChainTips.bind(this))
      .get(config.MEMPOOL.API_URL_PREFIX + 'stale-tips', this.getStaleTips.bind(this))
      .post(config.MEMPOOL.API_URL_PREFIX + 'prevouts', this.$getPrevouts)
      .post(config.MEMPOOL.API_URL_PREFIX + 'cpfp', this.getCpfpLocalTxs)
      // Temporarily add txs/package endpoint for all backends until esplora supports it
      .post(config.MEMPOOL.API_URL_PREFIX + 'txs/package', this.$submitPackage.bind(this))
      // Internal routes
      .get(config.MEMPOOL.API_URL_PREFIX + 'internal/blocks/definition/list', this.getBlockDefinitionHashes)
      .get(config.MEMPOOL.API_URL_PREFIX + 'internal/blocks/definition/current', this.getCurrentBlockDefinitionHash)
      .get(config.MEMPOOL.API_URL_PREFIX + 'internal/blocks/:definitionHash', this.getBlocksByDefinitionHash)
      .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/txs/summary/:afterTxid?', this.getAddressTransactionSummary)
      .get(config.MEMPOOL.API_URL_PREFIX + 'scripthash/:scripthash/txs/summary/:afterTxid?', this.getScriptHashTransactionSummary)
      ;

      if (config.MEMPOOL.BACKEND !== 'esplora') {
        app
          .get(config.MEMPOOL.API_URL_PREFIX + 'mempool', this.getMempool)
          .get(config.MEMPOOL.API_URL_PREFIX + 'mempool/txids', this.getMempoolTxIds)
          .get(config.MEMPOOL.API_URL_PREFIX + 'mempool/recent', this.getRecentMempoolTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId', this.getTransaction)
          .post(config.MEMPOOL.API_URL_PREFIX + 'tx', this.$postTransaction.bind(this))
          .post(config.MEMPOOL.API_URL_PREFIX + 'txs/test', this.$testTransactions.bind(this))
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/hex', this.getRawTransaction)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/raw', this.getRawTransactionBytes)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/status', this.getTransactionStatus)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/outspend/:vout', this.getTransactionOutspend)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/outspends', this.getTransactionOutspends)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/merkle-proof', this.getTransactionMerkleProof)
          .get(config.MEMPOOL.API_URL_PREFIX + 'tx/:txId/merkleblock-proof', this.getTransactionMerkleBlockProof)
          .get(config.MEMPOOL.API_URL_PREFIX + 'txs/outspends', this.$getBatchedOutspends)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/header', this.getBlockHeader)
          .get(config.MEMPOOL.API_URL_PREFIX + 'blocks/tip/hash', this.getBlockTipHash)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/raw', this.getRawBlock)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/txids', this.getTxIdsForBlock)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/txid/:index', this.getTxIdAtIndex)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/status', this.getBlockStatus)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/txs', this.getBlockTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block/:hash/txs/:index', this.getBlockTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'block-height/:height', this.getBlockHeight)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address', this.getAddress)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/txs', this.getAddressTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/txs/chain/:lastTxId?', this.getAddressChainTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/txs/mempool', this.getAddressMempoolTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/utxo', this.getAddressUtxo)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/last-known', this.getLastKnownAddress)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address/:address/last-known/txs', this.getLastKnownAddress)
          .get(config.MEMPOOL.API_URL_PREFIX + 'scripthash/:scripthash', this.getScriptHash)
          .get(config.MEMPOOL.API_URL_PREFIX + 'scripthash/:scripthash/txs', this.getScriptHashTransactions)
          .get(config.MEMPOOL.API_URL_PREFIX + 'scripthash/:scripthash/utxo', this.getScriptHashUtxo)
          .get(config.MEMPOOL.API_URL_PREFIX + 'address-prefix/:prefix', this.getAddressPrefix)
          ;
      }
  }


  /**
   * IMPLEMENTATION-HANDOFF [API-05] [API-05-REST]
   * DEF-FEES; C-HTTP-FEES. getInitData currently serves cached serialized fees
   * even when both recommended-fee routes below correctly return503.
   * 1. Keep getRecommendedFees/getPreciseRecommendedFees fail-closed. Consume
   *    the producer's versioned feeEstimate contract from API-05-PRODUCER;
   *    refresh/invalidate bootstrap readiness without relabeling cached values.
   * 2. Make REST/bootstrap/socket disagreeing readiness a regression failure.
   *    Retain useful block data when fees are unavailable; do not fail the
   *    whole init response or make every page poll the fee route separately.
   * Verify fee-readiness.test.ts (PROPOSED NEW) and existing fee/socket tests,
   * then paired dashboard and clock Signet checks. Dependency API-01, API-05
   * producer/consumer contract. Rollback both sides as one coherent artifact.
   */
  private getInitData(req: Request, res: Response) {
    try {
      const result = websocketHandler.getSerializedInitData();
      res.set('Content-Type', 'application/json');
      res.send(result);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get init data');
    }
  }

  private getRecommendedFees(req: Request, res: Response) {
    if (!mempool.isInSync()) {
      res.statusCode = 503;
      res.send('Service Unavailable');
      return;
    }
    const result = feeApi.getObservedRecommendedFee(false);
    if (!result) { res.status(503).send('Service Unavailable'); return; }
    res.json(result);
  }

  /**
   * The estimate with its evidence. It answers 200 whether or not the values
   * are current, because `status` says which: `values` holds current fees only,
   * and older ones appear as `lastKnown`, with the time their mempool was read.
   */
  private getFeeEstimate(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...feeApi.getFeeEstimate(), servedAt: new Date(Date.now()).toISOString() });
  }

  private getPreciseRecommendedFees(req: Request, res: Response) {
    if (!mempool.isInSync()) {
      res.statusCode = 503;
      res.send('Service Unavailable');
      return;
    }
    const result = feeApi.getObservedRecommendedFee(true);
    if (!result) { res.status(503).send('Service Unavailable'); return; }
    res.json(result);
  }

  private getMempoolBlocks(req: Request, res: Response) {
    try {
      const result = mempoolBlocks.getMempoolBlocks();
      res.json(result);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get mempool blocks');
    }
  }

  private getTransactionTimes(req: Request, res: Response) {
    if (!req.query.txId || typeof req.query.txId !== 'object') {
      handleError(req, res, 400, 'invalid txId format');
      return;
    }
    const txIds: string[] = [];
    for (const txid of Object.values(req.query.txId)) {
      if (typeof txid === 'string' && TXID_REGEX.test(txid)) {
        txIds.push(txid);
      }
    }

    const times = mempool.getFirstSeenForTransactions(txIds);
    res.json(times);
  }

  private async $getBatchedOutspends(req: Request, res: Response): Promise<IEsploraApi.Outspend[][] | void> {
    const txids_csv = req.query.txids;
    if (!txids_csv || typeof txids_csv !== 'string') {
      handleError(req, res, 500, 'Invalid txids format');
      return;
    }
    const txids = txids_csv.split(',');
    if (txids.length > 50) {
      handleError(req, res, 400, 'Too many txids requested');
      return;
    }
    if (txids.some((txid) => !TXID_REGEX.test(txid))) {
      handleError(req, res, 400, 'Invalid txids format');
      return;
    }

    try {
      const batchedOutspends = await bitcoinApi.$getBatchedOutspends(txids);
      res.json(batchedOutspends);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'At least one transaction');
    }
  }

  private async $getCpfpInfo(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }

    const tx = mempool.getMempool()[req.params.txId];
    if (tx) {
      if (tx?.cpfpChecked) {
        res.json({
          ancestors: tx.ancestors,
          bestDescendant: tx.bestDescendant || null,
          descendants: tx.descendants || null,
          effectiveFeePerVsize: tx.effectiveFeePerVsize || null,
          sigops: tx.sigops,
          fee: tx.fee,
          adjustedVsize: tx.adjustedVsize,
          acceleration: tx.acceleration,
          acceleratedBy: tx.acceleratedBy || undefined,
          acceleratedAt: tx.acceleratedAt || undefined,
          feeDelta: tx.feeDelta || undefined,
        });
        return;
      }

      const cpfpInfo = calculateMempoolTxCpfp(tx, mempool.getMempool());

      res.json(cpfpInfo);
      return;
    } else {
      let cpfpInfo;
      if (config.DATABASE.ENABLED) {
        try {
          cpfpInfo = await transactionRepository.$getCpfpInfo(req.params.txId);
        } catch (e) {
          handleError(req, res, 500, 'Failed to get CPFP info');
          return;
        }
      }
      if (cpfpInfo) {
        res.json(cpfpInfo);
        return;
      } else {
        res.json({
          ancestors: []
        });
        return;
      }
    }
  }

  private getBackendInfo(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...backendInfo.getBackendInfo(),
      checkpoint: indexedCheckpoint(blocks.getBlocks(), config.MEMPOOL.NETWORK),
    });
  }

  private static isMissing(error: unknown): boolean {
    const text = error instanceof Error ? error.message : String((error as { message?: unknown } | null)?.message ?? error);
    // Core answers "no such transaction" while it is still building its index.
    return !/process of being indexed/i.test(text)
      && (sourceNotFound(error) || BitcoinRoutes.isTransactionNotFoundError(error));
  }

  private static readonly blockHashes = new BlockHashReads(height => bitcoinApi.$getBlockHash(height), error => BitcoinRoutes.isMissing(error));

  /** Marks an answer that came from the index, so that a check can tell the two apart. @asyncUnsafe */
  private static async $liveOrProven<T>(res: Response, live: () => Promise<T>, proven: (index: ConfirmedReads) => Promise<T>): Promise<T> {
    const index = operatedIndexReaders()?.confirmed ?? null;
    const answer = await liveOrProven(live, index && (() => proven(index)), BitcoinRoutes.isMissing);
    if (answer.proven) { res.setHeader('X-Universe-Source', 'confirmed-index'); }
    return answer.value;
  }

  /**
   * Answers a failed lookup: 404 only when the source said the thing does not
   * exist, otherwise 503. A 500 "Failed to get ..." could mean either, and the
   * website shows it as something that may not exist, so an outage made a real
   * payment look missing.
   */
  private static sendLookupError(req: Request, res: Response, error: unknown, thing: string): void {
    const missing = BitcoinRoutes.isMissing(error);
    handleError(req, res, missing ? 404 : 503, missing ? `${thing} not found` : `${thing} is temporarily unavailable`);
  }

  private static isTransactionNotFoundError(e: unknown): boolean {
    if (!e) { return false; }
    let raw = '';
    if (e instanceof Error) {
      raw = e.message || '';
    } else if (typeof e === 'string') {
      raw = e;
    } else if (typeof e === 'object') {
      const rec = e as Record<string, unknown>;
      raw = typeof rec.message === 'string' ? rec.message : JSON.stringify(e);
    } else {
      raw = String(e);
    }
    const msg = raw.toLowerCase();
    const code = typeof (e as { code?: unknown }).code === 'number' ? (e as { code: number }).code : null;
    const status = (e as { response?: { status?: number }; status?: number }).response?.status ?? (e as { status?: number }).status;
    return (
      code === -5 ||
      code === -8 ||
      status === 404 ||
      msg.includes('no such mempool or blockchain transaction') ||
      msg.includes('no such transaction') ||
      msg.includes('transaction not found') ||
      msg.includes('missing transaction') ||
      msg.includes('not found') ||
      (msg.includes('daemon error') && (msg.includes('-5') || msg.includes('no such')))
    );
  }

  private async getTransaction(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 400, `Invalid transaction ID`);
      return;
    }
    try {
      res.json(await BitcoinRoutes.$liveOrProven<object>(res,
        () => transactionUtils.$getTransactionExtended(req.params.txId, true, false, false, true),
        async index => transactionUtils.extendMempoolTransaction(await index.transaction(req.params.txId))));
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  private async getRawTransaction(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 400, `Invalid transaction ID`);
      return;
    }
    try {
      const hex = await BitcoinRoutes.$liveOrProven(res,
        async () => (await bitcoinApi.$getRawTransaction(req.params.txId, true)).hex,
        index => index.hex(req.params.txId));
      res.setHeader('content-type', 'text/plain');
      res.send(hex);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  /**
   * Takes the PSBT as text/plain body, parses it, and adds the full
   * parent transaction to each input that doesn't already have it.
   * This is used for BTCPayServer / Trezor users which need access to
   * the full parent transaction even with segwit inputs.
   * It will respond with a text/plain PSBT in the same format (hex|base64).
   */
  private async postPsbtCompletion(req: Request, res: Response): Promise<void> {
    res.setHeader('content-type', 'text/plain');
    const notFoundError = `Couldn't get transaction hex for parent of input`;
    try {
      let psbt: bitcoinjs.Psbt;
      let format: 'hex' | 'base64';
      let isModified = false;
      try {
        psbt = bitcoinjs.Psbt.fromBase64(req.body);
        format = 'base64';
      } catch (e1) {
        try {
          psbt = bitcoinjs.Psbt.fromHex(req.body);
          format = 'hex';
        } catch (e2) {
          throw new Error(`Unable to parse PSBT`);
        }
      }
      for (const [index, input] of psbt.data.inputs.entries()) {
        if (!input.nonWitnessUtxo) {
          // Buffer.from ensures it won't be modified in place by reverse()
          const txid = Buffer.from(psbt.txInputs[index].hash)
            .reverse()
            .toString('hex');

          let transactionHex: string;
          // If missing transaction, return 404 status error
          try {
            transactionHex = await bitcoinApi.$getTransactionHex(txid);
            if (!transactionHex) {
              throw new Error('');
            }
          } catch (err) {
            throw new Error(`${notFoundError} #${index} @ ${txid}`);
          }

          psbt.updateInput(index, {
            nonWitnessUtxo: Buffer.from(transactionHex, 'hex'),
          });
          if (!isModified) {
            isModified = true;
          }
        }
      }
      if (isModified) {
        res.send(format === 'hex' ? psbt.toHex() : psbt.toBase64());
      } else {
        // Not modified
        // 422 Unprocessable Entity
        // https://developer.mozilla.org/en-US/docs/Web/HTTP/Status/422
        handleError(req, res, 422, `Psbt had no missing nonWitnessUtxos.`);
      }
    } catch (e: any) {
      if (e instanceof Error && new RegExp(notFoundError).test(e.message)) {
        handleError(req, res, 404, notFoundError);
      } else {
        handleError(req, res, 500, 'Failed to process PSBT');
      }
    }
  }

  private async getTransactionStatus(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 400, `Invalid transaction ID`);
      return;
    }
    try {
      res.json(await BitcoinRoutes.$liveOrProven(res,
        async () => (await transactionUtils.$getTransactionExtended(req.params.txId, true)).status,
        index => index.status(req.params.txId)));
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  private async getStrippedBlockTransactions(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 501, `Invalid block hash`);
      return;
    }
    try {
      const transactions = await blocks.$getStrippedBlockTransactions(req.params.hash);
      res.setHeader('Expires', new Date(Date.now() + 1000 * 3600 * 24 * 30).toUTCString());
      res.json(transactions);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get block summary');
    }
  }

  private async getStrippedBlockTransaction(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 501, `Invalid block hash`);
      return;
    }
    if (!TXID_REGEX.test(req.params.txid)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }
    try {
      const transaction = await blocks.$getSingleTxFromSummary(req.params.hash, req.params.txid);
      if (!transaction) {
        handleError(req, res, 404, `Transaction not found in summary`);
        return;
      }
      res.setHeader('Expires', new Date(Date.now() + 1000 * 3600 * 24 * 30).toUTCString());
      res.json(transaction);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get transaction from summary');
    }
  }

  private async getBlock(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 400, `Invalid block hash`);
      return;
    }
    try {
      const block = await blocks.$getBlock(req.params.hash);

      const blockAge = new Date().getTime() / 1000 - block.timestamp;
      const day = 24 * 3600;
      let cacheDuration;
      if (blockAge > 365 * day) {
        cacheDuration = 30 * day;
      } else if (blockAge > 30 * day) {
        cacheDuration = 10 * day;
      } else {
        cacheDuration = 600;
      }

      res.setHeader('Expires', new Date(Date.now() + 1000 * cacheDuration).toUTCString());
      res.json(block);
    } catch (e) {
      // Core answers an unknown hash with "Block not found" rather than an
      // HTTP status, so without this a hash that is simply not a block is
      // reported as a server fault. Consumers cannot tell that apart from an
      // outage: the explorer's own search called the whole chain unavailable
      // whenever it looked up a transaction id here, which is every search.
      BitcoinRoutes.sendLookupError(req, res, e, 'Block');
    }
  }

  private async getBlockHeader(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 400, `Invalid block hash`);
      return;
    }
    try {
      const blockHeader = await bitcoinApi.$getBlockHeader(req.params.hash);
      res.setHeader('content-type', 'text/plain');
      res.send(blockHeader);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Block');
    }
  }

  private async getBlockAuditSummary(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 400, `Invalid block hash`);
      return;
    }
    try {
      const auditSummary = await blocks.$getBlockAuditSummary(req.params.hash);
      if (auditSummary) {
        res.setHeader('Expires', new Date(Date.now() + 1000 * 3600 * 24 * 30).toUTCString());
        res.json(auditSummary);
      } else {
        handleError(req, res, 404, `Audit not available`);
        return;
      }
    } catch (e) {
      handleError(req, res, 500, 'Failed to get block audit summary');
    }
  }

  private async $getBlockTxAuditSummary(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 501, `Invalid block hash`);
      return;
    }
    if (!TXID_REGEX.test(req.params.txid)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }
    try {
      const auditSummary = await blocks.$getBlockTxAuditSummary(req.params.hash, req.params.txid);
      if (auditSummary) {
        res.setHeader('Expires', new Date(Date.now() + 1000 * 3600 * 24 * 30).toUTCString());
        res.json(auditSummary);
      } else {
        handleError(req, res, 404, `Transaction audit not available`);
        return;
      }
    } catch (e) {
      handleError(req, res, 500, 'Failed to get transaction audit summary');
    }
  }

  private async getBlocks(req: Request, res: Response) {
    try {
      if (['mainnet', 'testnet', 'signet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK)) { // Bitcoin
        const height = req.params.height === undefined ? undefined : readUnsignedInteger(req.params.height);
        if (height === null) { handleError(req, res, 400, 'Invalid block height'); return; }
        res.setHeader('Expires', new Date(Date.now() + 1000 * 60).toUTCString());
        res.json(await blocks.$getBlocks(height, 15));
      } else { // Liquid
        return await this.getLegacyBlocks(req, res);
      }
    } catch (e) {
      handleError(req, res, 500, 'Failed to get blocks');
    }
  }

  private async getBlocksByBulk(req: Request, res: Response) {
    try {
      if (['mainnet', 'testnet', 'signet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK) === false) { // Liquid - Not implemented
        handleError(req, res, 404, `This API is only available for Bitcoin networks`);
        return;
      }
      if (config.MEMPOOL.MAX_BLOCKS_BULK_QUERY <= 0) {
        handleError(req, res, 404, `This API is disabled. Set config.MEMPOOL.MAX_BLOCKS_BULK_QUERY to a positive number to enable it.`);
        return;
      }
      if (!Common.indexingEnabled()) {
        handleError(req, res, 404, `Indexing is required for this API`);
        return;
      }

      const from = readUnsignedInteger(req.params.from);
      if (from === null) {
        handleError(req, res, 400, `Parameter 'from' must be a block height (integer)`);
        return;
      }
      const to = req.params.to === undefined ? await bitcoinApi.$getBlockHeightTip() : readUnsignedInteger(req.params.to);
      if (to === null || !Number.isSafeInteger(to) || to < 0) {
        handleError(req, res, 400, `Parameter 'to' must be a block height (integer)`);
        return;
      }
      if (from > to) {
        handleError(req, res, 400, `Parameter 'to' must be a higher block height than 'from'`);
        return;
      }
      if ((to - from + 1) > config.MEMPOOL.MAX_BLOCKS_BULK_QUERY) {
        handleError(req, res, 400, `You can only query ${config.MEMPOOL.MAX_BLOCKS_BULK_QUERY} blocks at once.`);
        return;
      }

      res.setHeader('Expires', new Date(Date.now() + 1000 * 60).toUTCString());
      res.json(await blocks.$getBlocksBetweenHeight(from, to));

    } catch (e) {
      handleError(req, res, 500, 'Failed to get blocks');
    }
  }

  private async getChainTips(req: Request, res: Response) {
    try {
      if (['mainnet', 'testnet', 'signet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK)) { // Bitcoin
        res.setHeader('Expires', new Date(Date.now() + 1000 * 60).toUTCString());
        const tips = await chainTips.getChainTips();
        if (tips.length > 0) {
          res.json(tips);
        } else {
          handleError(req, res, 503, `Temporarily unavailable`);
          return;
        }
      } else { // Liquid
        handleError(req, res, 404, `This API is only available for Bitcoin networks`);
        return;
      }
    } catch (e) {
      handleError(req, res, 500, 'Failed to get chain tips');
    }
  }

  private async getStaleTips(req: Request, res: Response) {
    try {
      if (['mainnet', 'testnet', 'signet', 'testnet4', 'regtest'].includes(config.MEMPOOL.NETWORK)) { // Bitcoin
        res.setHeader('Expires', new Date(Date.now() + 1000 * 60).toUTCString());
        const tips = await chainTips.getStaleTips();
        if (tips.length > 0) {
          res.json(tips);
        } else {
          handleError(req, res, 503, `Temporarily unavailable`);
          return;
        }
      } else { // Liquid
        handleError(req, res, 404, `This API is only available for Bitcoin networks`);
        return;
      }
    } catch (e) {
      handleError(req, res, 500, 'Failed to get stale tips');
    }
  }

  private async getLegacyBlocks(req: Request, res: Response) {
    try {
      const returnBlocks: IEsploraApi.Block[] = [];
      const tip = blocks.getCurrentBlockHeight();
      const requested = req.params.height === undefined ? tip : readUnsignedInteger(req.params.height);
      if (requested === null) { handleError(req, res, 400, 'Invalid block height'); return; }
      const fromHeight = Math.min(requested, tip);

      // Check if block height exist in local cache to skip the hash lookup
      const blockByHeight = blocks.getBlocks().find((b) => b.height === fromHeight);
      let startFromHash: string | null = null;
      if (blockByHeight) {
        startFromHash = blockByHeight.id;
      } else {
        startFromHash = await bitcoinApi.$getBlockHash(fromHeight);
      }

      let nextHash = startFromHash;
      for (let i = 0; i < 15 && nextHash; i++) {
        const localBlock = blocks.getBlocks().find((b) => b.id === nextHash);
        if (localBlock) {
          returnBlocks.push(localBlock);
          nextHash = localBlock.previousblockhash;
        } else {
          const block = await bitcoinApi.$getBlock(nextHash);
          returnBlocks.push(block);
          nextHash = block.previousblockhash;
        }
      }

      res.setHeader('Expires', new Date(Date.now() + 1000 * 60).toUTCString());
      res.json(returnBlocks);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get blocks');
    }
  }

  private async getBlockTransactions(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 400, `Invalid block hash`);
      return;
    }
    const startingIndex = req.params.index === undefined ? 0 : readUnsignedInteger(req.params.index);
    if (startingIndex === null) { handleError(req, res, 400, 'Invalid transaction index'); return; }
    const { hash } = req.params;
    const request = addressRequestSignal(req, res);
    try {
      res.json(await readBlockPage<TransactionExtended>({
        whole: Common.isLiquid() ? undefined : async () => (await bitcoinCoreApi.$getBlockTransactionPage(hash, startingIndex, 10))
          .map(transaction => transactionUtils.extendTransaction(transaction)),
        txids: async () => {
          loadingIndicators.setProgress('blocktxs-' + hash, 0);
          return (await bitcoinApi.$getTxIdsForBlock(hash)).slice(startingIndex, startingIndex + 10);
        },
        transaction: async txid => {
          const transaction = await transactionUtils.$getTransactionExtended(txid, true, true);
          if (!transaction || transaction.txid !== txid) { throw new Error('Incomplete block transaction source'); }
          return transaction;
        },
        progress: (done, total) => loadingIndicators.setProgress('blocktxs-' + hash, done / total * 100),
      }, request.signal));
    } catch (e) {
      loadingIndicators.setProgress('blocktxs-' + req.params.hash, 100);
      handleError(req, res, sourceNotFound(e) ? 404 : 503, sourceNotFound(e) ? 'Block transaction not found' : 'Complete block transactions are unavailable');
    } finally {
      request.release();
    }
  }

  private async getBlockHeight(req: Request, res: Response) {
    const height = readUnsignedInteger(req.params.height);
    if (height === null) { handleError(req, res, 400, 'Invalid block height'); return; }
    try {
      const answer = await BitcoinRoutes.blockHashes.read(height, operatedIndexReaders()?.confirmed ?? null);
      if (answer.proven) { res.setHeader('X-Universe-Source', 'confirmed-index'); }
      res.send(answer.value);
    } catch (e) {
      const notFound = sourceNotFound(e);
      handleError(req, res, notFound ? 404 : 503, notFound ? 'Block not found at requested height' : 'Block at height is unavailable');
    }
  }

  private async getAddress(req: Request, res: Response) {
    if (config.MEMPOOL.BACKEND === 'none') {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }

    const request = addressRequestSignal(req, res);
    try {
      const addressData = await addressReadAdmission.run(() => bitcoinApi.$getAddress(req.params.address, request.signal));
      res.json(addressData);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    } finally {
      request.release();
    }
  }

  private getAddressChainTransactions(req: Request, res: Response): Promise<void> {
    return BitcoinRoutes.$sendAddressTransactionsPart(req, res, 'chain');
  }

  private getAddressMempoolTransactions(req: Request, res: Response): Promise<void> {
    return BitcoinRoutes.$sendAddressTransactionsPart(req, res, 'mempool');
  }

  /** @asyncSafe */
  private static async $sendAddressTransactionsPart(req: Request, res: Response, part: 'chain' | 'mempool'): Promise<void> {
    if (!bitcoinApi.$getAddressTransactionsPart) {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }
    const lastTxId = req.params.lastTxId ?? '';
    if (lastTxId && !TXID_REGEX.test(lastTxId)) {
      handleError(req, res, 400, 'Invalid transaction ID');
      return;
    }
    const request = addressRequestSignal(req, res);
    try {
      res.json(await addressReadAdmission.run(() => bitcoinApi.$getAddressTransactionsPart!(req.params.address, part, lastTxId.toLowerCase(), request.signal)));
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    } finally {
      request.release();
    }
  }

  private async getAddressTransactions(req: Request, res: Response): Promise<void> {
    if (config.MEMPOOL.BACKEND === 'none') {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }

    const request = addressRequestSignal(req, res);
    try {
      let lastTxId: string = '';
      if (req.query.after_txid && typeof req.query.after_txid === 'string') {
        lastTxId = req.query.after_txid;
      }
      const transactions = await addressReadAdmission.run(() => bitcoinApi.$getAddressTransactions(req.params.address, lastTxId, request.signal));
      res.json(transactions);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    } finally {
      request.release();
    }
  }

  private async getAddressUtxo(req: Request, res: Response): Promise<void> {
    if (config.MEMPOOL.BACKEND === 'none') {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }

    const request = addressRequestSignal(req, res);
    try {
      const addressData = await addressReadAdmission.run(() => bitcoinApi.$getAddressUtxos(req.params.address, request.signal));
      res.json(addressData);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    } finally {
      request.release();
    }
  }

  /** Labelled fallback only. The live routes never answer with it, because their readers take an answer as current. */
  private async getLastKnownAddress(req: Request, res: Response): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }
    const reader = operatedIndexReaders()?.lastKnown;
    if (!reader) {
      sendAddressError(req, res, 'address-backend-unavailable', 'No last known address source is configured.');
      return;
    }
    const request = addressRequestSignal(req, res);
    try {
      const cursor = typeof req.query.after_txid === 'string' ? req.query.after_txid : '';
      res.json(await addressReadAdmission.run<object>(() => req.path.endsWith('/txs')
        ? reader.history(req.params.address, cursor, request.signal)
        : reader.summary(req.params.address, request.signal)));
    } catch (e) {
      if ((e as { code?: string } | null)?.code === 'EADDRESSCURSOR') {
        handleError(req, res, 404, 'Transaction not found in this address history');
      } else {
        sendAddressError(req, res, classifyAddressError(e));
      }
    } finally {
      request.release();
    }
  }

  private async getAddressTransactionSummary(req: Request, res: Response): Promise<void> {
    if (config.MEMPOOL.BACKEND !== 'esplora') {
      sendAddressError(req, res, 'address-backend-unavailable', 'Address summaries need the Esplora index.');
      return;
    }
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }
    const afterTxid = req.params.afterTxid ?? req.query.after_txid;
    if (req.params.afterTxid && req.query.after_txid !== undefined && req.params.afterTxid !== req.query.after_txid) {
      sendAddressError(req, res, 'invalid-address', 'Summary cursors disagree.');
      return;
    }
    if (afterTxid !== undefined && (typeof afterTxid !== 'string' || !TXID_REGEX.test(afterTxid))) {
      sendAddressError(req, res, 'invalid-address', 'The summary cursor must be a transaction ID.');
      return;
    }

    try {
      const summary = await addressReadAdmission.run(() => bitcoinApi.$getAddressTransactionSummary(req.params.address, afterTxid as string | undefined));
      res.json(summary);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    }
  }

  private async getScriptHash(req: Request, res: Response) {
    if (config.MEMPOOL.BACKEND === 'none') {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!SCRIPT_HASH_REGEX.test(req.params.scripthash)) {
      sendAddressError(req, res, 'invalid-address', 'A script hash is 64 hexadecimal characters.');
      return;
    }

    try {
      // electrum expects scripthashes in little-endian
      const electrumScripthash = req.params.scripthash.match(/../g)?.reverse().join('') ?? '';
      const addressData = await addressReadAdmission.run(() => bitcoinApi.$getScriptHash(electrumScripthash));
      res.json(addressData);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    }
  }

  private async getScriptHashTransactions(req: Request, res: Response): Promise<void> {
    if (config.MEMPOOL.BACKEND === 'none') {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!SCRIPT_HASH_REGEX.test(req.params.scripthash)) {
      sendAddressError(req, res, 'invalid-address', 'A script hash is 64 hexadecimal characters.');
      return;
    }

    try {
      // electrum expects scripthashes in little-endian
      const electrumScripthash = req.params.scripthash.match(/../g)?.reverse().join('') ?? '';
      let lastTxId: string = '';
      if (req.query.after_txid && typeof req.query.after_txid === 'string') {
        lastTxId = req.query.after_txid;
      }
      const transactions = await addressReadAdmission.run(() => bitcoinApi.$getScriptHashTransactions(electrumScripthash, lastTxId));
      res.json(transactions);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    }
  }

  private async getScriptHashUtxo(req: Request, res: Response): Promise<void> {
    if (config.MEMPOOL.BACKEND === 'none') {
      sendAddressError(req, res, 'address-backend-unavailable');
      return;
    }
    if (!SCRIPT_HASH_REGEX.test(req.params.scripthash)) {
      sendAddressError(req, res, 'invalid-address', 'A script hash is 64 hexadecimal characters.');
      return;
    }

    const request = addressRequestSignal(req, res);
    try {
      // electrum expects scripthashes in little-endian
      const electrumScripthash = req.params.scripthash.match(/../g)?.reverse().join('') ?? '';
      const addressData = await addressReadAdmission.run(() => bitcoinApi.$getScriptHashUtxos(electrumScripthash, request.signal));
      res.json(addressData);
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    } finally {
      request.release();
    }
  }

  private async getScriptHashTransactionSummary(req: Request, res: Response): Promise<void> {
    if (config.MEMPOOL.BACKEND !== 'esplora') {
      handleError(req, res, 405, 'Scripthash summary lookups require mempool/electrs backend.');
      return;
    }
    const afterTxid = req.params.afterTxid ?? req.query.after_txid;
    if (req.params.afterTxid && req.query.after_txid !== undefined && req.params.afterTxid !== req.query.after_txid) {
      sendAddressError(req, res, 'invalid-address', 'Summary cursors disagree.');
      return;
    }
    if (!SCRIPT_HASH_REGEX.test(req.params.scripthash)
      || (afterTxid !== undefined && (typeof afterTxid !== 'string' || !TXID_REGEX.test(afterTxid)))) {
      sendAddressError(req, res, 'invalid-address', 'A script hash and summary cursor must be 64 hexadecimal characters.');
      return;
    }
    try {
      res.json(await bitcoinApi.$getScriptHashTransactionSummary(req.params.scripthash, afterTxid as string | undefined));
    } catch (e) {
      sendAddressError(req, res, classifyAddressError(e));
    }
  }

  private async getAddressPrefix(req: Request, res: Response) {
    try {
      const addressPrefix = await bitcoinApi.$getAddressPrefix(req.params.prefix);
      res.send(addressPrefix);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get address prefix');
    }
  }

  private async getRecentMempoolTransactions(req: Request, res: Response) {
    const latestTransactions = Object.entries(mempool.getMempool())
      .sort((a, b) => (b[1].firstSeen || 0) - (a[1].firstSeen || 0))
      .slice(0, 10).map((tx) => Common.stripTransaction(tx[1]));

    res.json(latestTransactions);
  }

  private async getMempool(req: Request, res: Response) {
    const info = mempool.getMempoolInfo();
    res.json({
      count: info.size,
      vsize: info.bytes,
      total_fee: Math.round(info.total_fee * 1e8),
      fee_histogram: mempoolFeeHistogram.get(mempool),
    });
  }

  private async getMempoolTxIds(req: Request, res: Response) {
    try {
      const rawMempool = await bitcoinApi.$getRawMempool();
      res.send(rawMempool);
    } catch (e) {
      handleError(req, res, 500, e instanceof Error ? e.message : e);
    }
  }

  private async getBlockDefinitionHashes(req: Request, res: Response): Promise<void> {
    try {
      const result = await blocks.$getBlockDefinitionHashes();
      if (!result) {
        handleError(req, res, 503, `Service Temporarily Unavailable`);
        return;
      }
      res.setHeader('content-type', 'application/json');
      res.send(result);
    } catch (e) {
      handleError(req, res, 500, e instanceof Error ? e.message : e);
    }
  }

  private async getCurrentBlockDefinitionHash(req: Request, res: Response): Promise<void> {
    try {
      const currentSha = await poolsUpdater.getShaFromDb();
      if (!currentSha) {
        handleError(req, res, 503, `Service Temporarily Unavailable`);
        return;
      }
      res.setHeader('content-type', 'text/plain');
      res.send(currentSha);
    } catch (e) {
      handleError(req, res, 500, e instanceof Error ? e.message : e);
    }
  }

  private async getBlocksByDefinitionHash(req: Request, res: Response): Promise<void> {
    try {
      if (typeof(req.params.definitionHash) !== 'string') {
        res.status(400).send('Parameter "hash" must be a valid string');
        return;
      }
      const blocksHash = await blocks.$getBlocksByDefinitionHash(req.params.definitionHash as string);
      if (!blocksHash) {
        handleError(req, res, 503, `Service Temporarily Unavailable`);
        return;
      }
      res.setHeader('content-type', 'application/json');
      res.send(blocksHash);
    } catch (e) {
      handleError(req, res, 500, e instanceof Error ? e.message : e);
    }
  }

  /**
   * Both legacy tip routes read the same completed block, the newest one in
   * the block cache. They used to come from two places: the height from the
   * cache, the hash straight from Core. While the cache trailed Core by
   * seventy blocks the pair named two different blocks, and a reader who
   * fetched the hash's block found a height the height route denied.
   * Core's own progress stays in /api/v1/backend-info under chainSync.
   */
  private getBlockTipHeight(req: Request, res: Response) {
    try {
      const checkpoint = indexedCheckpoint(blocks.getBlocks(), config.MEMPOOL.NETWORK);
      if (!checkpoint) {
        handleError(req, res, 503, `Service Temporarily Unavailable`);
        return;
      }
      res.setHeader('content-type', 'text/plain');
      res.send(checkpoint.heightAtomic);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get height at tip');
    }
  }

  private getBlockTipHash(req: Request, res: Response) {
    try {
      const checkpoint = indexedCheckpoint(blocks.getBlocks(), config.MEMPOOL.NETWORK);
      if (!checkpoint) {
        handleError(req, res, 503, `Service Temporarily Unavailable`);
        return;
      }
      res.setHeader('content-type', 'text/plain');
      res.send(checkpoint.blockHash);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get hash at tip');
    }
  }

  private async getRawBlock(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 501, `Invalid block hash`);
      return;
    }
    try {
      const result = await bitcoinApi.$getRawBlock(req.params.hash);
      res.setHeader('content-type', 'application/octet-stream');
      res.send(result);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Block');
    }
  }

  /** One transaction ID by its position in the block, as plain text. */
  private async getTxIdAtIndex(req: Request, res: Response): Promise<void> {
    const index = readUnsignedInteger(req.params.index);
    if (!BLOCK_HASH_REGEX.test(req.params.hash) || index === null) {
      handleError(req, res, 400, index === null ? 'Invalid transaction position' : 'Invalid block hash');
      return;
    }
    try {
      const txIds = await bitcoinApi.$getTxIdsForBlock(req.params.hash);
      if (index >= txIds.length) {
        handleError(req, res, 404, 'The block has no transaction at that position');
        return;
      }
      res.setHeader('content-type', 'text/plain');
      res.send(txIds[index]);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Block');
    }
  }

  /** Whether the node has the block on its best chain, and what follows it there. */
  private async getBlockStatus(req: Request, res: Response): Promise<void> {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 400, 'Invalid block hash');
      return;
    }
    try {
      const header = await bitcoinClient.getBlockHeader(req.params.hash, true);
      if (header?.hash !== req.params.hash.toLowerCase() || !Number.isSafeInteger(header.confirmations) || !Number.isSafeInteger(header.height)) {
        throw new Error('Incomplete block header source');
      }
      // Core reports -1 confirmations for a block that was reorganized away.
      const best = header.confirmations > 0;
      res.json({ in_best_chain: best, height: best ? header.height : null, next_best: best ? header.nextblockhash ?? null : null });
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Block');
    }
  }

  private async getTxIdsForBlock(req: Request, res: Response) {
    if (!BLOCK_HASH_REGEX.test(req.params.hash)) {
      handleError(req, res, 501, `Invalid block hash`);
      return;
    }
    try {
      const result = await bitcoinApi.$getTxIdsForBlock(req.params.hash);
      res.json(result);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Block');
    }
  }

  private async validateAddress(req: Request, res: Response) {
    if (!ADDRESS_REGEX.test(req.params.address)) {
      sendAddressError(req, res, 'invalid-address');
      return;
    }
    try {
      const result = await bitcoinClient.validateAddress(req.params.address);
      res.json(result);
    } catch (e) {
      handleError(req, res, 500, 'Failed to validate address');
    }
  }

  private async getRbfHistory(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }
    if (rbfRestoreState.unavailable) { res.status(503).json({ error: 'rbf_history_unavailable', ...rbfRestoreState.diagnostic() }); return; }
    try {
      const replacements = rbfCache.getRbfTree(req.params.txId) || null;
      const replaces = rbfCache.getReplaces(req.params.txId) || null;
      res.json({
        replacements,
        replaces
      });
    } catch (e) {
      handleError(req, res, 500, 'Failed to get rbf history');
    }
  }

  private async getRbfReplacements(req: Request, res: Response) {
    if (rbfRestoreState.unavailable) { res.status(503).json({ error: 'rbf_history_unavailable', ...rbfRestoreState.diagnostic() }); return; }
    try {
      const result = rbfCache.getRbfTrees(false);
      res.json(result);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get rbf trees');
    }
  }

  private async getFullRbfReplacements(req: Request, res: Response) {
    if (rbfRestoreState.unavailable) { res.status(503).json({ error: 'rbf_history_unavailable', ...rbfRestoreState.diagnostic() }); return; }
    try {
      const result = rbfCache.getRbfTrees(true);
      res.json(result);
    } catch (e) {
      handleError(req, res, 500, 'Failed to get full rbf replacements');
    }
  }

  private async getCachedTx(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }
    if (rbfRestoreState.unavailable) { res.status(503).json({ error: 'rbf_history_unavailable', ...rbfRestoreState.diagnostic() }); return; }
    const controller = new AbortController();
    const abort = (): void => { controller.abort(); };
    req.once('aborted', abort); res.once('close', abort);
    try {
      if (!rbfCache.hasBody(req.params.txId)) {
        res.status(204).send();
        return;
      }
      res.type('application/json');
      for await (const chunk of rbfCache.body(req.params.txId, controller.signal)) {
        if (controller.signal.aborted) { return; }
        if (!res.write(chunk)) {
          await new Promise<void>((resolve, reject) => {
            const cleanup = (): void => { res.off('drain', drained); res.off('close', closed); res.off('error', failed); };
            const drained = (): void => { cleanup(); resolve(); };
            const closed = (): void => { cleanup(); reject(new Error('RBF body response closed')); };
            const failed = (): void => { cleanup(); reject(new Error('RBF body response failed')); };
            res.once('drain', drained); res.once('close', closed); res.once('error', failed);
            if (res.destroyed || controller.signal.aborted) { closed(); }
          });
        }
      }
      if (!controller.signal.aborted) { res.end(); }
    } catch (e) {
      if (controller.signal.aborted) { return; }
      if (e instanceof RbfSnapshotError) { rbfRestoreState.fail(e.code); }
      if (res.headersSent) { res.destroy(); }
      else if (e instanceof Error && e.message === 'RBF body read admission busy') { res.status(503).json({ error: 'rbf_body_busy' }); }
      else if (rbfRestoreState.unavailable) { res.status(503).json({ error: 'rbf_history_unavailable', ...rbfRestoreState.diagnostic() }); }
      else { handleError(req, res, 500, 'Failed to get cached tx'); }
    } finally { req.off('aborted', abort); res.off('close', abort); }
  }

  private async getRawTransactionBytes(req: Request, res: Response): Promise<void> {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 400, `Invalid transaction ID`);
      return;
    }
    try {
      const hex = await BitcoinRoutes.$liveOrProven(res,
        async () => (await bitcoinApi.$getRawTransaction(req.params.txId, true)).hex,
        index => index.hex(req.params.txId));
      if (typeof hex !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(hex)) { throw new Error('Incomplete raw transaction source'); }
      res.setHeader('content-type', 'application/octet-stream');
      res.send(Buffer.from(hex, 'hex'));
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  /** One output of `outspends`. An output the transaction does not have is not found, never spent or unspent. */
  private async getTransactionOutspend(req: Request, res: Response): Promise<void> {
    const vout = /^(?:0|[1-9][0-9]*)$/.test(req.params.vout) ? readUnsignedInteger(req.params.vout, 0xffffffff) : null;
    if (!TXID_REGEX.test(req.params.txId) || vout === null) {
      handleError(req, res, 400, vout === null ? 'Invalid output index' : 'Invalid transaction ID');
      return;
    }
    try {
      const outspends = await bitcoinApi.$getOutspends(req.params.txId);
      if (vout >= outspends.length) {
        handleError(req, res, 404, 'The transaction has no output at that index');
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json(outspends[vout]);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  private async getTransactionOutspends(req: Request, res: Response) {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }
    try {
      const result = await bitcoinApi.$getOutspends(req.params.txId);
      res.json(result);
    } catch (e) {
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  private async getTransactionMerkleProof(req: Request, res: Response): Promise<void> {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 501, `Invalid transaction ID`);
      return;
    }
    try {
      const result = await bitcoinApi.$getTransactionMerkleProof(req.params.txId);
      res.json(result);
    } catch (e) {
      handleError(req, res, 500, e instanceof Error ? e.message : 'Failed to get transaction merkle proof');
    }
  }

  /** The proof as the node writes it, handed out only after it was checked against the node's own chain. */
  private async getTransactionMerkleBlockProof(req: Request, res: Response): Promise<void> {
    if (!TXID_REGEX.test(req.params.txId)) {
      handleError(req, res, 400, 'Invalid transaction ID');
      return;
    }
    const txid = req.params.txId.toLowerCase();
    try {
      const { status } = await transactionUtils.$getTransactionExtended(txid, true);
      if (!status?.confirmed || !status.block_hash) {
        handleError(req, res, 404, 'Transaction is not confirmed yet, so there is no proof');
        return;
      }
      const proof = await new SpvProofReader().generate({ txid, block_hash: status.block_hash });
      if (!('proof_hex' in proof) || proof.is_valid !== true) {
        handleError(req, res, 503, 'The proof could not be checked. Try again.');
        return;
      }
      res.setHeader('content-type', 'text/plain');
      res.send(proof.proof_hex);
    } catch (e) {
      if (e instanceof VerificationEvidenceError) {
        handleError(req, res, 503, 'The proof is not available right now. Try again.');
        return;
      }
      BitcoinRoutes.sendLookupError(req, res, e, 'Transaction');
    }
  }

  private getDifficultyChange(req: Request, res: Response) {
    try {
      const da = difficultyAdjustment.getDifficultyAdjustment();
      if (da) {
        res.json(da);
      } else {
        handleError(req, res, 503, `Service Temporarily Unavailable`);
      }
    } catch (e) {
      handleError(req, res, 500, 'Failed to get difficulty change');
    }
  }

  private async $postTransaction(req: Request, res: Response) {
    res.setHeader('content-type', 'text/plain');
    let rawTx: string | undefined;
    try {
      rawTx = Common.getTransactionFromRequest(req, false);
      const txIdResult = await bitcoinApi.$sendRawTransaction(rawTx);
      res.send(txIdResult);
    } catch (e: any) {
      this.sendFailed(req, res, e, 'sendrawtransaction', rawTx === undefined ? [] : [rawTx]);
    }
  }

  private async $postTransactionForm(req: Request, res: Response) {
    res.setHeader('content-type', 'text/plain');
    let rawTx: string | undefined;
    try {
      rawTx = Common.getTransactionFromRequest(req, true);
      const txIdResult = await bitcoinClient.sendRawTransaction(rawTx);
      res.send(txIdResult);
    } catch (e: any) {
      this.sendFailed(req, res, e, 'sendrawtransaction', rawTx === undefined ? [] : [rawTx]);
    }
  }

  private async $testTransactions(req: Request, res: Response) {
    let checked: string[] = [];
    try {
      const rawTxs = Common.getTransactionsFromRequest(req);
      const maxfeerate = optionalRpcAmount(req.query.maxfeerate, 1);
      checked = rawTxs;
      const result = await bitcoinApi.$testMempoolAccept(rawTxs, maxfeerate);
      res.send(result);
    } catch (e: any) {
      this.sendFailed(req, res, e, 'testmempoolaccept', checked);
    }
  }

  private async $submitPackage(req: Request, res: Response) {
    let checked: string[] = [];
    try {
      const rawTxs = Common.getTransactionsFromRequest(req);
      const maxfeerate = optionalRpcAmount(req.query.maxfeerate, 1);
      const maxburnamount = optionalRpcAmount(req.query.maxburnamount, 21000000);
      checked = rawTxs;
      const result = maxburnamount === undefined
        ? maxfeerate === undefined ? await bitcoinClient.submitPackage(rawTxs) : await bitcoinClient.submitPackage(rawTxs, maxfeerate)
        : await bitcoinClient.rpc.call('submitpackage', { package: rawTxs, ...(maxfeerate === undefined ? {} : { maxfeerate }), maxburnamount });
      res.send(result);
    } catch (e: any) {
      this.sendFailed(req, res, e, 'submitpackage', checked);
    }
  }

  /** `sent` holds the checked transactions once the node call has begun, and is empty before that. */
  private sendFailed(req: Request, res: Response, error: unknown, call: SendCall, sent: string[]): void {
    const failure = describeSendFailure(error, call, sent.length > 0);
    if (failure.outcome === 'refused') { handleError(req, res, failure.status, failure.error); return; }
    res.setHeader('Cache-Control', 'no-store');
    if (!req.accepts('json')) { res.status(failure.status).send(failure.error); return; }
    const txids = failure.outcome === 'unclear' ? sent.map(hex => bitcoinjs.Transaction.fromHex(hex).getId()) : undefined;
    res.status(failure.status).json({ error: failure.error, outcome: failure.outcome, txids });
  }

  private async $getPrevouts(req: Request, res: Response) {
    try {
      const outpoints = req.body;
      if (!Array.isArray(outpoints) || outpoints.some((item) => !item || typeof item.txid !== 'string' || !/^[a-fA-F0-9]{64}$/.test(item.txid) || !Number.isSafeInteger(item.vout) || item.vout < 0 || item.vout > 0xffffffff)) {
        handleError(req, res, 400, 'Invalid outpoints format');
        return;
      }

      if (outpoints.length > 100) {
        handleError(req, res, 400, 'Too many outpoints requested');
        return;
      }

      const result = Array(outpoints.length).fill(null);
      const memPool = mempool.getMempool();

      for (let i = 0; i < outpoints.length; i++) {
        const outpoint = outpoints[i];
        let prevout: IEsploraApi.Vout | null = null;
        let unconfirmed: boolean | null = null;

        const mempoolTx = memPool[outpoint.txid];
        if (mempoolTx) {
          if (outpoint.vout < mempoolTx.vout.length) {
            prevout = mempoolTx.vout[outpoint.vout];
            unconfirmed = true;
          }
        } else {
          try {
            const rawPrevout = await bitcoinClient.getTxOut(outpoint.txid, outpoint.vout, false);
            if (rawPrevout) {
              prevout = {
                value: Math.round(rawPrevout.value * 100000000),
                scriptpubkey: rawPrevout.scriptPubKey.hex,
                scriptpubkey_asm: rawPrevout.scriptPubKey.asm ? transactionUtils.convertScriptSigAsm(rawPrevout.scriptPubKey.hex) : '',
                scriptpubkey_type: transactionUtils.translateScriptPubKeyType(rawPrevout.scriptPubKey.type),
                scriptpubkey_address: rawPrevout.scriptPubKey && rawPrevout.scriptPubKey.address ? rawPrevout.scriptPubKey.address : '',
              };
              unconfirmed = false;
            }
          } catch (e) {
            handleError(req, res, 503, 'Prevout source is unavailable; no complete result was obtained');
            return;
          }
        }

        if (prevout) {
          result[i] = { prevout, unconfirmed };
        }
      }

      res.json(result);

    } catch (e) {
      handleError(req, res, 500, 'Failed to get prevouts');
    }
  }

  private getCpfpLocalTxs(req: Request, res: Response) {
    try {
      const transactions = req.body;

      if (!Array.isArray(transactions) || transactions.some(tx =>
        !tx || typeof tx !== 'object' ||
        !/^[a-fA-F0-9]{64}$/.test(tx.txid) ||
        typeof tx.weight !== 'number' ||
        typeof tx.sigops !== 'number' ||
        typeof tx.fee !== 'number' ||
        !Array.isArray(tx.vin) ||
        !Array.isArray(tx.vout)
      )) {
        handleError(req, res, 400, 'Invalid transactions format');
        return;
      }

      if (transactions.length > 1) {
        handleError(req, res, 400, 'More than one transaction is not supported yet');
        return;
      }

      const cpfpInfo = calculateMempoolTxCpfp(transactions[0], mempool.getMempool(), true);
      res.json([cpfpInfo]);

    } catch (e) {
      handleError(req, res, 500, 'Failed to calculate CPFP info');
    }
  }
}

export default new BitcoinRoutes();
