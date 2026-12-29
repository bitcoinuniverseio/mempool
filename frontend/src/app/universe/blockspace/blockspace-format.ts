/** What stands where a number is missing. Compare with this, never with the English word. */
export const UNKNOWN = $localize`:@@mempool.common.unknown:Unknown`;
export function blockspaceValue(value: unknown, unit = ''): string {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? String(Math.round(value * 10) / 10) + (unit ? ' ' + unit : '') : UNKNOWN;
}
export function blockspaceShare(part: unknown, total: unknown): string {
  return typeof part === 'number' && Number.isFinite(part) && part >= 0 && typeof total === 'number' && Number.isFinite(total) && total > 0 ? (part / total * 100).toFixed(1) + '%' : UNKNOWN;
}
export function blockspaceBtc(value: unknown): string {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? (value / 100000000).toFixed(8) + ' BTC' : UNKNOWN;
}
