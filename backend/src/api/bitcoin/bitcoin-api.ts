import * as bitcoinjs from 'bitcoinjs-lib';
import { AbstractBitcoinApi, BatchedMempoolRead, HealthCheckHost } from './bitcoin-api-abstract-factory';
import { IBitcoinApi, SubmitPackageResult, TestMempoolAcceptResult } from './bitcoin-api.interface';
import { IEsploraApi } from './esplora-api.interface';
import blocks from '../blocks';
import mempool from '../mempool';
import { TransactionExtended } from '../../mempool.interfaces';
import transactionUtils from '../transaction-utils';
import { Common } from '../common';
import config from '../../config';
import logger from '../../logger';
import axios from 'axios';
import http from 'http';
import pLimit from '../../utils/p-limit';
import { PrevoutReads } from './prevout-reads';
import { rpcPoolLimits } from '../../rpc-api/pool-limits';
import { OutspendHttpGet, OutspendSource, SourceOutput } from './outspend-source';

/** The owned Esplora HTTP API, with the same timeout the Esplora client uses. */
function esploraOutspendHttp(): OutspendHttpGet | null {
  const socketPath = config.ESPLORA?.UNIX_SOCKET_PATH || undefined;
  const origin = socketPath ? 'http://api' : (config.ESPLORA?.REST_API_URL || '').replace(/\/$/, '');
  if (!origin) return null;
  const client = axios.create({
    timeout: config.ESPLORA.REQUEST_TIMEOUT || 10000,
    maxContentLength: 16 * 1024 * 1024,
    maxRedirects: 0,
    proxy: false,
    httpAgent: new http.Agent({ keepAlive: true, maxSockets: 4 }),
  });
  return (path: string) => client.get(origin + path, { socketPath, validateStatus: () => true });
}

/** Inputs with what they spend, where a list reads its transactions one by one. */
const LAZY_INPUTS = 13;

class BitcoinApi implements AbstractBitcoinApi {
  private readonly prevouts = new PrevoutReads<IEsploraApi.Vout>({
    whole: /** @asyncUnsafe */ async txid => {
      const transaction: IBitcoinApi.Transaction = await this.bitcoindClient.getRawTransaction(txid, 2);
      return transaction.vin.map(vin => ({ txid: vin.txid, vout: vin.vout, prevout: vin.prevout?.scriptPubKey ? this.convertVout(vin.prevout) : null }));
    },
    outputs: /** @asyncUnsafe */ async txid => mempool.getMempool()[txid]?.vout
      ?? ((await this.bitcoindClient.getRawTransaction(txid, true)) as IBitcoinApi.Transaction).vout.map(vout => this.convertVout(vout)),
  });
  // Fee entries that arrived in the same batch as the transaction being converted.
  private batchedMempoolEntries = new Map<string, IBitcoinApi.MempoolEntry>();
  protected bitcoindClient: any;
  private outspendSource: OutspendSource | null = null;
  private genesisBlockPromise: Promise<{ hash: string; time: number; tx: IBitcoinApi.Transaction } | null> | null = null;

  constructor(bitcoinClient: any) {
    this.bitcoindClient = bitcoinClient;
  }

  private spenderSource(): OutspendSource {
    if (!this.outspendSource) {
      this.outspendSource = new OutspendSource(
        (method, params) => this.bitcoindClient.rpc.call(method, params),
        esploraOutspendHttp(),
      );
    }
    return this.outspendSource;
  }

  /** Spenders from an owned source, or null to keep the spent-flag-only reading. @asyncUnsafe */
  private async $sourcedOutspends(txId: string): Promise<(IEsploraApi.Outspend | null)[] | null> {
    if (!this.spenderSource().available()) return null;
    let tx: IEsploraApi.Transaction;
    try {
      tx = await this.$getRawTransaction(txId, true, false);
    } catch {
      return null;
    }
    if (!Array.isArray(tx?.vout)) return null;
    const outputs: SourceOutput[] = tx.vout.map((out: any) => ({
      unspendable: out?.scriptPubKey?.type === 'nulldata',
    }));
    try {
      return await this.spenderSource().$outspends(txId, outputs);
    } catch {
      return null;
    }
  }

