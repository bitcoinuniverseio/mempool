import { Transaction, Vin } from '@interfaces/electrs.interface';
import { Sighash, processInputSignatures } from '@app/shared/transaction.utils';

/** One coin sold in a transaction, on terms its owner signed. */
export interface CoinSale {
  /** Position of the sold coin, and of the payment its signature names. */
  readonly index: number;
  readonly seller: string;
  /** Where the payment went. Often a payment address, not the one that held the coin. */
  readonly paidTo: string;
  readonly priceSats: number;
  /** Where the coin's own sats are now, when somebody else holds all of them. */
  readonly moved: { readonly vout: number; readonly offset: number; readonly value: number; readonly address: string } | null;
}

export interface SaleReceipt {
  readonly sales: readonly CoinSale[];
  readonly totalSats: number;
  /** Who received the coins, or who paid when only a token moved. */
  readonly buyer: string;
}

/**
 * True when the owner signed for this coin and one payment only, and left the
 * rest of the transaction open for a buyer to complete.
 */
function namesOnePayment(vin: Vin): boolean {
  const signatures = processInputSignatures(vin);
  return signatures.length > 0 && signatures.every(({ sighash }) => Sighash.isSingle(sighash) && Sighash.isACP(sighash));
}

/** Follows a coin's sats, which move first in, first out, to the one output that holds them all. */
function follow(tx: Transaction, start: number, value: number): { vout: number; offset: number } | null {
  let from = 0;
  for (let vout = 0; vout < tx.vout.length; vout++) {
    const to = from + tx.vout[vout].value;
    if (start >= from && start < to) {return start + value <= to ? { vout, offset: start - from } : null;}
    from = to;
  }
  return null;
}

/**
 * Reads a sale out of the transaction itself. A coin counts as sold when its
 * owner signed for one payment, that payment is worth more than the coin, and
 * somebody else funded it. Offers a seller accepted sign the whole transaction
 * and look like any payment, so they return null: nothing is guessed.
 */
export function saleReceiptOf(tx: Transaction | null | undefined): SaleReceipt | null {
  if (!tx?.vin || tx.vin.length < 2 || !tx.vout?.length) {return null;}
  // Without every amount, as on a confidential Liquid output, no coin can be followed.
  if (tx.vin.some(vin => !Number.isSafeInteger(vin.prevout?.value)) || tx.vout.some(out => !Number.isSafeInteger(out.value))) {return null;}

  const sales: CoinSale[] = [];
  let start = 0;
  tx.vin.forEach((vin, index) => {
    const coin = vin.prevout;
    const coinStart = start;
    start += coin.value;
    const payment = tx.vout[index];
    const seller = coin.scriptpubkey_address;
    const paidTo = payment?.scriptpubkey_address;
    if (!seller || !paidTo || payment.value <= coin.value || !namesOnePayment(vin)) {return;}
    const place = follow(tx, coinStart, coin.value);
    const address = place && tx.vout[place.vout].scriptpubkey_address;
    const moved = place && address && address !== seller && address !== paidTo ? { ...place, value: coin.value, address } : null;
    sales.push({ index, seller, paidTo, priceSats: payment.value, moved });
  });
  if (!sales.length) {return null;}

  const sold = new Set(sales.map(sale => sale.index));
  const selling = new Set(sales.flatMap(sale => [sale.seller, sale.paidTo]));
  const funded = new Map<string, number>();
  tx.vin.forEach(({ prevout }, index) => {
    const address = prevout.scriptpubkey_address;
    if (!sold.has(index) && address && !selling.has(address)) {
      funded.set(address, (funded.get(address) || 0) + prevout.value);
    }
  });
  if (!funded.size) {return null;}

  const receivers = new Set(sales.map(sale => sale.moved?.address || ''));
  const [receiver] = receivers;
  const [payer] = [...funded].reduce((most, next) => next[1] > most[1] ? next : most);
  return {
    sales,
    totalSats: sales.reduce((sum, sale) => sum + sale.priceSats, 0),
    buyer: receivers.size === 1 && receiver ? receiver : payer,
  };
}

/** The sale that put an asset where it is now, from its place inside an output of this transaction. */
export function saleThatMoved(tx: Transaction | null | undefined, vout: number, offset: number): CoinSale | null {
  return saleReceiptOf(tx)?.sales.find(({ moved }) =>
    !!moved && moved.vout === vout && offset >= moved.offset && offset < moved.offset + moved.value) || null;
}

export interface Trade {
  readonly kind: 'bought' | 'sold';
  readonly sats: number;
  /** How many coins changed hands. */
  readonly items: number;
}

/** What an address bought or sold here, or null when it did neither. */
export function tradeAt(tx: Transaction | null | undefined, address: string): Trade | null {
  const sales = (address && saleReceiptOf(tx)?.sales) || [];
  const total = (list: readonly CoinSale[]): number => list.reduce((sum, sale) => sum + sale.priceSats, 0);
  const sold = sales.filter(({ seller, paidTo }) => seller === address || paidTo === address);
  if (sold.length) {return { kind: 'sold', sats: total(sold), items: sold.length };}
  // Whoever funded the purchase paid for all of it, also when the coins went to another address.
  const paid = tx?.vin?.some(({ prevout }) => prevout?.scriptpubkey_address === address);
  const bought = paid ? sales : sales.filter(({ moved }) => moved?.address === address);
  return bought.length ? { kind: 'bought', sats: total(bought), items: bought.length } : null;
}
