import config from '../../config';
import { createHash } from 'crypto';
import { AddressSourceCheckpoint, verifyAddressSource } from './address-source-checkpoint';
import { HistoryProbe } from './address-history-proof';
import { SharedAddressSource, ValidatedAddresses } from './shared-address-source';
import Client from '@mempool/electrum-client';
import { withElectrumDeadline } from './electrum-deadline';
import { ElectrumSilence } from './electrum-silence';
import { AbstractBitcoinApi } from './bitcoin-api-abstract-factory';
import { IEsploraApi } from './esplora-api.interface';
import { IElectrumApi } from './electrum-api.interface';
import BitcoinApi from './bitcoin-api';
import logger from '../../logger';
import crypto from 'crypto-js';
import loadingIndicators from '../loading-indicators';
import memoryCache from '../memory-cache';
import { readIndexedTip } from './electrum-indexed-tip';
import { fetchElectrumTransactionPage } from './electrum-transaction-page';
import { collectElectrumAddressStats } from './electrum-address-stats';
import { readElectrumUtxoMetadata } from './electrum-utxo-metadata';
import { addressBitcoinClient } from './bitcoin-client';
import { AddressHttpReader, verifyAddressHttpSource } from './address-http-reader';
import { addressReadAdmission } from './address-read-admission';
import { readCompleteHistory, readCompleteUnspent } from './electrum-hidden-limits';
import { SharedReads, SharedStep } from './shared-reads';

class BitcoindElectrsApi extends BitcoinApi implements AbstractBitcoinApi {
  private electrumClient: any;
  private readonly silence: ElectrumSilence;
  private readonly sharedSource = new SharedAddressSource();
  private readonly validatedAddresses = new ValidatedAddresses<{ isvalid?: boolean; scriptPubKey: string }>();
  private readonly sharedUtxos = new SharedReads<IEsploraApi.UTXO[]>();
  // A balance question cannot be withdrawn. Without this, each visitor who gives up and asks again adds one more to a slow server.
  private readonly sharedBalances = new SharedReads<IElectrumApi.ScriptHashBalance>();
  private readonly addressApi = new BitcoinApi(addressBitcoinClient);
  private readonly addressHttp = config.ELECTRUM.ADDRESS_HTTP_URL === undefined ? null : new AddressHttpReader(
    config.ELECTRUM.ADDRESS_HTTP_URL,
    (height, readHash, signal) => verifyAddressHttpSource(height, readHash, addressBitcoinClient, signal, config.ESPLORA.MAX_BEHIND_TIP ?? 2),
  );

  public closeTransport(): void { this.silence.stop(); this.electrumClient.close(); }

  constructor(bitcoinClient: any) {
    super(bitcoinClient);

    const electrumConfig = { client: 'mempool-v2', version: '1.4' };
    const electrumPersistencePolicy = { retryPeriod: 1000, maxRetry: Number.MAX_SAFE_INTEGER, callback: null };

    const electrumCallbacks = {
      onConnect: (client, versionInfo) => { logger.info(`Connected to Electrum Server at ${config.ELECTRUM.HOST}:${config.ELECTRUM.PORT} (${JSON.stringify(versionInfo)})`); },
      onClose: (client) => { logger.info(`Disconnected from Electrum Server at ${config.ELECTRUM.HOST}:${config.ELECTRUM.PORT}`); },
      onError: (err) => { logger.err(`Electrum error: ${JSON.stringify(err)}`); },
      onLog: (str) => { logger.debug(str); },
    };

    this.electrumClient = new Client(
      config.ELECTRUM.PORT,
      config.ELECTRUM.HOST,
      config.ELECTRUM.TLS_ENABLED ? 'tls' : 'tcp',
      null,
      electrumCallbacks
    );

    this.guardElectrumClientTransport(this.electrumClient);
    this.silence = new ElectrumSilence(this.electrumClient, message => logger.warn(message));

    this.electrumClient.initElectrum(electrumConfig, electrumPersistencePolicy)
      .then(() => { })
      .catch((err) => {
        logger.err(`Error connecting to Electrum Server at ${config.ELECTRUM.HOST}:${config.ELECTRUM.PORT}`);
      });
  }

