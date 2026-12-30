import { assetRouteContext$ } from '@app/universe/asset-route-context';
import { fillTapTree } from '@app/shared/taproot-tree.utils';
import { Component, OnInit, OnDestroy, HostListener, Optional } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { switchMap, filter, catchError, map, tap, startWith, distinctUntilChanged, shareReplay, ignoreElements } from 'rxjs/operators';
import { Address, ChainStats, Transaction, Utxo, Vin } from '@interfaces/electrs.interface';
import { WebsocketService } from '@app/services/websocket.service';
import { StateService } from '@app/services/state.service';
import { AudioService } from '@app/services/audio.service';
import { ApiService } from '@app/services/api.service';
import { of, merge, Subscription, Observable, Subject, EMPTY, combineLatest } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { seoDescriptionNetwork } from '@app/shared/common.utils';
import { AddressInformation } from '@interfaces/node-api.interface';
import { AddressTypeInfo } from '@app/shared/address-utils';
import { AddressCapabilityService, AddressLookupCapability } from '@app/services/address-capability.service';
import { AddressFailure, classifyAddressFailure, shouldConsultCapability } from '@app/shared/address-error';
import { addressReadDeadline, retryOnceIfBusy } from '@app/shared/address-read-deadline';
import { AddressInsight, addressInsights } from './address-insights';
import { InventoryFinding } from '@app/universe/asset-inventory/asset-inventory.component';
import { extractTapLeaves, convertTextToBuffer, PsbtKeyValue } from '@app/shared/transaction-codec.utils';

class AddressStats implements ChainStats {
  address: string;
  scriptpubkey?: string;
  funded_txo_count: number;
  funded_txo_sum: number;
  spent_txo_count: number;
  spent_txo_sum: number;
  tx_count: number;

  constructor (stats: ChainStats, address: string, scriptpubkey?: string) {
    Object.assign(this, stats);
    this.address = address;
    this.scriptpubkey = scriptpubkey;
  }

  public addTx(tx: Transaction): void {
    for (const vin of tx.vin) {
      if (vin.prevout?.scriptpubkey_address === this.address || (this.scriptpubkey === vin.prevout?.scriptpubkey)) {
        this.spendTxo(vin.prevout.value);
      }
    }
    for (const vout of tx.vout) {
      if (vout.scriptpubkey_address === this.address || (this.scriptpubkey === vout.scriptpubkey)) {
        this.fundTxo(vout.value);
      }
    }
    this.tx_count++;
  }

  public removeTx(tx: Transaction): void {
    for (const vin of tx.vin) {
      if (vin.prevout?.scriptpubkey_address === this.address || (this.scriptpubkey === vin.prevout?.scriptpubkey)) {
        this.unspendTxo(vin.prevout.value);
      }
    }
    for (const vout of tx.vout) {
      if (vout.scriptpubkey_address === this.address || (this.scriptpubkey === vout.scriptpubkey)) {
        this.unfundTxo(vout.value);
      }
    }
    this.tx_count--;
  }

  private fundTxo(value: number): void {
    this.funded_txo_sum += value;
    this.funded_txo_count++;
  }

  private unfundTxo(value: number): void {
    this.funded_txo_sum -= value;
    this.funded_txo_count--;
  }

  private spendTxo(value: number): void {
    this.spent_txo_sum += value;
    this.spent_txo_count++;
  }

  private unspendTxo(value: number): void {
    this.spent_txo_sum -= value;
    this.spent_txo_count--;
  }

  get balance(): number {
    return this.funded_txo_sum - this.spent_txo_sum;
  }

  get totalReceived(): number {
    return this.funded_txo_sum;
  }

  get utxos(): number {
    return this.funded_txo_count - this.spent_txo_count;
  }
}

@Component({
  selector: 'app-address',
  templateUrl: './address.component.html',
  styleUrls: ['./address.component.scss'],
  standalone: false,
})
export class AddressComponent implements OnInit, OnDestroy {
  network = '';

  isMobile: boolean;
  showQR: boolean = false;
  private readonly addressRetry$ = new Subject<ParamMap>();
  private loadMoreSubscription?: Subscription;
  private firstTransactions$?: Observable<Transaction[]>;
  private refreshAfterLoading = false;

  private deferLiveUpdate(): boolean {
    if (!this.addressContextReady || this.network !== this.stateService.network || !this.address) { return true; }
    if (!this.transactions) {
      this.refreshAfterLoading = true;
      return true;
    }
    return false;
  }

  retryAddress(): void {
    this.addressRetry$.next(this.route.snapshot.paramMap);
  }

