import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable, catchError, filter, from, map, of, shareReplay, switchMap, take, tap, throwError } from 'rxjs';
import { Transaction, Address, Outspend, Recent, Asset, ScriptHash, AddressTxSummary, Utxo } from '@interfaces/electrs.interface';
import { StateService } from '@app/services/state.service';
import { BlockExtended } from '@interfaces/node-api.interface';
import { calcScriptHash$ } from '@app/bitcoin.utils';
import { RequestCache } from '@app/services/request-cache';

@Injectable({
  providedIn: 'root'
})
export class ElectrsApiService {
  private apiBaseUrl: string; // base URL is protocol, hostname, and port
  private apiBasePath: string; // network path is /testnet, etc. or '' for mainnet

  // One shared cache. The three services carried identical copies of this,
  // and identical copies of its two faults: a key with no network in it, and
  // an errored entry that suppressed the retry it was asked for.
  private requestCache = new RequestCache();

  constructor(
    private httpClient: HttpClient,
    private stateService: StateService,
  ) {
    this.apiBaseUrl = ''; // use relative URL by default
    if (!stateService.isBrowser) { // except when inside AU SSR process
      this.apiBaseUrl = this.stateService.env.NGINX_PROTOCOL + '://' + this.stateService.env.NGINX_HOSTNAME + ':' + this.stateService.env.NGINX_PORT;
    }
    this.apiBasePath = ''; // assume mainnet by default
    this.stateService.networkChanged$.subscribe((network) => {
      this.apiBasePath = network && network !== this.stateService.env.ROOT_NETWORK ? '/' + network : '';
    });
  }

  cachedRequest<T, F extends (...args: any[]) => Observable<T>>(
    apiFunction: F,
    expireAfter: number, // in ms
    ...params: Parameters<F>
  ): Observable<T> {
    // Captured now, not read back in the response handler. The base path
    // changes the moment the reader switches network, and a response labelled
    // with whatever it had become would be labelled with the wrong network.
    const namespace = this.apiBaseUrl + this.apiBasePath;
    return this.requestCache.request<T>(
      namespace,
      apiFunction as never,
      expireAfter,
      params,
      () => apiFunction.bind(this)(...params),
    );
  }

  getBlockTipHash$(): Observable<string> {
    return this.httpClient.get(this.apiBaseUrl + this.apiBasePath + '/api/blocks/tip/hash', { responseType: 'text' });
  }

  getBlock$(hash: string): Observable<BlockExtended> {
    return this.httpClient.get<BlockExtended>(this.apiBaseUrl + this.apiBasePath + '/api/block/' + hash);
  }

  listBlocks$(height?: number): Observable<BlockExtended[]> {
    return this.httpClient.get<BlockExtended[]>(this.apiBaseUrl + this.apiBasePath + '/api/blocks/' + (height ?? ''));
  }

  getTransaction$(txId: string): Observable<Transaction> {
    return this.httpClient.get<Transaction>(this.apiBaseUrl + this.apiBasePath + '/api/tx/' + txId);
  }

  getTransactionHex$(txId: string): Observable<string> {
    return this.httpClient.get(this.apiBaseUrl + this.apiBasePath + '/api/tx/' + txId + '/hex', { responseType: 'text' });
  }

  getRecentTransaction$(): Observable<Recent[]> {
    return this.httpClient.get<Recent[]>(this.apiBaseUrl + this.apiBasePath + '/api/mempool/recent');
  }