  /**
   * The height this index has. Null when the server did not say.
   *
   * Electrum reports its tip through the header subscription, which answers
   * with the current header immediately on subscribe. Nothing else in this
   * class needed it, so nothing asked, and the capability report had to call
   * the whole feature degraded for want of one number.
   *
   * @asyncSafe
   */
  /** @asyncUnsafe */
  async $getIndexBlockHash(height: number): Promise<string> {
    const header = await withElectrumDeadline(addressReadAdmission.track(() => this.electrumClient.request('blockchain.block.header', [height])), 'blockchain.block.header');
    if (typeof header !== 'string' || !/^[0-9a-f]{160}$/i.test(header)) throw new Error('Invalid indexed block header');
    return createHash('sha256').update(createHash('sha256').update(Buffer.from(header, 'hex')).digest()).digest().reverse().toString('hex');
  }

  /**
   * Whether the index lists a confirmed transaction under one of its addresses.
   * Balances and outputs always come from the Electrum connection, history from
   * the HTTP one when it is set, so both have to agree. @asyncUnsafe
   */
  async $hasIndexedHistory(probe: HistoryProbe, signal: AbortSignal): Promise<boolean> {
    if (this.addressHttp && !await this.addressHttp.hasConfirmed(probe, signal)) { return false; }
    // Not the shared history cache: an answer from before the write proves nothing.
    const rows = await withElectrumDeadline(addressReadAdmission.track<IElectrumApi.ScriptHashHistory[]>(
      () => this.electrumClient.request('blockchain.scripthash.get_history', [this.encodeScriptHash(probe.scriptPubKey)])), 'blockchain.scripthash.get_history');
    if (!Array.isArray(rows)) { throw new Error('Invalid indexed address history'); }
    return rows.some(row => row?.tx_hash === probe.txid && row.height === probe.height);
  }

  async $getIndexedTip(): Promise<number | null> {
    return readIndexedTip((method, params) =>
      withElectrumDeadline(addressReadAdmission.track(() => this.electrumClient.request(method, params)), method),
    );
  }

  /** @asyncUnsafe */
  async $getAddress(address: string, signal?: AbortSignal): Promise<IEsploraApi.Address> {
    return addressReadAdmission.inheritOrRun(() => this.$getOwnedAddress(address, signal));
  }

  /** @asyncUnsafe */
  private async $getOwnedAddress(address: string, signal?: AbortSignal): Promise<IEsploraApi.Address> {
    if (this.addressHttp) {
      let selected: string;
      return this.addressHttp.summary(address, /** @asyncUnsafe */ async active => {
        if (active.aborted) throw new Error('Address HTTP timeout or cancellation');
        this.silence.assertAnswering();
        return this.sharedBalances.read(selected, step => step.ask(() => withElectrumDeadline(addressReadAdmission.track<IElectrumApi.ScriptHashBalance>(() => this.electrumClient.request('blockchain.scripthash.get_balance', [selected])), 'blockchain.scripthash.get_balance', 15000)), active);
      }, signal, /** @asyncUnsafe */ async active => {
        const info = await addressBitcoinClient.rpc.call('validateaddress', [address], { signal: active });
        if (!info?.isvalid || typeof info.scriptPubKey !== 'string' || !/^(?:[0-9a-f]{2})+$/.test(info.scriptPubKey)) throw new Error('Invalid Bitcoin address');
        selected = this.encodeScriptHash(info.scriptPubKey);
      });
    }
    let scripthash = '';
    const stats = await this.$getExactScriptStatistics(/** @asyncUnsafe */ async signal => {
      const info = await addressBitcoinClient.rpc.call('validateaddress', [address], { signal });
      if (!info?.isvalid || typeof info.scriptPubKey !== 'string' || !/^(?:[0-9a-f]{2})+$/.test(info.scriptPubKey)) throw new Error('Invalid Bitcoin address');
      scripthash = this.encodeScriptHash(info.scriptPubKey); return scripthash;
    }, () => scripthash, signal);
    return { address, ...stats, electrum: true };
  }

  /** Only the operated index keeps the two apart; the Electrum protocol has no pages. @asyncUnsafe */
  async $getAddressTransactionsPart(address: string, part: 'chain' | 'mempool', lastSeenTxId: string, signal?: AbortSignal): Promise<IEsploraApi.Transaction[]> {
    if (!this.addressHttp) { throw new Error('No address index for this call'); }
    return this.addressHttp.history(address, lastSeenTxId, signal, active => this.$requireAddress(address, active), part);
  }

