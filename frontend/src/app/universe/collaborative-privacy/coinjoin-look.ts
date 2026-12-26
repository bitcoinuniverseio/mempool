/** What a payment needs to say here, as our own node returns it. */
export interface PaymentCoins {
  readonly vin: readonly { readonly prevout?: { readonly scriptpubkey?: string } | null }[];
  readonly vout: readonly { readonly value?: number }[];
}
export interface EqualCoins { readonly value: number; readonly count: number }
export interface CoinjoinLook {
  readonly mixed: 'likely' | 'maybe' | 'no';
  /** Coins of exactly the same size, the biggest crowd first. */
  readonly groups: readonly EqualCoins[];
  /** Coins whose size nobody shares. */
  readonly alone: number;
}

/** Smaller coins carry tokens and art, which are often equal without any mix. */
const SMALLEST = 5_000;

/**
 * Whether a payment looks like several people mixing their coins.
 *
 * A mix pays out coins of exactly the same size, and at least as many different
 * addresses put money in as there are equal coins. One person splitting money
 * has the equal coins but not the many payers. This is a look, not a proof:
 * three or four equal coins also happen by chance, so they are only a maybe.
 */
export function lookForCoinjoin(payment: PaymentCoins): CoinjoinLook {
  const sizes = new Map<number, number>();
  for (const { value } of payment.vout) {
    if (typeof value === 'number' && value >= SMALLEST) { sizes.set(value, (sizes.get(value) ?? 0) + 1); }
  }
  const all = [...sizes].map(([value, count]) => ({ value, count }));
  const groups = all.filter(group => group.count > 1).sort((a, b) => b.count - a.count || b.value - a.value);
  const payers = new Set(payment.vin.map(input => input.prevout?.scriptpubkey).filter(Boolean)).size;
  const crowd = groups[0]?.count ?? 0;
  const mixed = crowd < 3 || payers < crowd ? 'no' : crowd < 5 ? 'maybe' : 'likely';
  return { mixed, groups, alone: all.length - groups.length };
}

/** The payment ID in an ID or in a link to one. */
export function readTxid(text: string): string | null {
  return /(?:^|[^0-9a-f])([0-9a-f]{64})(?![0-9a-f])/i.exec(text.trim())?.[1].toLowerCase() ?? null;
}