  address: Address;
  addressString: string = '';
  contextUnavailable = false;
  /** What the asset inventory came to, and how often the visitor asked again. */
  assetFinding: InventoryFinding | null = null;
  assetChecks = 0;
  private addressContextReady = false;
  private trackingAddress = false;
  private lastAcceptedContext: { reference: string; network: string; navigationId?: number; url?: string } | undefined;
  isLoadingAddress = true;
  transactions: Transaction[];
  utxos: Utxo[];
  private nativeOutputState: 'idle' | 'loading' | 'complete' | 'limit' | 'unavailable' = 'idle';
  private nativeOutputScope: string | undefined;
  private reconstructionOfferScope: string | undefined;
  private get reconstructionScope(): string { return JSON.stringify([this.network || this.stateService.env?.ROOT_NETWORK || 'mainnet', this.addressString]); }
  get utxoSourceState(): 'idle' | 'loading' | 'complete' | 'limit' | 'unavailable' { return this.nativeOutputState; }
  set utxoSourceState(value: 'idle' | 'loading' | 'complete' | 'limit' | 'unavailable') {
    const scope = this.reconstructionScope;
    if (scope !== this.nativeOutputScope) { this.nativeOutputScope = scope; this.reconstructionOfferScope = undefined; }
    this.nativeOutputState = value;
    if (value === 'limit' || value === 'unavailable') { this.reconstructionOfferScope = scope; }
  }
  get reconstructionOffered(): boolean { return this.reconstructionOfferScope === this.reconstructionScope; }
  get canOfferIndependentReconstruction(): boolean {
    const network = this.network || this.stateService.env?.ROOT_NETWORK || 'mainnet';
    return ['mainnet', 'signet', 'testnet', 'testnet4', 'regtest'].includes(network)
      && !this.isLoadingAddress && this.nativeOutputScope === this.reconstructionScope && this.nativeOutputState === 'complete'
      && !!this.address && !this.address.is_pubkey && this.address.address === this.addressString && !this.reconstructionOffered;
  }
  offerIndependentReconstruction(): void {
    if (this.canOfferIndependentReconstruction) { this.reconstructionOfferScope = this.reconstructionScope; }
  }
  isLoadingTransactions = true;
  retryLoadMore = false;
  error: any;
  /**
   * What the page is allowed to say went wrong, derived from the reason the
   * backend named rather than from the status a proxy handed us.
   */
  addressFailure: AddressFailure | null = null;
  /**
   * What the deployment says about its own address index, read only when the
   * failure is about our infrastructure and the reader deserves the detail.
   */
  addressIndex: AddressLookupCapability | null = null;
  mainSubscription: Subscription;
  mempoolTxSubscription: Subscription;
  mempoolRemovedTxSubscription: Subscription;
  blockTxSubscription: Subscription;
  fragmentSubscription: Subscription;
  networkChangeSubscription: Subscription;
  taprootFragment: URLSearchParams;
  addressLoadingStatus$: Observable<number>;
  addressInfo: null | AddressInformation = null;
  addressTypeInfo: null | AddressTypeInfo;
  tapTreeIncomplete: boolean = false;
  taprootPsbtExpanded: boolean = false;
  psbtForm: UntypedFormGroup;
  psbtError?: string;
  accelerationsSubscription: Subscription;
  acceleratedTxids: Set<string> | null = null;

  fullyLoaded = false;
  /** Compact activity feed by default; the full inputs and outputs list on request. */
  activityView: 'simple' | 'detailed' | 'trades' = 'simple';
  /** Sales are read from Bitcoin transactions, for addresses that have a history to page through. */
  get canListTrades(): boolean {
    return !!this.address && !this.address.is_pubkey && this.network !== 'liquid' && this.network !== 'liquidtestnet';
  }
  chainStats: AddressStats;
  /** The list of payments failed, or came back empty for an address that has some. */
  get activityMissing(): boolean {
    return !this.isLoadingTransactions && !this.transactions?.length
      && (!!this.error || (this.chainStats?.tx_count ?? 0) + (this.mempoolStats?.tx_count ?? 0) > 0);
  }

  /** Plain facts shown under the balance; see address-insights.ts. */
  get insights(): AddressInsight[] {
    const confirmed = this.transactions?.find((t) => t.status?.block_time);
    return addressInsights(this.chainStats, this.mempoolStats, confirmed?.status?.block_time ?? null, Date.now() / 1000);
  }
  trackInsight(_: number, item: AddressInsight): string {
    return item.text;
  }
  mempoolStats: AddressStats;