  /** @asyncUnsafe */
  private async $requireAddress(address: string, active: AbortSignal): Promise<void> {
    if (active.aborted) { throw new Error('Address HTTP timeout or cancellation'); }
    const info = await addressBitcoinClient.rpc.call('validateaddress', [address], { signal: active });
    if (!info?.isvalid) { throw new Error('Invalid Bitcoin address'); }
  }

  /** @asyncUnsafe */
  async $getAddressTransactions(address: string, lastSeenTxId: string, signal?: AbortSignal): Promise<IEsploraApi.Transaction[]> {
    if (this.addressHttp) return this.addressHttp.history(address, lastSeenTxId, signal, active => this.$requireAddress(address, active));
    await this.$verifySource(await this.$getIndexedTip());
    const addressInfo = await this.$validateAddress(address);
    if (!addressInfo || !addressInfo.isvalid) {
      throw new Error('Invalid Bitcoin address');
    }

    try {
      loadingIndicators.setProgress('address-' + address, 0);

      const history = await this.$getScriptHashHistory(addressInfo.scriptPubKey);
      history.sort((a, b) => (b.height || 9999999) - (a.height || 9999999));

      let startingIndex = 0;
      if (lastSeenTxId) {
        const pos = history.findIndex((historicalTx) => historicalTx.tx_hash === lastSeenTxId);
        if (pos >= 0) {
          startingIndex = pos + 1;
        }
      }
      const endIndex = Math.min(startingIndex + 10, history.length);
      return fetchElectrumTransactionPage(
        history,
        startingIndex,
        endIndex,
        (txid) => this.addressApi.$getRawTransaction(txid, false, true),
        (progress) => loadingIndicators.setProgress('address-' + address, progress),
      );
    } catch (e: any) {
      loadingIndicators.setProgress('address-' + address, 100);
      throw e instanceof Error ? e : new Error(typeof e === 'string' ? e : e && e.message || e);
    }
  }

  /** @asyncUnsafe */
  async $getScriptHash(scripthash: string): Promise<IEsploraApi.ScriptHash> {
    const stats = await this.$getExactScriptStatistics(scripthash, () => scripthash);
    return { scripthash, ...stats, electrum: true };
  }

  /** @asyncUnsafe */
  private $getExactScriptStatistics(selected: string | ((signal: AbortSignal) => Promise<string>), hash: () => string, caller?: AbortSignal) {
    const active = (signal: AbortSignal): void => { if (signal.aborted) throw new Error('Address statistics timeout'); };
    const request = <T = unknown>(method: string, params: unknown[], signal: AbortSignal): Promise<T> => {
      active(signal); this.silence.assertAnswering(); return withElectrumDeadline(addressReadAdmission.track<T>(() => this.electrumClient.request(method, params)), method, 15000);
    };
    const core = (method: string, params: unknown[], signal: AbortSignal) => { active(signal); return addressBitcoinClient.rpc.call(method, params, { signal }); };
    return collectElectrumAddressStats(selected, {
      history: signal => readCompleteHistory(() => request('blockchain.scripthash.get_history', [hash()], signal), () => request('blockchain.scripthash.get_first_use', [hash()], signal)),
      balance: signal => request<IElectrumApi.ScriptHashBalance>('blockchain.scripthash.get_balance', [hash()], signal),
      core,
      checkpoint: /** @asyncUnsafe */ async signal => {
        const height = await readIndexedTip((method, params) => request(method, params, signal)); active(signal);
        return verifyAddressSource(height, /** @asyncUnsafe */ async value => {
          const header = await request('blockchain.block.header', [value], signal); active(signal);
          if (typeof header !== 'string' || !/^[0-9a-f]{160}$/i.test(header)) throw new Error('Invalid indexed block header');
          return createHash('sha256').update(createHash('sha256').update(Buffer.from(header, 'hex')).digest()).digest().reverse().toString('hex');
        }, { rpc: { call: (method: string, params: unknown[]) => core(method, params, signal) } }, 15000, signal);
      },
    }, caller);
  }

  /** @asyncUnsafe */
  async $getAddressUtxos(address: string, signal?: AbortSignal): Promise<IEsploraApi.UTXO[]> {
    // Script UTXO acquisition verifies the source before and after the read.
    // A preliminary third checkpoint adds latency without covering new data.
    const addressInfo = await this.$validateAddress(address);
    if (!addressInfo || !addressInfo.isvalid) {
      throw new Error('Invalid Bitcoin address');
    }
    const scripthash = this.encodeScriptHash(addressInfo.scriptPubKey);
    return this.$getScriptHashUtxos(scripthash, signal);
  }

