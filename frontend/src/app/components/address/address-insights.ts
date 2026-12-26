import { agoText, justNow } from '@app/universe/time-ago';

/**
 * A few plain facts about an address, worked out from its numbers so a
 * visitor sees what matters without reading the tables. Deterministic: the
 * same numbers always give the same words.
 */
export interface InsightStats {
  readonly tx_count: number;
  readonly funded_txo_count: number;
  readonly funded_txo_sum: number;
  readonly spent_txo_count: number;
  readonly spent_txo_sum: number;
}

export type InsightTone = 'good' | 'info' | 'pending';
export interface AddressInsight {
  readonly icon: 'hold' | 'empty' | 'pending' | 'clock';
  readonly tone: InsightTone;
  readonly text: string;
}

function ago(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) return minutes <= 1 ? justNow() : agoText(minutes, 'min');
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return agoText(hours, 'h');
  const days = Math.floor(hours / 24);
  if (days < 60) return agoText(days, 'days');
  const months = Math.floor(days / 30);
  if (months < 24) return agoText(months, 'months');
  return agoText(Math.floor(days / 365), 'years');
}

export function addressInsights(
  chain: InsightStats | null | undefined,
  mempool: InsightStats | null | undefined,
  lastActivity: number | null,
  nowSeconds: number,
): AddressInsight[] {
  if (!chain) return [];
  const out: AddressInsight[] = [];
  const balance = chain.funded_txo_sum - chain.spent_txo_sum;
  if (mempool && mempool.tx_count > 0) {
    out.push({ icon: 'pending', tone: 'pending', text: mempool.tx_count === 1 ? $localize`:@@address.insight.one-coming:Payment on the way` : $localize`:@@address.insight.many-coming:${mempool.tx_count}:COUNT: payments on the way` });
  }
  if (chain.funded_txo_count > 0 && chain.spent_txo_count === 0) {
    out.push({ icon: 'hold', tone: 'good', text: $localize`:@@address.insight.never-spent:Never spent` });
  } else if (chain.tx_count > 0 && balance === 0) {
    out.push({ icon: 'empty', tone: 'info', text: $localize`:@@address.insight.empty:Empty now` });
  }
  if (lastActivity) {
    out.push({ icon: 'clock', tone: 'info', text: $localize`:@@address.insight.last-active:Last active ${ago(nowSeconds - lastActivity)}:AGO:` });
  }
  return out.slice(0, 3);
}