  static convertBlock(block: IBitcoinApi.Block): IEsploraApi.Block {
    return {
      id: block.hash,
      height: block.height,
      version: block.version,
      timestamp: block.time,
      bits: parseInt(block.bits, 16),
      nonce: block.nonce,
      difficulty: block.difficulty,
      merkle_root: block.merkleroot,
      tx_count: block.nTx,
      size: block.size,
      weight: block.weight,
      previousblockhash: block.previousblockhash,
      mediantime: block.mediantime,
      stale: block.confirmations === -1,
    };
  }


  $getRawTransaction(txId: string, skipConversion = false, addPrevout = false, lazyPrevouts = false): Promise<IEsploraApi.Transaction> {
    // If the transaction is in the mempool we already converted and fetched the fee. Only prevouts are missing
    const txInMempool = mempool.getMempool()[txId];
    if (txInMempool && addPrevout) {
      return this.$addPrevouts(txInMempool);
    }

    return this.bitcoindClient.getRawTransaction(txId, true)
      .then((transaction: IBitcoinApi.Transaction) => {
        if (skipConversion) {
          transaction.vout.forEach((vout) => {
            vout.value = Math.round(vout.value * 100000000);
          });
          return transaction;
        }
        return this.$convertTransaction(transaction, addPrevout, lazyPrevouts);
      })
      .catch(/** @asyncUnsafe */ async (e: Error) => {
        if (e?.message?.startsWith('The genesis block coinbase')) {
          return this.$returnCoinbaseTransaction(skipConversion);
        }
        if (!BitcoinApi.isTransactionLookupMiss(e)) throw e;
        const genesis = await this.$getGenesisBlockCoinbase();
        if (genesis && genesis.tx?.txid === txId) {
          return this.$returnCoinbaseTransaction(skipConversion, genesis);
        }
        throw e;
      });
  }

  async $getRawTransactions(txids: string[]): Promise<IEsploraApi.Transaction[]> {
    const txs: IEsploraApi.Transaction[] = [];
    for (const txid of txids) {
      try {
        const tx = await this.$getRawTransaction(txid, false, true);
        txs.push(tx);
      } catch (err) {
        // skip failures
      }
    }
    return txs;
  }

  $getMempoolTransactions(txids: string[]): Promise<IEsploraApi.Transaction[]> {
    throw new Error('Method getMempoolTransactions not supported by the Bitcoin RPC API.');
  }

  /**
   * Unconfirmed transactions with their fee, one request per 25 transactions
   * instead of two requests per transaction. A transaction that has just left
   * the mempool is reported as departed and costs its batch nothing. Whatever
   * is neither returned nor departed was not answered for.
   *
   * @asyncUnsafe
   */
  async $getMempoolTransactionsBatched(txids: string[]): Promise<BatchedMempoolRead> {
    const read: BatchedMempoolRead = { transactions: [], departed: [], failedBatches: 0, slowestMs: 0 };
    const batches: string[][] = [];
    for (let i = 0; i < txids.length; i += 25) {
      batches.push(txids.slice(i, i + 25));
    }
    /** @asyncUnsafe */
    const readBatch = async (batch: string[]): Promise<{ transactions: IEsploraApi.Transaction[]; departed: string[] }> => {
      const started = Date.now();
      let answers: { result?: any; code?: number }[];
      try {
        answers = await this.bitcoindClient.rpc.call(batch.flatMap(txid => [
          { method: 'getrawtransaction', params: [txid, true] },
          { method: 'getmempoolentry', params: [txid] },
        ]), [], { settled: true });
      } finally {
        read.slowestMs = Math.max(read.slowestMs, Date.now() - started);
      }
      const transactions: IEsploraApi.Transaction[] = [];
      const departed: string[] = [];
      for (const [index, txid] of batch.entries()) {
        const raw = answers[index * 2];
        const entry = answers[index * 2 + 1];
        if (entry.code === -5) {
          departed.push(txid);
          continue;
        }
        if (!raw.result || !entry.result) {
          continue;
        }
        this.batchedMempoolEntries.set(txid, entry.result);
        try {
          transactions.push(await this.$convertTransaction(raw.result, false));
        } catch (e) {
          logger.debug(`Mempool transaction ${txid} could not be converted: ` + (e instanceof Error ? e.message : e));
        } finally {
          this.batchedMempoolEntries.delete(txid);
        }
      }
      return { transactions, departed };
    };
    // Each batch starts as soon as a socket frees up, so a slow one holds back only itself.
    // More than the pool has would spend their deadline waiting for a socket.
    const limiter = pLimit(Math.min(12, rpcPoolLimits(config.CORE_RPC).bulk));
    /** @asyncUnsafe */
    const readAll = async (groups: string[][]): Promise<{ failed: string[][]; reason?: unknown }> => {
      const failed: string[][] = [];
      let reason: unknown;
      for (const [index, result] of (await Promise.allSettled(groups.map(group => limiter(() => readBatch(group))))).entries()) {
        if (result.status === 'fulfilled') {
          read.transactions.push(...result.value.transactions);
          read.departed.push(...result.value.departed);
        } else {
          failed.push(groups[index]);
          reason = result.reason;
        }
      }
      return { failed, reason };
    };
    const { failed, reason } = await readAll(batches);
    read.failedBatches = failed.length;
    // A node that answered none of them is overloaded or away. Asking again for each
    // transaction would only add to that, so the poll fails and starts over later.
    if (failed.length > 1 && failed.length === batches.length) {
      throw reason;
    }
    // One stalled batch used to cost up to fifty more requests, one or two per transaction.
    const smaller: string[][] = [];
    for (const batch of failed) {
      for (let i = 0; i < batch.length; i += 5) {
        smaller.push(batch.slice(i, i + 5));
      }
    }
    await readAll(smaller);
    return read;
  }