  exampleChannel?: any;

  now = Date.now() / 1000;
  balancePeriod: 'all' | '1m' = 'all';

  private tempTransactions: Transaction[];
  private timeTxIndexes: number[];
  private lastTransactionTxId: string;
  private addressCapabilitySubscription: Subscription | undefined;

  constructor(
    private route: ActivatedRoute,
    private electrsApiService: ElectrsApiService,
    private websocketService: WebsocketService,
    public stateService: StateService,
    private audioService: AudioService,
    private apiService: ApiService,
    private seoService: SeoService,
    private formBuilder: UntypedFormBuilder,
    private addressCapabilityService: AddressCapabilityService,
    @Optional() private router?: Router,
  ) { }

  resetQr(): void {
    this.showQR = false;
  }

  get qrButtonLabel(): string {
    return this.showQR ? $localize`:@@address.hide-qr:Hide address QR code` : $localize`:@@address.show-qr:Show address QR code`;
  }

  toggleQr(): void {
    this.showQR = !this.showQR;
  }

  /**
   * Records a failure in terms the page can render.
   *
   * Everything that used to reach the template was the raw error, and the
   * template decided what it meant from the status number. That is how a
   * deployment with no address index, a timed-out request and an address with
   * a genuinely enormous history all came to be described to readers as the
   * same thing: too many transactions on their address.
   */
  private setError(error: unknown): void {
    this.error = error;
    this.addressFailure = classifyAddressFailure(error);
    this.addressIndex = null;
    if (shouldConsultCapability(this.addressFailure)) {
      // The failing request cannot tell an index that is missing from one that
      // is still building. The deployment can, and it is the same document the
      // release gates read, so the page and the gates cannot disagree.
      this.addressCapabilitySubscription?.unsubscribe();
      this.addressCapabilitySubscription = this.addressCapabilityService.getAddressLookup$()
        .subscribe((capability) => {
          this.addressIndex = capability;
          if (capability.state === 'syncing') {
            this.addressFailure = 'backend-syncing';
          }
        });
    }
  }

  private clearError(): void {
    this.error = undefined;
    this.addressFailure = null;
    this.addressIndex = null;
    this.addressCapabilitySubscription?.unsubscribe();
    this.addressCapabilitySubscription = undefined;
  }

