import { OutpointSafetyState } from '@app/universe/universe.types';

/** Every code the payment page can receive, in plain words. A code we don't know never reaches the screen. */
const WORDS: Readonly<Record<string, string>> = {
  confirmed: 'Confirmed', unconfirmed: 'Waiting to confirm', unknown: 'Not known',
  provisional: 'Not final yet', stale: 'Out of date', unavailable: 'Not known', unsupported: 'Not checked', conflicting: 'Sources disagree', verified_absent: 'Not here',
  inclusion: 'Status', reorg: 'Block', 'output-verdict': 'Token check', authority: 'Source', quantity: 'Amount', evidence: 'Proof',
  MATCHED: 'It matches', PENDING_CONFIRMATIONS: 'It matches, but needs more confirmations', UNVERIFIED_AUTHORITY: 'We can\'t tell yet', MISMATCH: 'It doesn\'t match',
  WRONG_DESTINATION: 'It went to a different address', WRONG_NETWORK: 'It is on a different network', MISSING_AUTHORITY: 'We can\'t tell yet', LATER_SPEND: 'It arrived and was spent later', NOT_FOUND_VERIFIED: 'It isn\'t in this payment',
  NETWORK_MISMATCH: 'It is on a different network.', UNRESOLVED_AUTHORITY: 'A source did not answer.', DUPLICATE_PAYMENT_TXID: 'You already counted this payment.', DUPLICATE_OUTPUTS: 'The same part appears twice.',
  WRONG_SAME_TICKER_ASSET: 'Same name, but a different token.', ADDRESS_NOT_FOUND: 'Your address isn\'t in this payment.', ASSET_NOT_FOUND: 'The token isn\'t at your address.',
  UNDERPAYMENT: 'Less than you asked for.', OVERPAYMENT: 'More than you asked for.', SPLIT_PAYMENT: 'It arrived in several parts.', INSUFFICIENT_CONFIRMATIONS: 'It needs more confirmations.', RBF_REPLACEMENT_RISK: 'The sender can still change it.',
  AMOUNT_REQUIRED: 'Add the amount you expect.',
  SAFE_LOCAL_CHECK: 'No problems found', HOLD_ASSET_AT_RISK: 'Stop: this would spend a token', ASSET_CHECK_INCOMPLETE: 'We can\'t check it for tokens yet', BLOCKED_MISSING_PREVOUTS: 'Some amounts are missing', FEE_LEAKAGE_WARNING: 'The fee looks too high', PARSE_ERROR: 'We can\'t read this transaction',
  MISSING_PREVOUT_VALUES: 'Some amounts are missing, so the fee is not known.', ASSET_INPUT_AT_RISK: 'It would spend a token.', UNVERIFIED_INPUT_OUTPOINT: 'We could not check one of its coins for tokens.', RUNESTONE_POINTER_RISK: 'Runes could go to the wrong place.', FEE_LEAKAGE_HIGH: 'The fee looks too high.', SAT_OFFSET_SHIFT_RISK: 'An inscription could move to a different address.', RBF_SIGNALING_ACTIVE: 'It can be changed until it confirms.',
  'pending-recheck': 'Waiting', matched: 'It matches', mismatch: 'It doesn\'t match', cancelled: 'Cancelled',
};

export function plain(code: string | null | undefined): string {
  return (code && Object.prototype.hasOwnProperty.call(WORDS, code) && WORDS[code]) || 'Not known';
}

/** The label for a token that is not proven. A token with no proof at all gets one too. */
export function doubt(state: string | null | undefined): string {
  return state === 'provisional' || state === 'stale' || state === 'conflicting' ? plain(state) : 'Not proven yet';
}

export function verdictWords(verdict: OutpointSafetyState, checkAvailable: boolean): string {
  switch (verdict) {
    case 'HOLD_CONFIRMED_ASSET': return 'Contains a token';
    case 'HOLD_PENDING_STRUCTURAL_ENVELOPE': return 'May contain a token';
    case 'SAFE_BTC_SPEND': return checkAvailable ? 'No tokens found' : 'Not available yet';
    default: return checkAvailable ? 'Not known yet' : 'Not available yet';
  }
}

/** A changed value: a code in words, a number as sent, anything else as unknown. */
export function changedValue(value: string, checkAvailable: boolean): string {
  if (/^(HOLD_|SAFE_|UNVERIFIED_LAG)/.test(value)) { return verdictWords(value as OutpointSafetyState, checkAvailable); }
  return /^\d+$/.test(value) ? grouped(value) : plain(value);
}

function grouped(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** An exact amount from its smallest unit, or null when it was not sent. */
export function exact(atomic: string | null | undefined, decimals: number): string | null {
  if (!atomic || !/^\d+$/.test(atomic)) { return null; }
  const digits = atomic.padStart(decimals + 1, '0');
  const cut = digits.length - decimals;
  const part = digits.slice(cut).replace(/0+$/, '');
  return grouped(digits.slice(0, cut).replace(/^0+(?=\d)/, '')) + (part ? '.' + part : '');
}

const COINS: Readonly<Record<string, string>> = { bitcoin: 'BTC', dogecoin: 'DOGE', zcash: 'ZEC' };
export function coins(atomic: string | null | undefined, chain: string): string | null {
  const amount = exact(atomic, 8);
  return amount === null ? null : `${amount} ${COINS[chain] ?? ''}`.trim();
}

const PROTOCOLS: Readonly<Record<string, readonly [string, string]>> = {
  runes: ['Runes', 'runes.png'], ordinals: ['Ordinals', 'ordinals.svg'], brc20: ['BRC-20', 'brc20.png'], alkanes: ['Alkanes', 'alkanes.png'], atomicals: ['Atomicals', 'atomicals.jpg'],
  stamps: ['Stamps', 'stamps.jpg'], src20: ['SRC-20', 'src20.png'], tap: ['TAP', 'tap.png'], cat20: ['CAT-20', 'cat20.svg'], bitmap: ['Bitmap', 'bitmap.png'],
  doginals: ['Doginals', 'doginals.svg'], drc20: ['DRC-20', 'drc20.svg'], zerdinals: ['Zerdinals', 'zerdinals.svg'], zrc20: ['ZRC-20', 'zrc20.svg'], zrunes: ['Zrunes', 'zrunes.svg'],
};
export function protocol(id: string): { readonly name: string; readonly logo: string | null } {
  const known = PROTOCOLS[id.toLowerCase().replace(/[^a-z0-9]/g, '')];
  return known ? { name: known[0], logo: '/resources/universe/protocols/' + known[1] } : { name: id, logo: null };
}