  $getAllMempoolTransactions(lastTxid?: string, max_txs?: number): Promise<IEsploraApi.Transaction[]> {
    throw new Error('Method getAllMempoolTransactions not supported by the Bitcoin RPC API.');

  }

  async $getTransactionHex(txId: string): Promise<string> {
    const txInMempool = mempool.getMempool()[txId];
    if (txInMempool && txInMempool.hex) {
      return txInMempool.hex;
    }

    return this.bitcoindClient.getRawTransaction(txId, true)
      .then((transaction: IBitcoinApi.Transaction) => {
        return transaction.hex;
      })
      .catch(/** @asyncUnsafe */ async (e: Error) => {
        if (!BitcoinApi.isTransactionLookupMiss(e)) throw e;
        const genesis = await this.$getGenesisBlockCoinbase();
        if (genesis && genesis.tx?.txid === txId && typeof genesis.tx.hex === 'string') {
          return genesis.tx.hex;
        }
        throw e;
      });
  }

  $getTransactionMerkleProof(txId: string): Promise<IEsploraApi.MerkleProof> {
    throw new Error('Method getTransactionMerkleProof not supported by the Bitcoin RPC API.');
  }

  $getBlockHeightTip(): Promise<number> {
    return this.bitcoindClient.getBlockCount();
  }

  $getBlockHashTip(): Promise<string> {
    return this.bitcoindClient.getBestBlockHash();
  }

  /**
   * Transaction IDs that came with a block read, for the caller that asks for them next.
   *
   * Reading a block's data and then its IDs is the same answer of the node twice, about
   * 300 kB each. The IDs under one hash never change. Each list is handed out once.
   */
  private blockTxIds = new Map<string, { at: number; txids: string[] }>();

  private keepBlockTxIds(hash: string, block: IBitcoinApi.Block): void {
    if (block?.hash !== hash || !Array.isArray(block.tx) || !block.tx.length || block.tx.length !== block.nTx) { return; }
    this.blockTxIds.delete(hash);
    this.blockTxIds.set(hash, { at: Date.now(), txids: block.tx as unknown as string[] });
    while (this.blockTxIds.size > 8) {
      this.blockTxIds.delete(this.blockTxIds.keys().next().value as string);
    }
  }

  $getTxIdsForBlock(hash: string, fallbackToCore = false): Promise<string[]> {
    const kept = this.blockTxIds.get(hash);
    this.blockTxIds.delete(hash);
    if (kept && Date.now() - kept.at < 30_000) { return Promise.resolve(kept.txids); }
    return this.bitcoindClient.getBlock(hash, 1)
      .then((rpcBlock: IBitcoinApi.Block) => rpcBlock.tx);
  }

  /** @asyncUnsafe */
  async $getTxsForBlock(hash: string, fallbackToCore = false): Promise<IEsploraApi.Transaction[]> {
    const verboseBlock: IBitcoinApi.VerboseBlock = await this.bitcoindClient.getBlock(hash, 2);
    const transactions: IEsploraApi.Transaction[] = [];
    for (const tx of verboseBlock.tx) {
      const converted = await this.$convertTransaction(tx, true, false, verboseBlock.confirmations === -1, {
        confirmed: true,
        block_height: verboseBlock.height,
        block_hash: hash,
        block_time: verboseBlock.time,
      });
      transactions.push(converted);
    }
    return transactions;
  }