  private validateOutspendEntry(entry: unknown): Outspend {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof (entry as Outspend).spent !== 'boolean') {
      throw new Error('Malformed outspend response');
    }
    return entry as Outspend;
  }

  getOutspend$(hash: string, vout: number): Observable<Outspend> {
    if (!/^[0-9a-f]{64}$/i.test(hash) || !Number.isSafeInteger(vout) || vout < 0) {
      return throwError(() => new Error('Invalid outpoint parameters'));
    }
    return this.httpClient
      .get<Outspend>(this.apiBaseUrl + this.apiBasePath + '/api/tx/' + hash + '/outspend/' + vout)
      .pipe(map((entry) => this.validateOutspendEntry(entry)));
  }

  getOutspends$(hash: string): Observable<Outspend[]> {
    if (!/^[0-9a-f]{64}$/i.test(hash)) {
      return throwError(() => new Error('Invalid transaction ID'));
    }
    return this.httpClient
      .get<Outspend[]>(this.apiBaseUrl + this.apiBasePath + '/api/tx/' + hash + '/outspends')
      .pipe(
        map((entries) => {
          if (!Array.isArray(entries)) {
            throw new Error('Malformed outspends response');
          }
          return entries.map((entry) => this.validateOutspendEntry(entry));
        }),
      );
  }

  getOutspendsBatched$(txids: string[]): Observable<Outspend[][]> {
    let params = new HttpParams();
    params = params.append('txids', txids.join(','));
    return this.httpClient.get<Outspend[][]>(this.apiBaseUrl + this.apiBasePath + '/api/txs/outspends', { params });
  }

  getBlockTransactions$(hash: string, index: number = 0): Observable<Transaction[]> {
    return this.httpClient.get<Transaction[]>(this.apiBaseUrl + this.apiBasePath + '/api/block/' + hash + '/txs/' + index);
  }

  getBlockHashFromHeight$(height: number): Observable<string> {
    return this.httpClient.get(this.apiBaseUrl + this.apiBasePath + '/api/block-height/' + height, {responseType: 'text'});
  }

  getBlockTxId$(hash: string, index: number): Observable<string> {
    return this.httpClient.get(this.apiBaseUrl + this.apiBasePath + '/api/block/' + hash + '/txid/' + index, { responseType: 'text' });
  }

  /**
   * IMPLEMENTATION-HANDOFF [API-05] API-05-READS | C-FE-BTC-READS | NOT TESTED.
   * These browser URLs are the gateway's public Esplora-compatible family.
   * The observed backend mode is electrum: /api/* rewrites to backend /api/v1/*.
   * Directly swapping this client to an indexer port would bypass that contract.
   * 1. After API-01 cancellation and API-02 transport reconciliation, preserve
   *    the selected-network prefix and exercise address, scripthash, UTXO,
   *    full/summary history, cursor, multi-address and transaction methods.
   * 2. Keep RequestCache network ownership and evict transport failures so the
   *    user's retry can perform a new read. Respect current 503/Retry-After
   *    backpressure; no fallback that shows unavailable holdings as zero.
   * 3. Match Electrum-backed and optional Esplora contracts deliberately:
   *    summary continuation is a path segment; full history uses after_txid.
   *    Route availability must follow actual backend capabilities.
   * 4. Run services/electrs-network-ownership.spec.ts, request-cache.spec.ts,
   *    cache-network-ownership.spec.ts and address-capability.service.spec.ts;
   *    then real Signet address/tx/outpoint pages through refresh, network switch,
   *    delayed source, cancellation and recovery. Preserve public Mainnet mode.
   * Evidence: frontend-api-inventory.json, public-http.json; owning source
   *    backend/src/api/bitcoin/{bitcoin.routes,address-index}.ts.
   * Rollback matched gateway/backend/consumer configuration; keep cancellation
   *    work from concurrent branch 87859cf9f69e4166bdd783a4472c6674a2ef24c3.
   * Preparation only; these unexecuted acceptance rows remain NOT TESTED.
   */
  getAddress$(address: string): Observable<Address> {
    return this.httpClient.get<Address>(this.apiBaseUrl + this.apiBasePath + '/api/address/' + address);
  }

  getPubKeyAddress$(pubkey: string): Observable<Address> {
    const scriptpubkey = (pubkey.length === 130 ? '41' : '21') + pubkey + 'ac';
    return this.getScriptHash$(scriptpubkey).pipe(
      switchMap((scripthash: ScriptHash) => {
        return of({
          ...scripthash,
          address: pubkey,
          is_pubkey: true,
        });
      })
    );
  }

  getScriptHash$(script: string): Observable<ScriptHash> {
    const requestBase = this.apiBaseUrl + this.apiBasePath;
    return from(calcScriptHash$(script)).pipe(
      switchMap(scriptHash => this.httpClient.get<ScriptHash>(requestBase + '/api/scripthash/' + scriptHash))
    );
  }

  getAddressTransactions$(address: string,  txid?: string): Observable<Transaction[]> {
    let params = new HttpParams();
    if (txid) {
      params = params.append('after_txid', txid);
    }
    return this.httpClient.get<Transaction[]>(this.apiBaseUrl + this.apiBasePath + '/api/address/' + address + '/txs', { params });
  }

  getAddressesTransactions$(addresses: string[], txid?: string): Observable<Transaction[]> {
    let params = new HttpParams();
    if (txid) {
      params = params.append('after_txid', txid);
    }
    return this.httpClient.post<Transaction[]>(
      this.apiBaseUrl + this.apiBasePath + '/api/addresses/txs',
      addresses,
      { params }
    );
  }

  getAddressSummary$(address: string,  txid?: string): Observable<AddressTxSummary[]> {
    // Owned electrs v3.3.0 compact summaries read the continuation from the
    // optional path segment. after_txid is the full-history query contract.
    const cursor = txid ? '/' + encodeURIComponent(txid) : '';
    return this.httpClient.get<AddressTxSummary[]>(this.apiBaseUrl + this.apiBasePath + '/api/address/' + encodeURIComponent(address) + '/txs/summary' + cursor);
  }

  getAddressesSummary$(addresses: string[],  txid?: string): Observable<AddressTxSummary[]> {
    let params = new HttpParams();
    if (txid) {
      params = params.append('after_txid', txid);
    }
    return this.httpClient.post<AddressTxSummary[]>(this.apiBaseUrl + this.apiBasePath + '/api/addresses/txs/summary', addresses, { params });
  }

  getScriptHashTransactions$(script: string,  txid?: string): Observable<Transaction[]> {
    const requestBase = this.apiBaseUrl + this.apiBasePath;
    let params = new HttpParams();
    if (txid) {
      params = params.append('after_txid', txid);
    }
    return from(calcScriptHash$(script)).pipe(
      switchMap(scriptHash => this.httpClient.get<Transaction[]>(requestBase + '/api/scripthash/' + scriptHash + '/txs', { params })),
    );
  }

  getScriptHashesTransactions$(scripts: string[],  txid?: string): Observable<Transaction[]> {
    const requestBase = this.apiBaseUrl + this.apiBasePath;
    let params = new HttpParams();
    if (txid) {
      params = params.append('after_txid', txid);
    }
    return from(Promise.all(scripts.map(script => calcScriptHash$(script)))).pipe(
      switchMap(scriptHashes => this.httpClient.post<Transaction[]>(requestBase + '/api/scripthashes/txs', scriptHashes, { params })),
    );
  }

  getScriptHashSummary$(script: string,  txid?: string): Observable<AddressTxSummary[]> {
    const requestBase = this.apiBaseUrl + this.apiBasePath;
    const cursor = txid ? '/' + encodeURIComponent(txid) : '';
    return from(calcScriptHash$(script)).pipe(
      switchMap(scriptHash => this.httpClient.get<AddressTxSummary[]>(requestBase + '/api/scripthash/' + scriptHash + '/txs/summary' + cursor)),
    );
  }

  getAddressUtxos$(address: string): Observable<Utxo[]> {
    return this.httpClient.get<Utxo[]>(this.apiBaseUrl + this.apiBasePath + '/api/address/' + address + '/utxo');
  }

  getScriptHashUtxos$(script: string): Observable<Utxo[]> {
    const requestBase = this.apiBaseUrl + this.apiBasePath;
    return from(calcScriptHash$(script)).pipe(
      switchMap(scriptHash => this.httpClient.get<Utxo[]>(requestBase + '/api/scripthash/' + scriptHash + '/utxo')),
    );
  }

  getScriptHashesSummary$(scripts: string[],  txid?: string): Observable<AddressTxSummary[]> {
    const requestBase = this.apiBaseUrl + this.apiBasePath;
    let params = new HttpParams();
    if (txid) {
      params = params.append('after_txid', txid);
    }
    return from(Promise.all(scripts.map(script => calcScriptHash$(script)))).pipe(
      switchMap(scriptHashes => this.httpClient.post<AddressTxSummary[]>(requestBase + '/api/scripthashes/txs/summary', scriptHashes, { params })),
    );
  }

  getAsset$(assetId: string): Observable<Asset> {
    return this.httpClient.get<Asset>(this.apiBaseUrl + this.apiBasePath + '/api/asset/' + assetId);
  }

  getAssetTransactions$(assetId: string): Observable<Transaction[]> {
    return this.httpClient.get<Transaction[]>(this.apiBaseUrl + this.apiBasePath + '/api/asset/' + assetId + '/txs');
  }

  getAssetTransactionsFromHash$(assetId: string, txid: string): Observable<Transaction[]> {
    return this.httpClient.get<Transaction[]>(this.apiBaseUrl + this.apiBasePath + '/api/asset/' + assetId + '/txs/chain/' + txid);
  }

  getAddressesByPrefix$(prefix: string): Observable<string[]> {
    if (prefix.toLowerCase().indexOf('bc1') === 0) {
      prefix = prefix.toLowerCase();
    }
    return this.httpClient.get<string[]>(this.apiBaseUrl + this.apiBasePath + '/api/address-prefix/' + prefix);
  }
}
