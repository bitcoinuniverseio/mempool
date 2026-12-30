import { DOCUMENT } from '@angular/common';
import { Inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, concat, defer, filter, forkJoin, fromEvent, map, of, switchMap, take, takeLast, timeout, timer } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { addressErrorCode } from '@app/shared/address-error';
import { ChainStats, MempoolStats } from '@interfaces/electrs.interface';

/** An address as the index last recorded it. Never current, never spendable, never a payment proof. */
export interface LastKnownAddress {
  address: string;
  /** Confirmed history is complete up to this block. `blockTime` is in seconds. */
  asOf: { height: number; blockHash: string; blockTime: number };
  /** Blocks between `asOf` and the newest one the Explorer holds. The chain itself may be further on. */
  behindKnownTip: number;
  /** Always false. Nothing here may fund, settle or release anything. */
  spendable: false;
  chain_stats: ChainStats;
  /** Partial: the index stops following unconfirmed payments while its node is unreachable. */
  mempool_stats: MempoolStats;
  /** Newest first, confirmed only. */
  transactions: LastKnownTransaction[];
}

/** All the index stores itself. Inputs, outputs and fees need the node, which is what is down. */
export interface LastKnownTransaction {
  txid: string;
  /** Change to this address in satoshis, negative when it paid more than it received. */
  value: number;
  height: number;
  /** Block time in seconds. */
  time: number;
}

export type AddressView<T> =
  | { kind: 'live'; live: T }
  | { kind: 'last-known'; lastKnown: LastKnownAddress; error: unknown }
  | { kind: 'failed'; error: unknown };

/** The live read is asked again this often, more slowly the longer it stays down. */
export const LIVE_RETRY_MS: readonly number[] = [30_000, 60_000, 120_000];
const LAST_KNOWN_DEADLINE_MS = 15_000;
const PAGE = 10;

/**
 * The reasons that mean the live index cannot answer at all. Read from the raw
 * code: classifyAddressFailure() also turns `address-source-disagreement` into
 * "unavailable", and old data must not appear while two sources disagree.
 */
const INDEX_DOWN: ReadonlySet<string> = new Set(['upstream-unavailable', 'address-query-timeout', 'address-backend-syncing']);
export const canShowLastKnown = (error: unknown): boolean => INDEX_DOWN.has(addressErrorCode(error) ?? '');
/**
 * An error that says nothing about the address or its sources: the index asks
 * for a pause, the reader's own connection dropped, or a proxy failed without a
 * reason. During an outage it changes nothing that is already on screen.
 */
function saysNothing(error: unknown): boolean {
  const code = addressErrorCode(error);
  return code === 'address-backend-busy'
    || code === null && [0, 502, 503, 504].includes((error as { status?: number } | null)?.status ?? -1);
}

@Injectable({ providedIn: 'root' })
export class LastKnownAddressService {
  private basePath = '';

  constructor(private http: HttpClient, private stateService: StateService, @Inject(DOCUMENT) private document: Document) {
    this.stateService.networkChanged$.subscribe((network) => {
      this.basePath = network && network !== this.stateService.env.ROOT_NETWORK ? '/' + network : '';
    });
  }

  /**
   * One state for the page. `live$` is the page's own live read, with its own
   * deadline. It is subscribed again for every retry and must complete. The
   * first read may emit in steps, balance first. A retry counts only once it is
   * whole, or a half recovered index would flip the page to live and back.
   *
   * It completes on a live answer, and on a failure that old data must not
   * cover. While the index is down it stays open and keeps asking. Unsubscribe
   * when the address or the network changes.
   */
  view$<T>(address: string, live$: Observable<T>): Observable<AddressView<T>> {
    return defer(() => {
      const base = this.basePath;
      let shown: LastKnownAddress | null = null;
      const attempt = (round: number): Observable<AddressView<T>> => (round > 0 ? live$.pipe(takeLast(1)) : live$).pipe(
        map((live): AddressView<T> => ({ kind: 'live', live })),
        catchError((error: unknown): Observable<AddressView<T>> => {
          const down = canShowLastKnown(error);
          if (!this.stateService.isBrowser || !down && !(saysNothing(error) && round > 0)) {
            return of({ kind: 'failed', error });
          }
          const next$ = timer(LIVE_RETRY_MS[Math.min(round, LIVE_RETRY_MS.length - 1)]).pipe(
            switchMap(() => this.whenVisible$()), switchMap(() => attempt(round + 1)));
          // What is on screen stays as it is. Changing it would undo the reader's paging.
          if (shown || !down) { return next$; }
          return concat(this.read$(base, address).pipe(
            map((lastKnown): AddressView<T> => {
              shown = lastKnown;
              return { kind: 'last-known', lastKnown, error };
            }),
            catchError((): Observable<AddressView<T>> => of({ kind: 'failed', error })),
          ), next$);
        }),
      );
      return attempt(0);
    });
  }