  /**
   * Every transaction of a block from one verbose block read, without
   * prevouts: the same documents the per-transaction path builds with
   * addPrevout off, with the status taken from the block and the fee from
   * Core's own per-transaction field. The per-transaction path costs two RPC
   * round trips per transaction (the transaction and its block header); with
   * Core behind a 115 ms tunnel that was about thirty minutes for a block the
   * mempool no longer held, the whole of the main loop watchdog's budget.
   *
   * @asyncUnsafe
   */
  async $getTxsForBlockWithoutPrevouts(hash: string, received?: IBitcoinApi.VerboseBlock): Promise<IEsploraApi.Transaction[]> {
    const verboseBlock: IBitcoinApi.VerboseBlock = received ?? await this.bitcoindClient.getBlock(hash, 2);
    if (!verboseBlock || verboseBlock.hash !== hash || !Array.isArray(verboseBlock.tx) || verboseBlock.confirmations === -1) {
      throw new Error('Block ' + hash + ' is not an active-chain block with transactions');
    }
    const status = { confirmed: true, block_height: verboseBlock.height, block_hash: hash, block_time: verboseBlock.time };
    const transactions: IEsploraApi.Transaction[] = [];
    for (const tx of verboseBlock.tx) {
      const converted = await this.$convertTransaction(tx, false, false, false, status);
      const fee = (tx as { fee?: unknown }).fee;
      if (typeof fee === 'number' && Number.isFinite(fee)) {
        converted.fee = Math.round(fee * 100_000_000);
      }
      transactions.push(converted);
    }
    return transactions;
  }

  private verboseBlocks = new Map<string, { at: number; block: Promise<IBitcoinApi.VerboseBlock> }>();
  private verboseBlockReads?: ReturnType<typeof pLimit>;

  /**
   * One page of a block's transactions, with every spent output, from a single
   * read of the block. Core keeps the outputs a block spent beside the block,
   * so verbosity 3 costs one sequential read. The per-transaction path looks
   * up each input's transaction on its own, which on a busy disk took longer
   * than the gateway waits. The last few blocks stay in memory because the
   * reader who opens one page usually opens the next.
   *
   * @asyncUnsafe
   */
  async $getBlockTransactionPage(hash: string, start: number, count: number): Promise<IEsploraApi.Transaction[]> {
    const block = await this.$getVerboseBlock(hash);
    const status = { confirmed: true, block_height: block.height, block_hash: hash, block_time: block.time };
    const page: IEsploraApi.Transaction[] = [];
    for (const tx of block.tx.slice(start, start + count)) {
      const converted = await this.$convertTransaction(tx, false, false, false, status);
      converted.vin.forEach((vin, index) => {
        if (vin.is_coinbase) {
          return;
        }
        const spent = tx.vin[index].prevout;
        if (!spent?.scriptPubKey || typeof spent.value !== 'number') {
          throw new Error('Block ' + hash + ' is missing the outputs it spent');
        }
        vin.prevout = this.convertVout(spent);
        transactionUtils.addInnerScriptsToVin(vin);
      });
      if (!converted.vin[0].is_coinbase) {
        converted.fee = converted.vin.reduce((sum, vin) => sum + (vin.prevout?.value ?? 0), 0)
          - converted.vout.reduce((sum, vout) => sum + vout.value, 0);
      }
      page.push(converted);
    }
    return page;
  }

  private $getVerboseBlock(hash: string): Promise<IBitcoinApi.VerboseBlock> {
    const held = this.verboseBlocks.get(hash);
    if (held && Date.now() - held.at < 300_000) {
      return held.block;
    }
    this.verboseBlockReads ??= pLimit(2);
    const block = this.verboseBlockReads(() => this.bitcoindClient.getBlock(hash, 3)).then((read: IBitcoinApi.VerboseBlock) => {
      if (!read || read.hash !== hash || !Array.isArray(read.tx) || !(read.confirmations > 0)) {
        throw new Error('Block ' + hash + ' is not an active-chain block with transactions');
      }
      return read;
    });
    this.verboseBlocks.delete(hash);
    this.verboseBlocks.set(hash, { at: Date.now(), block });
    block.catch(() => {
      if (this.verboseBlocks.get(hash)?.block === block) {
        this.verboseBlocks.delete(hash);
      }
    });
    while (this.verboseBlocks.size > 3) {
      this.verboseBlocks.delete(this.verboseBlocks.keys().next().value as string);
    }
    return block;
  }