  ngOnInit(): void {
    this.network = this.stateService.network;
    this.networkChangeSubscription = this.stateService.networkChanged$.subscribe((network) => {
      if (this.network !== network) {
        this.addressContextReady = false;
        this.network = network;
        this.clearAddressContext(true);
      }
      this.updateAccelerationSubscription();
    });
    this.websocketService.want(['blocks']);
    this.psbtForm = this.formBuilder.group({ psbt: [''], tapleaf: [''], taptree: [''], ikey: [''] });

    this.onResize();
    this.fragmentSubscription = this.route.fragment.subscribe((fragment) => {
      if (fragment) {
        this.taprootFragment = new URLSearchParams(fragment.replace(/\+/g, '%2B')); // URLSearchParams decodes "+" as space, so normalize to preserve base64 fragments
        if (this.taprootFragment.has('trades')) { this.activityView = 'trades'; }
        this.submitPsbt();
      } else {
        this.taprootFragment = undefined;
      }
    });

    this.addressLoadingStatus$ = this.route.paramMap
      .pipe(
        switchMap(() => this.stateService.loadingIndicators$),
        map((indicators) => indicators['address-' + this.addressString] !== undefined ? indicators['address-' + this.addressString] : 0)
      );

    this.updateAccelerationSubscription();

    const contexts$ = assetRouteContext$(combineLatest([
      this.route.paramMap,
      this.stateService.networkChanged$.pipe(startWith(this.stateService.network), distinctUntilChanged()),
    ]).pipe(map(([params, network]) => ({ params, network, reference: params.get('id') || '' }))), this.router)
      .pipe(shareReplay({ bufferSize: 1, refCount: true }));
    this.mainSubscription = this.addressRetry$.pipe(
      map(() => true), startWith(false),
      switchMap(retry => {
        let restoreOnce = retry;
        return contexts$.pipe(
        map(context => {
          const restore = restoreOnce; restoreOnce = false;
          return restore && context.phase === 'unavailable' && this.canRetryAcceptedContext(context.value)
            ? { ...context, phase: 'ready' as const } : context;
        }),
        distinctUntilChanged((a, b) => a.phase === b.phase && a.value.reference === b.value.reference && a.value.network === b.value.network),
        switchMap(context => {
          this.addressContextReady = false;
          this.clearAddressContext(context.phase === 'pending' || context.phase === 'ready');
          if (context.phase !== 'ready' || context.value.network !== this.stateService.network) {
            this.contextUnavailable = context.phase !== 'pending';
            if (this.contextUnavailable) {
              this.isLoadingAddress = false; this.isLoadingTransactions = false;
              // This is a local route failure, not an invitation to query a
              // capability endpoint for an unaccepted selected context.
              this.error = { status: 503, error: { code: 'address-context-unavailable' } };
              this.addressFailure = 'backend-unavailable';
            }
            return EMPTY;
          }
          this.addressContextReady = true;
          this.contextUnavailable = false;
          this.lastAcceptedContext = { reference: context.value.reference, network: context.value.network,
            navigationId: this.router?.lastSuccessfulNavigation?.id, url: this.router?.url };
          return this.readAddressContext(context.value.params).pipe(
            tap(times => this.acceptAddressTransactions(times)),
            catchError(error => {
              this.addressContextReady = false;
              if (this.trackingAddress) { this.websocketService.stopTrackingAddress(); this.trackingAddress = false; }
              this.setError(error); this.isLoadingAddress = false; this.isLoadingTransactions = false; return EMPTY;
            }),
          );
        }),
        );
      }),
    ).subscribe();

    this.mempoolTxSubscription = this.stateService.mempoolTransactions$
      .subscribe(tx => {
        if (this.deferLiveUpdate()) { return; }
        this.addTransaction(tx);
        this.mempoolStats.addTx(tx);
      });

    this.mempoolRemovedTxSubscription = this.stateService.mempoolRemovedTransactions$
      .subscribe(tx => {
        if (this.deferLiveUpdate()) { return; }
        this.removeTransaction(tx);
        this.mempoolStats.removeTx(tx);
      });

    this.blockTxSubscription = this.stateService.blockTransactions$
      .subscribe((transaction) => {
        if (this.deferLiveUpdate()) { return; }
        const tx = this.transactions.find((t) => t.txid === transaction.txid);
        if (tx) {
          tx.status = transaction.status;
          this.transactions = this.transactions.slice();
          this.mempoolStats.removeTx(transaction);
          this.audioService.playSound('magic');
          this.confirmTransaction(tx);
        } else {
          if (this.addTransaction(transaction, false)) {
            this.audioService.playSound('magic');
          }
        }
        this.chainStats.addTx(transaction);
      });
  }

  private canRetryAcceptedContext(value: { reference: string; network: string }): boolean {
    const accepted = this.lastAcceptedContext;
    return !!accepted && !!this.router && !this.router.getCurrentNavigation()
      && accepted.navigationId === this.router.lastSuccessfulNavigation?.id
      && accepted.url === this.router.url && accepted.reference === value.reference
      && accepted.network === value.network && value.network === this.stateService.network;
  }

  private trackAddress(address: string): void {
    this.trackingAddress = true; this.websocketService.startTrackAddress(address);
  }

  private clearAddressContext(loading: boolean): void {
    this.clearError(); this.resetQr(); this.contextUnavailable = false;
    this.isLoadingAddress = loading; this.isLoadingTransactions = loading;
    this.fullyLoaded = false; this.refreshAfterLoading = false;
    this.loadMoreSubscription?.unsubscribe();
    if (this.trackingAddress) { this.websocketService.stopTrackingAddress(); this.trackingAddress = false; }
    this.address = null; this.addressString = ''; this.transactions = null; this.utxos = null;
    this.tempTransactions = []; this.timeTxIndexes = []; this.lastTransactionTxId = undefined; this.retryLoadMore = false;
    this.chainStats = null; this.mempoolStats = null; this.utxoSourceState = 'idle';
    this.addressInfo = null; this.exampleChannel = null; this.tapTreeIncomplete = false;
    this.taprootPsbtExpanded = false;
    this.psbtForm?.reset({ psbt: '', tapleaf: '', taptree: '', ikey: '' }); this.psbtError = undefined;
  }

