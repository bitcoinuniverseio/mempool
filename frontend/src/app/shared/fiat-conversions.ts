/**
 * Metadata-aware Fiat conversion validation (EXP-WEB-106).
 *
 * The live WebSocket `conversions` payload carries numeric metadata fields
 * (`time`, `observedAt`, `ageSeconds`) alongside string state (`state: "disabled"`)
 * and negative sentinel values (`USD: -1`, `EUR: -1`, ...). Checking "any positive
 * numeric key" falsely enabled Fiat mode from `observedAt` / `ageSeconds`.
 *
 * A Fiat rate is valid ONLY when:
 * 1. The selected currency is a known supported fiat code (never metadata).
 * 2. The envelope state (when present) is enabled/ready/live (never disabled/stale/unavailable).
 * 3. `time` (when present) is a positive finite timestamp and `ageSeconds` (when present)
 *    is within the freshness ceiling.
 * 4. The envelope `network` (when present) matches the active network, and testnets
 *    without matching network pricing are rejected.
 * 5. The selected currency's value is a finite strictly positive number.
 */

export const SUPPORTED_FIAT_CURRENCIES = new Set<string>([
  'USD', 'EUR', 'GBP', 'CAD', 'CHF', 'AUD', 'JPY',
  'BGN', 'BRL', 'CNY', 'CZK', 'DKK', 'HKD', 'HRK', 'HUF',
  'IDR', 'ILS', 'INR', 'ISK', 'KRW', 'MXN', 'MYR', 'NOK',
  'NZD', 'PHP', 'PLN', 'RON', 'RUB', 'SEK', 'SGD', 'THB',
  'TRY', 'ZAR',
]);

const DISABLED_CONVERSION_STATES = new Set<string>([
  'disabled', 'stale', 'unavailable', 'error', 'off', 'unconfigured', 'degraded',
]);

/** Maximum tolerated age (24h) before an envelope is considered stale. */
export const MAX_CONVERSION_AGE_SECONDS = 86_400;

export type FiatConversionsEnvelope = Readonly<Record<string, unknown>>;

function normalizeNetworkName(network: string | null | undefined): string {
  const n = (network ?? '').trim().toLowerCase();
  if (!n || n === 'mainnet' || n === 'bitcoin') {return 'mainnet';}
  return n;
}

/**
 * Returns the validated positive finite exchange rate for `currency` on `activeNetwork`,
 * or `null` if conversions are disabled, stale, mismatched, or invalid.
 */
export function resolveValidFiatRate(
  conversions: FiatConversionsEnvelope | null | undefined,
  currency: string | null | undefined,
  activeNetwork?: string | null,
  options?: { requireFreshTimestamp?: boolean },
): number | null {
  if (!conversions || typeof conversions !== 'object') {return null;}

  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  if (!code || !SUPPORTED_FIAT_CURRENCIES.has(code)) {return null;}

  const rawState = conversions['state'];
  if (typeof rawState === 'string') {
    const normalizedState = rawState.trim().toLowerCase();
    if (DISABLED_CONVERSION_STATES.has(normalizedState)) {return null;}
  }

  const requireFreshTimestamp = options?.requireFreshTimestamp ?? true;
  const rawTime = conversions['time'];
  if (requireFreshTimestamp && rawTime !== undefined && rawTime !== null) {
    if (typeof rawTime !== 'number' || !Number.isFinite(rawTime) || rawTime <= 0) {
      return null;
    }
  }

  const rawAge = conversions['ageSeconds'];
  if (rawAge !== undefined && rawAge !== null) {
    if (typeof rawAge !== 'number' || !Number.isFinite(rawAge) || rawAge < 0 || rawAge > MAX_CONVERSION_AGE_SECONDS) {
      return null;
    }
  }

  const active = normalizeNetworkName(activeNetwork);
  const rawEnvelopeNet = conversions['network'];
  if (typeof rawEnvelopeNet === 'string' && rawEnvelopeNet.trim().length > 0) {
    const envNet = normalizeNetworkName(rawEnvelopeNet);
    if (envNet !== active) {return null;}
  } else if (active !== 'mainnet' && active !== 'liquid') {
    // Non-mainnet testnets (testnet, testnet4, signet, liquidtestnet) have no fiat value.
    return null;
  }

  const rate = conversions[code];
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    return null;
  }
  return rate;
}

export function hasValidFiatRate(
  conversions: FiatConversionsEnvelope | null | undefined,
  currency: string | null | undefined,
  activeNetwork?: string | null,
): boolean {
  return resolveValidFiatRate(conversions, currency, activeNetwork) !== null;
}