  private convertVout(vout: Pick<IBitcoinApi.Vout, 'value' | 'scriptPubKey'>): IEsploraApi.Vout {
    return {
      value: Math.round(vout.value * 100000000),
      scriptpubkey: vout.scriptPubKey.hex,
      scriptpubkey_address: vout.scriptPubKey.address || vout.scriptPubKey.addresses?.[0] || '',
      scriptpubkey_asm: vout.scriptPubKey.asm ? transactionUtils.convertScriptSigAsm(vout.scriptPubKey.hex) : '',
      scriptpubkey_type: this.translateScriptPubKeyType(vout.scriptPubKey.type),
    };
  }

  $getRawBlock(hash: string): Promise<Buffer> {
    return this.bitcoindClient.getBlock(hash, 0)
      .then((raw: string) => Buffer.from(raw, 'hex'));
  }

  $getBlockHash(height: number): Promise<string> {
    return this.bitcoindClient.getBlockHash(height);
  }

  $getBlockHeader(hash: string): Promise<string> {
    return this.bitcoindClient.getBlockHeader(hash, false);
  }

  async $getBlock(hash: string): Promise<IEsploraApi.Block> {
    const foundBlock = blocks.getBlocks().find((block) => block.id === hash);
    if (foundBlock) {
      return foundBlock;
    }

    return this.bitcoindClient.getBlock(hash)
      .then((block: IBitcoinApi.Block) => {
        const converted = BitcoinApi.convertBlock(block);
        this.keepBlockTxIds(hash, block);
        return converted;
      });
  }

  $getAddress(address: string): Promise<IEsploraApi.Address> {
    throw new Error('Method getAddress not supported by the Bitcoin RPC API.');
  }

  $getAddressTransactions(address: string, lastSeenTxId: string): Promise<IEsploraApi.Transaction[]> {
    throw new Error('Method getAddressTransactions not supported by the Bitcoin RPC API.');
  }

  $getAddressUtxos(address: string): Promise<IEsploraApi.UTXO[]> {
    throw new Error('Method getAddressUtxos not supported by the Bitcoin RPC API.');
  }

  $getScriptHash(scripthash: string): Promise<IEsploraApi.ScriptHash> {
    throw new Error('Method getScriptHash not supported by the Bitcoin RPC API.');
  }

  $getScriptHashTransactions(scripthash: string, lastSeenTxId: string): Promise<IEsploraApi.Transaction[]> {
    throw new Error('Method getScriptHashTransactions not supported by the Bitcoin RPC API.');
  }

  $getScriptHashUtxos(scripthash: string): Promise<IEsploraApi.UTXO[]> {
    throw new Error('Method getScriptHashUtxos not supported by the Bitcoin RPC API.');
  }

  $getRawMempool(): Promise<IEsploraApi.Transaction['txid'][]> {
    return this.bitcoindClient.getRawMemPool();
  }

  $getAddressPrefix(prefix: string): string[] {
    const found: { [address: string]: string } = {};
    const mp = mempool.getMempool();
    for (const tx in mp) {
      for (const vout of mp[tx].vout) {
        if (vout.scriptpubkey_address?.indexOf(prefix) === 0) {
          found[vout.scriptpubkey_address] = '';
          if (Object.keys(found).length >= 10) {
            return Object.keys(found);
          }
        }
      }
      for (const vin of mp[tx].vin) {
        if (vin.prevout?.scriptpubkey_address?.indexOf(prefix) === 0) {
          found[vin.prevout?.scriptpubkey_address] = '';
          if (Object.keys(found).length >= 10) {
            return Object.keys(found);
          }
        }
      }
    }
    return Object.keys(found);
  }

  $sendRawTransaction(rawTransaction: string): Promise<string> {
    return this.bitcoindClient.sendRawTransaction(rawTransaction);
  }