  /** @asyncUnsafe */
  async $getScriptHashTransactions(scripthash: string, lastSeenTxId?: string): Promise<IEsploraApi.Transaction[]> {
    await this.$verifySource(await this.$getIndexedTip());
    try {
      loadingIndicators.setProgress('address-' + scripthash, 0);

      let history = memoryCache.get<IElectrumApi.ScriptHashHistory[]>('Scripthash_getHistory', scripthash);
      if (!history) {
        history = await this.$readHistory(scripthash);
        memoryCache.set('Scripthash_getHistory', scripthash, history, 2);
      }
      if (!history) {
        throw new Error('failed to get scripthash history');
      }
      history.sort((a, b) => (b.height || 9999999) - (a.height || 9999999));

      let startingIndex = 0;
      if (lastSeenTxId) {
        const pos = history.findIndex((historicalTx) => historicalTx.tx_hash === lastSeenTxId);
        if (pos >= 0) {
          startingIndex = pos + 1;
        }
      }
      const endIndex = Math.min(startingIndex + 10, history.length);
      return fetchElectrumTransactionPage(
        history,
        startingIndex,
        endIndex,
        (txid) => this.addressApi.$getRawTransaction(txid, false, true),
        (progress) => loadingIndicators.setProgress('address-' + scripthash, progress),
      );
    } catch (e: any) {
      loadingIndicators.setProgress('address-' + scripthash, 100);
      throw e instanceof Error ? e : new Error(typeof e === 'string' ? e : e && e.message || e);
    }
  }

  /** Readers of the same script share one read; see SharedReads. @asyncUnsafe */
  async $getScriptHashUtxos(scripthash: string, signal?: AbortSignal): Promise<IEsploraApi.UTXO[]> {
    return this.sharedUtxos.read(scripthash, step => this.$readScriptHashUtxos(scripthash, step), signal);
  }

  /** @asyncUnsafe */
  private async $readScriptHashUtxos(scripthash: string, step: SharedStep): Promise<IEsploraApi.UTXO[]> {
    this.silence.assertAnswering();
    const tip = await this.$getIndexedTip();
    step.active();
    const checkpoint = await this.$verifySource(tip);
    const utxos = await readCompleteUnspent(() => step.ask(() => this.$getScriptHashUnspent(scripthash)), () => {
      step.active();
      return withElectrumDeadline(addressReadAdmission.track<IElectrumApi.ScriptHashBalance>(() => this.electrumClient.request('blockchain.scripthash.get_balance', [scripthash])), 'blockchain.scripthash.get_balance', 15000);
    });
    step.active();
    if (utxos.some(row => row.height > checkpoint.blockHeight)) throw new Error('UTXO block exceeds the verified address checkpoint');
    const result = await readElectrumUtxoMetadata(utxos, (method, params, signal) => addressBitcoinClient.rpc.call(method, params, { signal }), undefined, step.signal);
    step.active();
    const after = await this.$verifySource(checkpoint.blockHeight, Date.now());
    if (after.blockHash !== checkpoint.blockHash || after.genesisHash !== checkpoint.genesisHash || after.network !== checkpoint.network) throw new Error('Address source changed during UTXO acquisition');
    return result;
  }

  /** Concurrent address reads share one owned-node verification; see SharedAddressSource. */
  private $verifySource(indexedTip: number | null, notBefore?: number): Promise<AddressSourceCheckpoint> {
    return this.sharedSource.verify(indexedTip, tip => verifyAddressSource(tip, height => this.$getIndexBlockHash(height)), notBefore);
  }

  private $validateAddress(address: string): Promise<{ isvalid?: boolean; scriptPubKey: string }> {
    return this.validatedAddresses.read(address, value => addressBitcoinClient.validateAddress(value));
  }

  private $getScriptHashUnspent(scriptHash: string): Promise<IElectrumApi.ScriptHashUtxos[]> {
    return withElectrumDeadline(addressReadAdmission.track(() => this.electrumClient.blockchainScripthash_listunspent(scriptHash)), 'blockchain.scripthash.listunspent');
  }

  /** @asyncUnsafe */
  async $getTransactionMerkleProof(txId: string): Promise<IEsploraApi.MerkleProof> {
    const tx = await this.addressApi.$getRawTransaction(txId);
    return withElectrumDeadline(addressReadAdmission.track(() => this.electrumClient.blockchainTransaction_getMerkle(txId, tx.status.block_height)), 'blockchain.transaction.get_merkle');
  }

