import { Transaction } from '@interfaces/electrs.interface';
import { saleThatMoved } from './sale-receipt';

/** One exact sat: an output and the position inside it. */
export interface Place {
  readonly txid: string;
  readonly vout: number;
  readonly offset: number;
}

/** One time the inscription changed hands. */
export interface OwnerChange {
  readonly txid: string;
  /** Seconds, or null while the transaction waits for a block. */
  readonly time: number | null;
  readonly from: string;
  readonly to: string;
  /** What the seller signed for, or null when no signature names a price. */
  readonly priceSats: number | null;
}

export type HistoryEnd = 'created' | 'mined' | 'unreadable';

export interface HistoryStep {
  readonly change: OwnerChange | null;
  /** Where the sat was before this transaction, or null at the end of the trail. */
  readonly before: Place | null;
  readonly end: HistoryEnd | null;
}

/**
 * Where a sat came from. Sats leave a transaction in the order they entered it,
 * so its position among the outputs is also its position among the inputs.
 */
export function placeBefore(tx: Transaction, vout: number, offset: number): (Place & { readonly address: string }) | null {
  const out = tx.vout?.[vout];
  if (!out || !Number.isSafeInteger(offset) || offset < 0 || offset >= out.value) {return null;}
  let position = offset;
  for (let i = 0; i < vout; i++) {
    if (!Number.isSafeInteger(tx.vout[i].value)) {return null;}
    position += tx.vout[i].value;
  }
  for (const vin of tx.vin || []) {
    const value = vin.prevout?.value;
    if (!Number.isSafeInteger(value)) {return null;}
    if (position < value) {return { txid: vin.txid, vout: vin.vout, offset: position, address: vin.prevout.scriptpubkey_address || '' };}
    position -= value;
  }
  return null;
}

/** Reads one transaction of the trail. `createdIn` is the transaction that made the inscription. */
export function historyStep(tx: Transaction, place: Place, createdIn: string): HistoryStep {
  if (tx.txid !== place.txid) {return { change: null, before: null, end: 'unreadable' };}
  if (tx.txid === createdIn) {return { change: null, before: null, end: 'created' };}
  // Sats paid as a fee reach the miner's payment, which does not say where they came from.
  if (tx.vin?.[0]?.is_coinbase) {return { change: null, before: null, end: 'mined' };}
  const before = placeBefore(tx, place.vout, place.offset);
  if (!before) {return { change: null, before: null, end: 'unreadable' };}
  const to = tx.vout[place.vout].scriptpubkey_address || '';
  const { address: from, ...previous } = before;
  const sale = saleThatMoved(tx, place.vout, place.offset);
  // An owner tidying their own wallet is not a new owner.
  const change = sale || from !== to ? { txid: tx.txid, time: tx.status?.block_time || null, from, to, priceSats: sale?.priceSats ?? null } : null;
  return { change, before: previous, end: null };
}
