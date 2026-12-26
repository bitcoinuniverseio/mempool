const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * An amount short enough for a phone column: 21M rather than 21,000,000. Some
 * tokens are made with so many units that even this pushes the next column off
 * the screen. Those read "1,000,000T+"; the exact amount is on the token's page.
 */
export function shortAmount(display: string): string {
  const value = Number(display.replace(/,/g, ''));
  if (!Number.isFinite(value) || value < 1e6) { return display; }
  return value >= 1e18 ? '1,000,000T+' : compact.format(value);
}