  private $getScriptHashBalance(scriptHash: string): Promise<IElectrumApi.ScriptHashBalance> {
    return withElectrumDeadline<IElectrumApi.ScriptHashBalance>(addressReadAdmission.track(() => this.electrumClient.blockchainScripthash_getBalance(this.encodeScriptHash(scriptHash))), 'blockchain.scripthash.get_balance').then(balance => {
      if (!Number.isSafeInteger(balance.confirmed) || !Number.isSafeInteger(balance.unconfirmed)) throw new Error('Electrum returned an inexact balance');
      return balance;
    });
  }

  private $getScriptHashHistory(scriptHash: string): Promise<IElectrumApi.ScriptHashHistory[]> {
    const fromCache = memoryCache.get<IElectrumApi.ScriptHashHistory[]>('Scripthash_getHistory', scriptHash);
    if (fromCache) {
      return Promise.resolve(fromCache);
    }
    return this.$readHistory(this.encodeScriptHash(scriptHash))
      .then((history) => {
        memoryCache.set('Scripthash_getHistory', scriptHash, history, 2);
        return history;
      });
  }

  private $readHistory(scripthash: string): Promise<IElectrumApi.ScriptHashHistory[]> {
    return readCompleteHistory(
      () => withElectrumDeadline(addressReadAdmission.track<IElectrumApi.ScriptHashHistory[]>(() => this.electrumClient.blockchainScripthash_getHistory(scripthash)), 'blockchain.scripthash.get_history'),
      () => withElectrumDeadline(addressReadAdmission.track(() => this.electrumClient.request('blockchain.scripthash.get_first_use', [scripthash])), 'blockchain.scripthash.get_first_use', 15000),
    );
  }

  private encodeScriptHash(scriptPubKey: string): string {
    const addrScripthash = crypto.enc.Hex.stringify(crypto.SHA256(crypto.enc.Hex.parse(scriptPubKey)));
    return addrScripthash!.match(/.{2}/g)!.reverse().join('');
  }

  /**
   * Prevents malformed, oversized, or late Electrum frames from throwing
   * uncaught exceptions out of the TCP socket handler and crashing the backend.
   */
  private guardElectrumClientTransport(client: any): void {
    const MAX_FRAME_BYTES = 16 * 1024 * 1024;
    const resetParser = (reason: string): void => {
      logger.warn(`Electrum transport frame guard triggered (${reason}); resetting connection`);
      if (client.mp && typeof client.mp.buffer === 'string') {
        client.mp.buffer = '';
      }
      try {
        if (typeof client.onClose === 'function') {
          client.onClose(new Error(reason));
        }
        if (client.conn && typeof client.conn.destroy === 'function') {
          client.conn.destroy();
        }
      } catch {
        // Ignore teardown errors; persistence policy reconnects cleanly.
      }
    };

    if (typeof client?.onMessage === 'function') {
      const originalOnMessage = client.onMessage.bind(client);
      client.onMessage = (body: string, n: number): void => {
        if (typeof body === 'string' && Buffer.byteLength(body, 'utf8') > MAX_FRAME_BYTES) {
          resetParser('frame-exceeds-16MiB');
          return;
        }
        try {
          originalOnMessage(body, n);
        } catch (err: any) {
          const message = err instanceof Error ? err.message : String(err);
          if (message.includes('Error getting callback while handling response')) {
            logger.debug('Ignoring late Electrum response for timed-out request');
            return;
          }
          resetParser(`malformed-json: ${message.slice(0, 160)}`);
        }
      };
    }

    if (typeof client?.onRecv === 'function') {
      const originalOnRecv = client.onRecv.bind(client);
      client.onRecv = (chunk: Buffer | string): void => {
        const buffered = typeof client.mp?.buffer === 'string' ? client.mp.buffer.length : 0;
        const incoming = typeof chunk === 'string' ? chunk.length : Buffer.isBuffer(chunk) ? chunk.length : 0;
        if (buffered + incoming > MAX_FRAME_BYTES) {
          resetParser('buffer-exceeds-16MiB');
          return;
        }
        try {
          originalOnRecv(chunk);
        } catch (err: any) {
          const message = err instanceof Error ? err.message : String(err);
          resetParser(`recv-parse-error: ${message.slice(0, 160)}`);
        }
      };
    }
  }

}

export default BitcoindElectrsApi;