  async $testMempoolAccept(rawTransactions: string[], maxfeerate?: number): Promise<TestMempoolAcceptResult[]> {
    if (rawTransactions.length) {
      return maxfeerate === undefined ? this.bitcoindClient.testMempoolAccept(rawTransactions) : this.bitcoindClient.testMempoolAccept(rawTransactions, maxfeerate);
    } else {
      return [];
    }
  }

  $submitPackage(rawTransactions: string[], maxfeerate?: number, maxburnamount?: number): Promise<SubmitPackageResult> {
    return maxburnamount === undefined
      ? maxfeerate === undefined ? this.bitcoindClient.submitPackage(rawTransactions) : this.bitcoindClient.submitPackage(rawTransactions, maxfeerate)
      : this.bitcoindClient.rpc.call('submitpackage', { package: rawTransactions, ...(maxfeerate === undefined ? {} : { maxfeerate }), maxburnamount });
  }

  /** @asyncUnsafe */
  async $getOutspend(txId: string, vout: number): Promise<IEsploraApi.Outspend> {
    const txOut = await this.bitcoindClient.getTxOut(txId, vout, false);
    return {
      spent: txOut === null,
      status: {
        confirmed: true,
      }
    };
  }

  /** @asyncUnsafe */
  async $getOutspends(txId: string): Promise<IEsploraApi.Outspend[]> {
    const sourced = await this.$sourcedOutspends(txId);
    if (!sourced) return this.$getOutspendsFromUtxoSet(txId);
    const outSpends: IEsploraApi.Outspend[] = [];
    for (let i = 0; i < sourced.length; i++) {
      // Not stated by the source: the UTXO set decides, without a spender.
      outSpends.push(sourced[i] ?? { spent: (await this.bitcoindClient.getTxOut(txId, i)) === null });
    }
    return outSpends;
  }

  /** @asyncUnsafe */
  private async $getOutspendsFromUtxoSet(txId: string): Promise<IEsploraApi.Outspend[]> {
    const outSpends: IEsploraApi.Outspend[] = [];
    const tx = await this.$getRawTransaction(txId, true, false);
    for (let i = 0; i < tx.vout.length; i++) {
      if (tx.status && tx.status.block_height === 0) {
        outSpends.push({
          spent: false
        });
      } else {
        const txOut = await this.bitcoindClient.getTxOut(txId, i);
        outSpends.push({
          spent: txOut === null,
        });
      }
    }
    return outSpends;
  }

  /** @asyncUnsafe */
  async $getBatchedOutspends(txId: string[]): Promise<IEsploraApi.Outspend[][]> {
    const outspends: IEsploraApi.Outspend[][] = [];
    for (const tx of txId) {
      const outspend = await this.$getOutspends(tx);
      outspends.push(outspend);
    }
    return outspends;
  }

  async $getBatchedOutspendsInternal(txId: string[]): Promise<IEsploraApi.Outspend[][]> {
    return this.$getBatchedOutspends(txId);
  }

  /** @asyncUnsafe */
  async $getOutSpendsByOutpoint(outpoints: { txid: string, vout: number }[]): Promise<IEsploraApi.Outspend[]> {
    const outspends: IEsploraApi.Outspend[] = [];
    const sourced = new Map<string, (IEsploraApi.Outspend | null)[] | null>();
    for (const outpoint of outpoints) {
      if (!sourced.has(outpoint.txid)) sourced.set(outpoint.txid, await this.$sourcedOutspends(outpoint.txid));
      const stated = sourced.get(outpoint.txid)?.[outpoint.vout];
      outspends.push(stated ?? await this.$getOutspend(outpoint.txid, outpoint.vout));
    }
    return outspends;
  }

  /** @asyncUnsafe */
  async $getCoinbaseTx(blockhash: string): Promise<IEsploraApi.Transaction> {
    const txids = await this.$getTxIdsForBlock(blockhash);
    return this.$getRawTransaction(txids[0]);
  }

  async $getAddressTransactionSummary(address: string): Promise<IEsploraApi.AddressTxSummary[]> {
    throw new Error('Method getAddressTransactionSummary not supported by the Bitcoin RPC API.');
  }

  async $getScriptHashTransactionSummary(scriptHash: string): Promise<IEsploraApi.AddressTxSummary[]> {
    throw new Error('Method getScriptHashTransactionSummary not supported by the Bitcoin RPC API.');
  }