  /** The next page of a last-known history. It must reach at least as far as the block already named. */
  older$(view: LastKnownAddress): Observable<LastKnownTransaction[]> {
    return defer(() => {
      const last = view.transactions[view.transactions.length - 1];
      if (!last) { return of([]); }
      return this.page$(this.basePath, view.address, last.txid).pipe(map(({ asOf, transactions }) => {
        const seen = new Set(view.transactions.map(tx => tx.txid));
        if (asOf.height < view.asOf.height || asOf.height === view.asOf.height && asOf.blockHash !== view.asOf.blockHash
          || transactions.some(tx => seen.has(tx.txid))) { throw refused(); }
        return transactions;
      }));
    });
  }

  /** A tab nobody looks at asks nothing, and asks once when the reader returns. */
  private whenVisible$(): Observable<unknown> {
    const visible = (): boolean => this.document.visibilityState !== 'hidden';
    return defer(() => visible() ? of(true) : fromEvent(this.document, 'visibilitychange').pipe(filter(visible), take(1)));
  }

  private read$(base: string, address: string): Observable<LastKnownAddress> {
    return forkJoin([this.get$(base, address, ''), this.page$(base, address)]).pipe(map(([body, page]) => {
      const summary = state(body, address);
      // Two reads, two proofs. Only the lower block is true of both.
      if (summary.asOf.height === page.asOf.height && summary.asOf.blockHash !== page.asOf.blockHash) { throw refused(); }
      const { asOf, behindKnownTip } = summary.asOf.height <= page.asOf.height ? summary : page;
      const { chain_stats, mempool_stats } = body as { chain_stats: unknown; mempool_stats: unknown };
      if (!isStats(chain_stats) || !isStats(mempool_stats)
        || chain_stats.funded_txo_sum < chain_stats.spent_txo_sum || chain_stats.funded_txo_count < chain_stats.spent_txo_count) { throw refused(); }
      return { address, asOf, behindKnownTip, spendable: false, chain_stats, mempool_stats, transactions: page.transactions };
    }));
  }

  private page$(base: string, address: string, after?: string): Observable<State & { transactions: LastKnownTransaction[] }> {
    return this.get$(base, address, '/txs', after).pipe(map((body) => {
      const transactions = (body as { transactions?: unknown } | null)?.transactions;
      if (!Array.isArray(transactions) || transactions.length > PAGE || !transactions.every(isTransaction)
        || new Set(transactions.map(tx => tx.txid)).size !== transactions.length) { throw refused(); }
      return { ...state(body, address), transactions };
    }));
  }

  private get$(base: string, address: string, path: string, after?: string): Observable<unknown> {
    const params = after ? new HttpParams().set('after_txid', after) : new HttpParams();
    // /api/v1 always reaches the backend. /api can go to an Esplora, which does not have these routes.
    return this.http.get<unknown>(`${base}/api/v1/address/${encodeURIComponent(address)}/last-known${path}`, { params })
      .pipe(timeout({ first: LAST_KNOWN_DEADLINE_MS }));
  }
}

type State = Pick<LastKnownAddress, 'asOf' | 'behindKnownTip'>;
const refused = (): Error => new Error('Last known address answer is not usable');
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

/** An answer without its own limits, or about another address, is no answer. */
function state(body: unknown, address: string): State {
  const { asOf, behindKnownTip, ...rest } = (body ?? {}) as Record<string, any>;
  if (rest.address !== address || rest.spendable !== false || rest.unconfirmed !== 'partial' || !isCount(behindKnownTip)
    || typeof asOf?.heightAtomic !== 'string' || !/^(0|[1-9][0-9]{0,9})$/.test(asOf.heightAtomic)
    || !isHash(asOf.blockHash) || !isCount(asOf.blockTime) || asOf.blockTime === 0) { throw refused(); }
  return { asOf: { height: Number(asOf.heightAtomic), blockHash: asOf.blockHash, blockTime: asOf.blockTime }, behindKnownTip };
}

function isStats(value: unknown): value is ChainStats {
  return !!value && ['funded_txo_count', 'funded_txo_sum', 'spent_txo_count', 'spent_txo_sum', 'tx_count']
    .every(field => isCount((value as Record<string, unknown>)[field]));
}

function isTransaction(value: any): value is LastKnownTransaction {
  return isHash(value?.txid) && Number.isSafeInteger(value.value) && isCount(value.height) && isCount(value.time);
}
