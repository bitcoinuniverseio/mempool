import { Transaction } from '@interfaces/electrs.interface';
import { Price } from '@app/services/price.service';
import { Trade, tradeAt } from '@app/universe/sale-receipt/sale-receipt';

export interface TradeRow extends Trade {
  readonly txid: string;
  /** Unix seconds; null while the transaction waits for a block. */
  readonly time: number | null;
  readonly height: number | null;
  /** The buyer pays it, so it is only a cost of a purchase. */
  readonly networkFee: number | null;
}

export interface YearTotals {
  readonly year: number;
  readonly bought: number;
  readonly sold: number;
  /** Null when a price is missing for any of the year's trades: half a sum is a wrong sum. */
  readonly boughtValue: number | null;
  readonly soldValue: number | null;
}

export function tradeRow(tx: Transaction, address: string): TradeRow | null {
  const trade = tradeAt(tx, address);
  return trade && {
    ...trade,
    txid: tx.txid,
    time: tx.status?.confirmed ? tx.status.block_time ?? null : null,
    height: tx.status?.confirmed ? tx.status.block_height ?? null : null,
    networkFee: trade.kind === 'bought' && Number.isSafeInteger(tx.fee) ? tx.fee : null,
  };
}

/** Bitcoin's price in this currency near the block, or null when we have none. */
export function rateOf(price: Price | undefined, live: Record<string, number> | null | undefined, currency: string): number | null {
  const good = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
  if (!price) {return good(live?.[currency]) ? live[currency] : null;}
  if (good(price.price?.[currency])) {return price.price[currency];}
  const converted = price.price?.USD * price.exchangeRates?.['USD' + currency];
  return good(converted) ? converted : null;
}

export const valueOf = (sats: number, rate: number | null | undefined): number | null => rate ? sats * rate / 1e8 : null;

/** Years follow UTC, like the dates in the list and in the file. */
export function yearTotals(rows: readonly TradeRow[], rates: ReadonlyMap<number, number | null>): YearTotals[] {
  const years = new Map<number, { bought: number; sold: number; boughtValue: number | null; soldValue: number | null }>();
  for (const { time, kind, sats } of rows) {
    if (time === null) {continue;}
    const year = new Date(time * 1000).getUTCFullYear();
    const sum = years.get(year) || { bought: 0, sold: 0, boughtValue: 0, soldValue: 0 };
    const value = valueOf(sats, rates.get(time)), key = kind === 'bought' ? 'boughtValue' : 'soldValue';
    sum[kind] += sats;
    sum[key] = value === null || sum[key] === null ? null : sum[key] + value;
    years.set(year, sum);
  }
  return [...years].map(([year, sum]) => ({ year, ...sum })).sort((a, b) => b.year - a.year);
}

/** One line per confirmed trade, oldest first, with plain numbers that every spreadsheet reads. */
export function tradesCsv(rows: readonly TradeRow[], rates: ReadonlyMap<number, number | null>, currency: string, txLink: string): string {
  const lines = rows.filter(row => row.time !== null).sort((a, b) => a.time - b.time).map(row => [
    new Date(row.time * 1000).toISOString().slice(0, 19).replace('T', ' '),
    row.kind,
    row.items,
    (row.sats / 1e8).toFixed(8),
    valueOf(row.sats, rates.get(row.time))?.toFixed(2) ?? '',
    row.networkFee === null ? '' : (row.networkFee / 1e8).toFixed(8),
    row.height ?? '',
    row.txid,
    txLink + row.txid,
  ].join(','));
  return [`Date (UTC),Type,Items,Price (BTC),Value (${currency}),Network fee (BTC),Block,Transaction,Link`, ...lines].join('\r\n') + '\r\n';
}