  $getEstimatedHashrate(blockHeight: number): Promise<number> {
    // 120 is the default block span in Core
    return this.bitcoindClient.getNetworkHashPs(120, blockHeight);
  }

  /** @asyncUnsafe */
  protected async $convertTransaction(transaction: IBitcoinApi.Transaction, addPrevout: boolean, lazyPrevouts = false, allowMissingPrevouts = false, blockStatus?: IEsploraApi.Status): Promise<IEsploraApi.Transaction> {
    let esploraTransaction: IEsploraApi.Transaction = {
      txid: transaction.txid,
      version: transaction.version,
      locktime: transaction.locktime,
      size: transaction.size,
      weight: transaction.weight,
      fee: 0,
      vin: [],
      vout: [],
      status: blockStatus ?? { confirmed: false },
    };

    esploraTransaction.vout = transaction.vout.map((vout) => this.convertVout(vout));

    esploraTransaction.vin = transaction.vin.map((vin) => {
      return {
        is_coinbase: !!vin.coinbase,
        prevout: null,
        scriptsig: vin.scriptSig && vin.scriptSig.hex || vin.coinbase || '',
        scriptsig_asm: vin.scriptSig ? transactionUtils.convertScriptSigAsm(vin.scriptSig.hex) : (vin.coinbase ? transactionUtils.convertScriptSigAsm(vin.coinbase) : ''),
        sequence: vin.sequence,
        txid: vin.txid || '',
        vout: vin.vout || 0,
        witness: vin.txinwitness || [],
        inner_redeemscript_asm: '',
        inner_witnessscript_asm: '',
      };
    });

    if (!blockStatus && transaction.confirmations > 0) {
      // Core confirmations advance with the node, while the explorer's local
      // index can lag. Only the transaction's block hash identifies its height.
      const block = await this.bitcoindClient.getBlockHeader(transaction.blockhash, true);
      if (!block || block.hash !== transaction.blockhash || !/^[0-9a-f]{64}$/i.test(block.hash)
        || !Number.isSafeInteger(block.height) || block.height < 0
        || !Number.isSafeInteger(block.time) || block.time < 0
        || !Number.isSafeInteger(block.confirmations)) {
        throw new Error('Invalid transaction block header');
      }
      // A reorg may occur between the transaction and header reads.
      if (block.confirmations > 0) {
        esploraTransaction.status = {
          confirmed: true,
          block_height: block.height,
          block_hash: block.hash,
          block_time: block.time,
        };
      }
    }

    if (addPrevout) {
      esploraTransaction = await this.$calculateFeeFromInputs(esploraTransaction, lazyPrevouts, {
        // Only for one transaction on its own: for every one of a block, this would read the block each time.
        confirmed: !blockStatus && !lazyPrevouts && !!transaction.confirmations && transaction.confirmations > 0,
        allowMissing: allowMissingPrevouts,
      });
    } else if (!transaction.confirmations && !esploraTransaction.status.confirmed) {
      esploraTransaction = await this.$appendMempoolFeeData(esploraTransaction);
    }

    return esploraTransaction;
  }

  private translateScriptPubKeyType(outputType: string): string {
    const map = {
      'pubkey': 'p2pk',
      'pubkeyhash': 'p2pkh',
      'scripthash': 'p2sh',
      'witness_v0_keyhash': 'v0_p2wpkh',
      'witness_v0_scripthash': 'v0_p2wsh',
      'witness_v1_taproot': 'v1_p2tr',
      'nonstandard': 'nonstandard',
      'multisig': 'multisig',
      'anchor': 'anchor',
      'nulldata': 'op_return'
    };

    if (map[outputType]) {
      return map[outputType];
    } else {
      return 'unknown';
    }
  }

  /** @asyncUnsafe */
  private async $appendMempoolFeeData(transaction: IEsploraApi.Transaction): Promise<IEsploraApi.Transaction> {
    if (transaction.fee) {
      return transaction;
    }
    const batchedEntry = this.batchedMempoolEntries.get(transaction.txid);
    if (batchedEntry) {
      transaction.fee = Math.round(batchedEntry.fees.base * 100000000);
      return transaction;
    }
    // One small read each. With details, the whole mempool is tens of megabytes for a node that is already busy.
    const mempoolEntry = await this.$getMempoolEntry(transaction.txid);
    transaction.fee = Math.round(mempoolEntry.fees.base * 100000000);
    return transaction;
  }

