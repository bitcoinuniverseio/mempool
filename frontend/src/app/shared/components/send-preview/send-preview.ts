import { decodeRawTransaction, serializeTransaction } from '@app/shared/transaction-codec.utils';

/** What a pasted text is, before anything is sent. */
export type SendDraft =
  | { readonly kind: 'empty' }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'unsigned'; readonly file: boolean }
  | { readonly kind: 'payment'; readonly payment: SendPayment };

export interface SendTarget {
  readonly sats: number;
  readonly address: string | null;
  /** Data kept on the chain, not money for someone. */
  readonly data: boolean;
}

export interface SendPayment {
  readonly coins: readonly { readonly txid: string; readonly vout: number }[];
  readonly targets: readonly SendTarget[];
  readonly total: number;
  readonly vsize: number;
  /** Coins with nothing on them. An open output needs no signature, so this alone does not make a payment unfinished. */
  readonly bare: number;
}

export interface SendFee { readonly sats: number; readonly rate: number; readonly high: boolean; }

/** Reads a signed payment on this device. Nothing here asks a server. */
export function readDraft(text: string, network: string): SendDraft {
  const raw = (text ?? '').trim();
  if (!raw) { return { kind: 'empty' }; }
  if (/^cHNid/.test(raw) || /^70736274ff/i.test(raw)) { return { kind: 'unsigned', file: true }; }
  if (!/^(?:[0-9a-f]{2})+$/i.test(raw)) { return { kind: 'unreadable' }; }
  try {
    const { tx } = decodeRawTransaction(raw, network);
    if (!tx.vout.length || tx.vout.some(out => !Number.isSafeInteger(out.value) || out.value < 0)) { return { kind: 'unreadable' }; }
    const bare = tx.vin.filter(coin => !coin.scriptsig && !coin.witness?.length).length;
    if (bare === tx.vin.length) { return { kind: 'unsigned', file: false }; }
    const targets = tx.vout.map(out => ({ sats: out.value, address: out.scriptpubkey_address || null, data: out.scriptpubkey_type === 'op_return' }));
    const vsize = Math.ceil((serializeTransaction(tx, false).length * 3 + raw.length / 2) / 4);
    return { kind: 'payment', payment: { coins: tx.vin.map(({ txid, vout }) => ({ txid, vout })), targets, total: targets.reduce((sum, t) => sum + t.sats, 0), vsize, bare } };
  } catch {
    return { kind: 'unreadable' };
  }
}

/** True when the server looked and did not find a coin. A failed or odd answer says nothing about the coins. */
export const coinMissing = (payment: SendPayment, found: unknown): boolean =>
  Array.isArray(found) && found.length === payment.coins.length && found.some(coin => coin === null);

/** The fee, only when every coin was found. A missing coin gives no fee, never a wrong one. */
export function feeOf(payment: SendPayment, found: unknown): SendFee | null {
  if (!Array.isArray(found) || found.length !== payment.coins.length) { return null; }
  const values = found.map(coin => coin?.prevout?.value);
  if (!values.every(value => Number.isSafeInteger(value) && value >= 0)) { return null; }
  const sats = values.reduce((sum: number, value: number) => sum + value, 0) - payment.total;
  if (!Number.isSafeInteger(sats) || sats < 0) { return null; }
  // More than a twentieth of the money is worth a second look. Tiny payments always pay a large share.
  return { sats, rate: Math.round(sats / payment.vsize * 10) / 10, high: sats > 2000 && sats * 20 > payment.total };
}

/** 5000000 reads as 0.05. The digits are cut from the whole number, so none is rounded. */
export function asCoins(sats: number): string {
  const digits = String(sats).padStart(9, '0');
  const rest = digits.slice(-8).replace(/0+$/, '');
  return digits.slice(0, -8).replace(/\B(?=(\d{3})+$)/g, ',') + (rest ? '.' + rest : '');
}