  private readAddressContext(params: ParamMap): Observable<number[]> {
          document.body.scrollTo(0, 0);
          this.addressString = params.get('id') || '';
          if (/^[A-Z]{2,5}1[AC-HJ-NP-Z02-9]{8,100}|04[a-fA-F0-9]{128}|(02|03)[a-fA-F0-9]{64}$/.test(this.addressString)) {
            this.addressString = this.addressString.toLowerCase();
          }
          this.seoService.setTitle($localize`:@@address.component.browser-title:Address: ${this.addressString}:INTERPOLATION:`);
          this.seoService.setDescription($localize`:@@meta.description.bitcoin.address:See mempool transactions, confirmed transactions, balance, and more for ${this.stateService.network==='liquid'||this.stateService.network==='liquidtestnet'?'Liquid':'Bitcoin'}${seoDescriptionNetwork(this.stateService.network)} address ${this.addressString}:INTERPOLATION:.`);

          this.addressTypeInfo = new AddressTypeInfo(this.stateService.network || 'mainnet', this.addressString);

          const isPubkey = /04[a-fA-F0-9]{128}|(02|03)[a-fA-F0-9]{64}/.test(this.addressString);
          // Read alongside the balance rather than after it: the two answers do
          // not depend on each other, and either can be slow on a cold address.
          this.firstTransactions$ = isPubkey ? undefined
            : this.electrsApiService.getAddressTransactions$(this.addressString).pipe(retryOnceIfBusy(), addressReadDeadline(), shareReplay({ bufferSize: 1, refCount: true }));

          return merge(
            of(true),
            this.stateService.connectionState$
              .pipe(filter((state) => state === 2 && this.transactions && this.transactions.length > 0))
          )
          .pipe(
            switchMap(() => merge(
              (isPubkey
                ? this.electrsApiService.getPubKeyAddress$(this.addressString)
                : this.electrsApiService.getAddress$(this.addressString)).pipe(retryOnceIfBusy()),
              (this.firstTransactions$ ?? EMPTY).pipe(ignoreElements(), catchError(() => EMPTY)),
            ).pipe(
                addressReadDeadline(),
                catchError((err) => {
                  this.isLoadingAddress = false;
                  this.setError(err);
                  this.seoService.logSoft404();
                  return of(null);
                })
              )
            )
          )
      .pipe(
        map(address => {
          if (!address && this.isLoadingAddress) {throw new Error('Address response is unavailable');}
          if (address && (typeof address.address !== 'string' || !address.chain_stats || !address.mempool_stats)) {throw new Error('Address response is malformed');}
          return address;
        }),
        filter((address) => !!address),
        switchMap((address: Address) => {
          if ((this.network === 'liquid' || this.network === 'liquidtestnet') && /^([a-zA-HJ-NP-Z1-9]{26,35}|[a-z]{2,5}1[ac-hj-np-z02-9]{8,100}|[a-km-zA-HJ-NP-Z1-9]{80})$/.test(address.address)) {
            return this.apiService.validateAddress$(address.address).pipe(
              addressReadDeadline(),
              tap(addressInfo => { this.addressInfo = addressInfo; this.trackAddress(addressInfo.unconfidential); }),
              map(() => address),
            );
          }
          this.trackAddress(address.address); return of(address);
        }),
        switchMap((address) => {
          this.address = address;
          this.updateChainStats();
          this.isLoadingAddress = false;
          this.isLoadingTransactions = true;
          const utxoCount = this.chainStats.utxos + this.mempoolStats.utxos;
          this.utxoSourceState = utxoCount > 500 ? 'limit' : utxoCount > 0 ? 'loading' : 'complete';
          const firstTransactions$ = address.is_pubkey
            ? this.electrsApiService.getScriptHashTransactions$((address.address.length === 66 ? '21' : '41') + address.address + 'ac')
            : this.firstTransactions$ ?? this.electrsApiService.getAddressTransactions$(address.address);
          // Only the first page of a visit is read early; a reconnect reads a new one.
          this.firstTransactions$ = undefined;
          const utxos$ = (utxoCount > 0 && utxoCount <= 500 ? (address.is_pubkey
            ? this.electrsApiService.getScriptHashUtxos$((address.address.length === 66 ? '21' : '41') + address.address + 'ac')
            : this.electrsApiService.getAddressUtxos$(address.address)) : of(utxoCount === 0 ? [] : null)).pipe(
              addressReadDeadline(),
              catchError((error) => {
                const body = error?.error;
                this.utxoSourceState = body?.code === 'address-history-too-large' ||
                  typeof body === 'string' && /^Too many unspent transaction outputs \(>\d+\)\./.test(body)
                  ? 'limit' : 'unavailable';
                return of(null);
              }),
              tap((utxos: Utxo[] | null) => {
                this.utxos = utxos;
                if (Array.isArray(utxos)) {this.utxoSourceState = 'complete';}
              }),
              ignoreElements(),
            );
          // The activity list does not wait for the coins held.
          return merge(utxos$, firstTransactions$.pipe(
            addressReadDeadline(),
            catchError(error => {
              this.isLoadingAddress = false;
              this.isLoadingTransactions = false;
              // The coins held are their own read, and say for themselves how it went.
              this.setError(error);
              return EMPTY;
            }),
          ));
        }),
        switchMap((transactions) => {
          this.tempTransactions = transactions;
          if (transactions.length) {
            this.lastTransactionTxId = transactions[transactions.length - 1].txid;
          }

          const fetchTxs: string[] = [];
          this.timeTxIndexes = [];
          transactions.forEach((tx, index) => {
            if (!tx.status.confirmed) {
              fetchTxs.push(tx.txid);
              this.timeTxIndexes.push(index);
            }
          });
          if (!fetchTxs.length) {
            return of([]);
          }
          return this.apiService.getTransactionTimes$(fetchTxs).pipe(
            addressReadDeadline(),
            catchError((err) => {
              this.isLoadingAddress = false;
              this.isLoadingTransactions = false;
              this.setError(err);
              this.seoService.logSoft404();
              return of([]);
            })
          );
        }));
  }

