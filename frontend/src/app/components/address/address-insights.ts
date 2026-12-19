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
  readonly icon: 'hold' | 'empty' | 'pending' | 'clock' | 'reuse';
  readonly tone: InsightTone;
  readonly text: string;
}

function ago(seconds: number): string {
  const minutes = Math.max(0, Math.floor(seconds / 60));
  if (minutes < 60) return minutes <= 1 ? 'just now' : `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 60) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 24) return `${months} months ago`;
  return `${Math.floor(days / 365)} years ago`;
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
    out.push({ icon: 'pending', tone: 'pending', text: mempool.tx_count === 1 ? 'Payment on the way' : `${mempool.tx_count} payments on the way` });
  }
  if (chain.funded_txo_count > 0 && chain.spent_txo_count === 0) {
    out.push({ icon: 'hold', tone: 'good', text: 'Never spent' });
  } else if (chain.tx_count > 0 && balance === 0) {
    out.push({ icon: 'empty', tone: 'info', text: 'Empty now' });
  }
  if (lastActivity) {
    out.push({ icon: 'clock', tone: 'info', text: `Last active ${ago(nowSeconds - lastActivity)}` });
  }
  if (chain.funded_txo_count >= 20) {
    out.push({ icon: 'reuse', tone: 'info', text: `Paid ${chain.funded_txo_count.toLocaleString('en-US')} times` });
  }
  return out.slice(0, 3);
}