  /** @asyncUnsafe */
  protected async $addPrevouts(transaction: TransactionExtended): Promise<TransactionExtended> {
    const missing = transaction.vin.filter(vin => !vin.prevout);
    const outputs = missing.length ? await this.prevouts.read(transaction.txid, missing) : [];
    missing.forEach((vin, index) => {
      vin.prevout = outputs[index];
      transactionUtils.addInnerScriptsToVin(vin);
    });
    if (missing.length) {
      // re-calculate transaction flags now that we have full prevout data
      transaction.flags = undefined; // clear existing flags to force full classification
      transaction.flags = Common.getTransactionFlags(transaction, transaction.status?.block_height ?? blocks.getCurrentBlockHeight());
    }
    return transaction;
  }

  /** Only a node answer that the transaction is unknown may lead to the genesis coinbase; any other failure stays a failure. */
  private static isTransactionLookupMiss(e: unknown): boolean {
    const error = e as { code?: unknown; message?: unknown } | null;
    return error?.code === -5 || /no such mempool or blockchain transaction/i.test(typeof error?.message === 'string' ? error.message : '');
  }

  protected $getGenesisBlockCoinbase(): Promise<{ hash: string; time: number; tx: IBitcoinApi.Transaction } | null> {
    if (this.genesisBlockPromise) {
      return this.genesisBlockPromise;
    }
    const pending = this.bitcoindClient.getBlockHash(0)
      .then((hash: string) => this.bitcoindClient.getBlock(hash, 2).then((block: IBitcoinApi.VerboseBlock) => {
        const tx = Array.isArray(block?.tx) ? block.tx[0] : null;
        if (!tx || typeof tx.txid !== 'string') {
          return null;
        }
        return { hash, time: block.time, tx };
      }))
      .catch(() => {
        this.genesisBlockPromise = null;
        return null;
      });
    this.genesisBlockPromise = pending;
    return pending;
  }

  /** @asyncUnsafe */
  protected async $returnCoinbaseTransaction(
    skipConversion = false,
    preloaded?: { hash: string; time: number; tx: IBitcoinApi.Transaction } | null,
  ): Promise<IEsploraApi.Transaction> {
    const genesis = preloaded ?? await this.$getGenesisBlockCoinbase();
    if (!genesis) {
      throw new Error('Failed to load genesis block coinbase transaction');
    }
    if (skipConversion) {
      const cloned: IBitcoinApi.Transaction = {
        ...genesis.tx,
        vout: genesis.tx.vout.map((vout) => ({
          ...vout,
          value: Math.round(vout.value * 100000000),
        })),
      };
      return cloned as unknown as IEsploraApi.Transaction;
    }
    return this.$convertTransaction(genesis.tx, false, false, false, {
      confirmed: true,
      block_height: 0,
      block_hash: genesis.hash,
      block_time: genesis.time,
    });
  }

  private $getMempoolEntry(txid: string): Promise<IBitcoinApi.MempoolEntry> {
    return this.bitcoindClient.getMempoolEntry(txid);
  }


  /** @asyncUnsafe */
  private async $calculateFeeFromInputs(transaction: IEsploraApi.Transaction, lazyPrevouts: boolean, options: { confirmed: boolean; allowMissing: boolean }): Promise<IEsploraApi.Transaction> {
    if (transaction.vin[0].is_coinbase) {
      transaction.fee = 0;
      return transaction;
    }
    const shown = lazyPrevouts ? transaction.vin.slice(0, LAZY_INPUTS) : transaction.vin;
    const outputs = await this.prevouts.read(transaction.txid, shown, options);
    shown.forEach((vin, index) => {
      if (outputs[index]) {
        vin.prevout = outputs[index];
        transactionUtils.addInnerScriptsToVin(vin);
      }
    });
    transaction.vin.slice(shown.length).forEach(vin => { vin.lazy = true; });
    if (shown.length < transaction.vin.length) {
      transaction.fee = -1;
    } else if (outputs.every(output => output)) {
      const totalIn = outputs.reduce((sum, output) => sum + output!.value, 0);
      const totalOut = transaction.vout.reduce((sum, output) => sum + output.value, 0);
      transaction.fee = parseFloat((totalIn - totalOut).toFixed(8));
    }
    return transaction;
  }

  public startHealthChecks(): void {};

  public getHealthStatus() {
    return [];
  }
}

export default BitcoinApi;