  private acceptAddressTransactions(times: number[] | null): void {
        if (!Array.isArray(times) || times.length > this.timeTxIndexes.length) {throw new Error('Transaction time response is malformed');}
        times.forEach((time, index) => {
          if (Number.isFinite(time) && time > 0) {this.tempTransactions[this.timeTxIndexes[index]].firstSeen = time;}
        });
        this.tempTransactions.sort((a, b) => {
          if (b.status.confirmed) {
            if (b.status.block_height === a.status.block_height) {
              return b.status.block_time - a.status.block_time;
            }
            return b.status.block_height - a.status.block_height;
          }
          return b.firstSeen - a.firstSeen;
        });

        this.transactions = this.tempTransactions;
        if (this.transactions.length === (this.mempoolStats.tx_count + this.chainStats.tx_count)) {
          this.fullyLoaded = true;
        }
        this.isLoadingTransactions = false;

        const addressVin: Vin[] = [];
        const vinIds: string[] = [];
        for (const tx of this.transactions) {
          tx.vin.forEach((v, index) => {
            if (v.prevout?.scriptpubkey_address === this.address.address) {
              addressVin.push(v);
              vinIds.push(`${tx.txid}:${index}`);
            }
          });
        }
        this.addressTypeInfo.processInputs(addressVin, vinIds);
        if (this.addressTypeInfo.type === 'v1_p2tr' && !this.addressTypeInfo.tapscript) {
          this.setTapTreeIncomplete(true);
        }
        // hack to trigger change detection
        this.addressTypeInfo = this.addressTypeInfo.clone();

        if (!this.showBalancePeriod()) {
          this.setBalancePeriod('all');
        } else {
          this.setBalancePeriod('1m');
        }
        if (this.refreshAfterLoading) {
          this.refreshAfterLoading = false;
          this.retryAddress();
        }

  }

  addTransaction(transaction: Transaction, playSound: boolean = true): boolean {
    if (this.transactions.some((t) => t.txid === transaction.txid)) {
      return false;
    }

    this.transactions.unshift(transaction);
    this.transactions = this.transactions.slice();

    if (playSound) {
      if (transaction.vout.some((vout) => vout?.scriptpubkey_address === this.address.address)) {
        this.audioService.playSound('cha-ching');
      } else {
        this.audioService.playSound('chime');
      }
    }

    // update utxos in-place
    if (this.utxos != null) {
      let utxosChanged = false;
      for (const vin of transaction.vin) {
        const utxoIndex = this.utxos.findIndex((utxo) => utxo.txid === vin.txid && utxo.vout === vin.vout);
        if (utxoIndex !== -1) {
          this.utxos.splice(utxoIndex, 1);
          utxosChanged = true;
        }
      }
      for (const [index, vout] of transaction.vout.entries()) {
        if (vout.scriptpubkey_address === this.address.address) {
          this.utxos.push({
            txid: transaction.txid,
            vout: index,
            value: vout.value,
            status: JSON.parse(JSON.stringify(transaction.status)),
          });
          utxosChanged = true;
        }
      }
      if (utxosChanged) {
        this.utxos = this.utxos.slice();
      }
    }
    return true;
  }

