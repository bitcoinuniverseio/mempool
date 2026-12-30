import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { EMPTY, Observable, Subscription, combineLatest, defer, of } from 'rxjs';
import { catchError, expand, startWith, switchMap } from 'rxjs/operators';
import { Transaction } from '@interfaces/electrs.interface';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { PriceService } from '@app/services/price.service';
import { StateService } from '@app/services/state.service';
import { SharedModule } from '@app/shared/shared.module';
import { addressReadDeadline, retryOnceIfBusy } from '@app/shared/address-read-deadline';
import { TradeRow, YearTotals, rateOf, tradeRow, tradesCsv, valueOf, yearTotals } from './address-trades';

/**
 * What an address bought and sold, on any market, read from its payments.
 * Older payments are read one page after another, and the card always says how
 * many it has read: a search that stopped early is never shown as finished.
 */
@Component({
  selector: 'app-universe-address-trades',
  standalone: true,
  imports: [CommonModule, RouterModule, SharedModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './address-trades.component.html',
  styleUrls: ['./address-trades.component.scss'],
})
export class AddressTradesComponent implements OnChanges, OnDestroy {
  @Input() address = '';
  /** The payments the page has already loaded, newest first. */
  @Input() transactions: Transaction[] | null = null;
  @Input() total = 0;
  @Input() txBase = '/tx';

  rows: TradeRow[] = [];
  years: YearTotals[] = [];
  currency = 'USD';
  reading = false;
  failed = false;
  finished = false;
  shown = 25;
  /** Prices have answered: only then can one be missing. */
  priced = false;

  private found = new Map<string, TradeRow | null>();
  private last = '';
  private rates = new Map<number, number | null>();
  private page?: Subscription;
  private prices?: Subscription;

  constructor(
    private electrs: ElectrsApiService,
    private priceService: PriceService,
    private state: StateService,
    private changes: ChangeDetectorRef,
  ) {}

  get read(): number { return this.found.size; }
  /** Confirmed trades only: a waiting one has no date yet. */
  get saved(): number { return this.rows.filter(row => row.time !== null).length; }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.address) {
      this.stop();
      this.found = new Map(); this.last = ''; this.finished = false; this.failed = false; this.shown = 25; this.rows = [];
    }
    this.add(this.transactions || []);
  }

  ngOnDestroy(): void { this.page?.unsubscribe(); this.prices?.unsubscribe(); }

  /** Reads page after page until the history ends, a page fails, or the reader stops it. */
  start(): void {
    if (this.reading || this.finished || !this.address) {return;}
    this.reading = true;
    this.failed = false;
    const read = (): Observable<Transaction[]> => this.electrs.getAddressTransactions$(this.address, this.last || undefined).pipe(retryOnceIfBusy(), addressReadDeadline());
    this.page = defer(read).pipe(expand((page) => this.keep(page || []) ? read() : EMPTY)).subscribe({
      error: () => { this.reading = false; this.failed = true; this.changes.markForCheck(); },
    });
  }

  stop(): void {
    this.page?.unsubscribe();
    this.reading = false;
  }

  /** Adds a page and says whether there is more to read. */
  private keep(page: readonly Transaction[]): boolean {
    const from = this.last;
    this.add(page);
    // An empty page is the end, also when the address counts more payments than it lists.
    if (!page.length || this.last === from) {this.finished = true;}
    this.reading = !this.finished;
    this.changes.markForCheck();
    return this.reading;
  }

  private add(page: readonly Transaction[]): void {
    let changed = false;
    for (const tx of page) {
      const known = this.found.get(tx.txid);
      if (known === undefined || (known && known.time === null && tx.status?.confirmed)) {
        this.found.set(tx.txid, tradeRow(tx, this.address));
        changed = true;
      }
    }
    // The page's own list may grow while we read further: only ever move the bookmark on.
    const oldest = page[page.length - 1];
    if (oldest && (!this.last || this.reading)) {this.last = oldest.txid;}
    this.finished ||= this.total > 0 && this.read >= this.total;
    if (!changed && this.rows.length) {return;}
    this.rows = [...this.found.values()].filter((row): row is TradeRow => !!row)
      .sort((a, b) => (b.time ?? Number.MAX_SAFE_INTEGER) - (a.time ?? Number.MAX_SAFE_INTEGER));
    this.price();
  }

  /** The value on the day of each trade, in the reader's own currency. */
  private price(): void {
    this.years = yearTotals(this.rows, this.rates);
    const times = [...new Set(this.rows.map(row => row.time).filter((time): time is number => time !== null))];
    this.prices?.unsubscribe();
    if (!times.length) {return;}
    this.prices = this.state.fiatCurrency$.pipe(
      switchMap((currency) => combineLatest([
        of(currency),
        this.priceService.getPriceByBulk$(times, currency).pipe(catchError(() => of(null))),
        this.state.conversions$.pipe(startWith(null)),
      ])),
    ).subscribe(([currency, prices, live]) => {
      this.currency = currency;
      this.rates = new Map(times.map((time, i) => [time, prices?.length === times.length ? rateOf(prices[i], live, currency) : null]));
      this.years = yearTotals(this.rows, this.rates);
      this.priced = true;
      this.changes.markForCheck();
    });
  }

  value(row: TradeRow): number | null { return row.time === null ? null : valueOf(row.sats, this.rates.get(row.time)); }

  btc(sats: number): string { return (sats / 1e8).toLocaleString($localize.locale || 'en', { maximumFractionDigits: 8 }); }

  save(): void {
    const link = location.origin + this.txBase + '/';
    const url = URL.createObjectURL(new Blob([tradesCsv(this.rows, this.rates, this.currency, link)], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `trades-${this.address.slice(0, 8)}-${this.address.slice(-6)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  trackByTxid(_: number, row: TradeRow): string { return row.txid; }
}