  removeTransaction(transaction: Transaction): boolean {
    const index = this.transactions.findIndex(((tx) => tx.txid === transaction.txid));
    if (index === -1) {
      return false;
    }

    this.transactions.splice(index, 1);
    this.transactions = this.transactions.slice();

    // update utxos in-place
    if (this.utxos != null) {
      let utxosChanged = false;
      for (const vin of transaction.vin) {
        if (vin.prevout?.scriptpubkey_address === this.address.address) {
          this.utxos.push({
            txid: vin.txid,
            vout: vin.vout,
            value: vin.prevout.value,
            status: { confirmed: true }, // Assuming the input was confirmed
          });
          utxosChanged = true;
        }
      }
      for (const [index, vout] of transaction.vout.entries()) {
        if (vout.scriptpubkey_address === this.address.address) {
          const utxoIndex = this.utxos.findIndex((utxo) => utxo.txid === transaction.txid && utxo.vout === index);
          if (utxoIndex !== -1) {
            this.utxos.splice(utxoIndex, 1);
            utxosChanged = true;
          }
        }
      }
      if (utxosChanged) {
        this.utxos = this.utxos.slice();
      }
    }

    return true;
  }

  confirmTransaction(transaction: Transaction): void {
    // update utxos in-place
    if (this.utxos != null) {
      let utxosChanged = false;
      for (const vin of transaction.vin) {
        if (vin.prevout?.scriptpubkey_address === this.address.address) {
          const utxoIndex = this.utxos.findIndex((utxo) => utxo.txid === vin.txid && utxo.vout === vin.vout);
          if (utxoIndex !== -1) {
            this.utxos[utxoIndex].status = JSON.parse(JSON.stringify(transaction.status));
            utxosChanged = true;
          }
        }
      }
      for (const [index, vout] of transaction.vout.entries()) {
        if (vout.scriptpubkey_address === this.address.address) {
          const utxoIndex = this.utxos.findIndex((utxo) => utxo.txid === transaction.txid && utxo.vout === index);
          if (utxoIndex !== -1) {
            this.utxos[utxoIndex].status = JSON.parse(JSON.stringify(transaction.status));
            utxosChanged = true;
          }
        }
      }
      if (utxosChanged) {
        this.utxos = this.utxos.slice();
      }
    }
  }

  loadMore(): void {
    if (!this.addressContextReady || !this.address || this.isLoadingTransactions || this.fullyLoaded) {
      return;
    }
    this.isLoadingTransactions = true;
    this.retryLoadMore = false;
    this.loadMoreSubscription = (this.address.is_pubkey
    ? this.electrsApiService.getScriptHashTransactions$((this.address.address.length === 66 ? '21' : '41') + this.address.address + 'ac', this.lastTransactionTxId)
    : this.electrsApiService.getAddressTransactions$(this.address.address, this.lastTransactionTxId)).pipe(addressReadDeadline())
      .subscribe((transactions: Transaction[]) => {
        if (transactions && transactions.length) {
          this.lastTransactionTxId = transactions[transactions.length - 1].txid;
          this.transactions = this.transactions.concat(transactions);
        } else {
          this.fullyLoaded = true;
        }
        this.isLoadingTransactions = false;
      },
      (error) => {
        this.isLoadingTransactions = false;
        this.retryLoadMore = true;
        // In the unlikely event of the txid wasn't found in the mempool anymore and we must reload the page.
        if (error.status === 422) {
          window.location.reload();
        }
      });
  }

  updateChainStats(): void {
    this.chainStats = new AddressStats(this.address.chain_stats, this.address.address);
    this.mempoolStats = new AddressStats(this.address.mempool_stats, this.address.address);
  }

  setBalancePeriod(period: 'all' | '1m'): boolean {
    this.balancePeriod = period;
    return false;
  }

  showBalancePeriod(): boolean {
    return this.transactions?.length && (
      !this.transactions[0].status?.confirmed
      || this.transactions[0].status.block_time > (this.now - (60 * 60 * 24 * 30))
    );
  }

  sanitizeFormControl(controlName: string): string {
    const control = this.psbtForm?.get(controlName);
    const sanitized = (control?.value || '').trim();
    if (control && control.value !== sanitized) {
      control.setValue(sanitized, { emitEvent: false });
    }
    return sanitized;
  }

  /** The trades have their own link, so another app or a friend can open them directly. */
  showActivity(view: 'simple' | 'detailed' | 'trades'): void {
    this.activityView = view;
    if (location.hash && location.hash !== '#trades') { return; }
    history.replaceState(history.state, '', location.pathname + location.search + (view === 'trades' ? '#trades' : ''));
  }

  submitPsbt(): void {
    if (this.psbtForm && this.tapTreeIncomplete) {
      if (this.taprootFragment) { // If pending fragment, apply it first
        const fragment = this.taprootFragment;
        this.taprootFragment = undefined;

        const patch = {};
        ['psbt', 'tapleaf', 'taptree', 'ikey'].forEach((key) => {
          const value = fragment.get(key);
          if (value) {
            patch[key] = value;
          }
        });

        if (Object.keys(patch).length) {
          this.psbtForm.patchValue(patch, { emitEvent: false });
        }
      }

      try {
        const psbt = this.sanitizeFormControl('psbt');
        const tapleavesRaw = this.sanitizeFormControl('tapleaf');
        const taptree = this.sanitizeFormControl('taptree');
        const internalKey = this.sanitizeFormControl('ikey');
        const tapleaves = tapleavesRaw ? tapleavesRaw.split(',').map((leaf) => leaf.trim()).filter(Boolean) : [];

        const hasInput = !!(psbt || tapleaves.length || taptree);
        if (!hasInput) {
          this.psbtError = undefined;
          return;
        }

        const psbtBuffer = psbt ? convertTextToBuffer(psbt) : undefined;
        const tapleafRecords = tapleaves.reduce((records, leaf) => {
          const parts = leaf.split(':');
          if (parts.length !== 2 || !parts[0] || !parts[1]) {
            throw new Error('Tapleaves must be in the format "<control block>:<script><leaf version>" separated by commas');
          }
          records.push({
            keyData: convertTextToBuffer(parts[0]),
            value: convertTextToBuffer(parts[1]),
          });
          return records;
        }, [] as PsbtKeyValue[]);
        const taptreeBuffer = taptree ? convertTextToBuffer(taptree) : undefined;
        const internalKeyBuffer = internalKey ? convertTextToBuffer(internalKey) : undefined;

        const leaves = extractTapLeaves(psbtBuffer, tapleafRecords, taptreeBuffer, internalKeyBuffer);
        fillTapTree(this.addressTypeInfo, leaves);
        this.addressTypeInfo = this.addressTypeInfo.clone();
        this.psbtForm?.reset({ psbt: '', tapleaf: '', taptree: '', ikey: '' });
        this.psbtError = undefined;
      } catch (error) {
        this.taprootPsbtExpanded = true;
        if (error instanceof Error) {
          this.psbtError = error.message;
        } else {
          this.psbtError = 'An error occurred while processing taproot data';
        }
      }
    }
  }

  setTapTreeIncomplete(incomplete: boolean): void {
    if (!incomplete) {
      this.taprootPsbtExpanded = false;
    }
    this.tapTreeIncomplete = incomplete;
    if (this.taprootFragment) {
      this.submitPsbt();
    }
  }

  showTaprootPsbtButton(): boolean {
    const isBitcoin = this.stateService.network !== 'liquid' && this.stateService.network !== 'liquidtestnet';
    return this.addressTypeInfo?.type === 'v1_p2tr' && isBitcoin && this.tapTreeIncomplete;
  }

  @HostListener('window:resize', ['$event'])
  onResize(): void {
    this.isMobile = window.innerWidth < 768;
  }

  private updateAccelerationSubscription(): void {
    if (this.stateService.env.ACCELERATOR_BUTTON && this.network === '') {
      if (!this.accelerationsSubscription) {
        this.websocketService.ensureTrackAccelerations();
        this.acceleratedTxids = new Set();
        this.accelerationsSubscription = this.stateService.accelerations$.subscribe((delta) => {
          if (!this.acceleratedTxids) {
            this.acceleratedTxids = new Set();
          }
          if (delta.reset) {
            this.acceleratedTxids.clear();
          } else {
            for (const txid of delta.removed) {
              this.acceleratedTxids.delete(txid);
            }
          }
          for (const acceleration of delta.added) {
            this.acceleratedTxids.add(acceleration.txid);
          }
        });
      }
    } else {
      this.accelerationsSubscription?.unsubscribe();
      this.accelerationsSubscription = null;
      this.acceleratedTxids = null;
    }
  }

  ngOnDestroy(): void {
    this.addressContextReady = false;
    this.loadMoreSubscription?.unsubscribe();
    this.mainSubscription.unsubscribe();
    this.mempoolTxSubscription.unsubscribe();
    this.mempoolRemovedTxSubscription.unsubscribe();
    this.blockTxSubscription.unsubscribe();
    this.websocketService.stopTrackingAddress();
    this.fragmentSubscription?.unsubscribe();
    this.networkChangeSubscription?.unsubscribe();
    this.accelerationsSubscription?.unsubscribe();
    // A reader who leaves while the capability document is in flight must not
    // leave a subscription writing into a destroyed component.
    this.addressCapabilitySubscription?.unsubscribe();
    this.websocketService.stopTrackAccelerations();
  }
}
