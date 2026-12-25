import {
  addressErrorMessage,
  addressErrorStatus,
  classifyAddressError,
  type AddressErrorCode,
} from '../api/bitcoin/address-errors';

/**
 * The failure this replaces: the address family reported what went wrong only
 * through an HTTP status, and the page read that status as a diagnosis. It
 * treated 405, 413 and 504 as one condition and told all three of them "there
 * are too many transactions on this address". Exactly one of the three is
 * about the address.
 *
 * So the tests below are about keeping those meanings apart, and in particular
 * about never letting a failure of ours be described as a property of somebody
 * else's address.
 */

describe('address error classification', () => {
  it('reports guarded native address source disagreement precisely', () => {
    expect(classifyAddressError({ code: 'EADDRESSSOURCE' })).toBe('address-source-disagreement');
    expect(addressErrorStatus('address-source-disagreement')).toBe(409);
  });
  it.each(['history transactions', 'unspent transaction outputs'])('classifies the proved Electrs %s capacity response in Error/string/object form', family => {
    const message = `Too many ${family} (>500). Contact support to raise limits.`;
    for (const error of [new Error(message), message, { code: -32603, message }]) {
      expect(classifyAddressError(error)).toBe('address-history-too-large');
      expect(addressErrorStatus(classifyAddressError(error))).toBe(413);
    }
  });
  it('does not turn generic internal RPC errors, malformed limit text or unrelated messages into capacity claims', () => {
    for (const error of [{ code: -32603, message: 'Internal error' }, { code: -32603 },
      { message: 'Too many history transactions (>0). Contact support to raise limits.' },
      { message: 'Unrelated failure: Too many history transactions (>500).' }]) {
      expect(classifyAddressError(error)).toBe('upstream-unavailable');
    }
  });
  it('classifies the observed Esplora UTXO cap without labeling the node offline', () => {
    const error = {response:{status:400,data:'Too many unspent transaction outputs (>500). Contact support to raise limits.'}};
    expect(classifyAddressError(error)).toBe('address-history-too-large');
    expect(classifyAddressError({response:{status:400,data:'Malformed request'}})).toBe('upstream-unavailable');
  });
  it('names an oversized history as an oversized history', () => {
    // Electrum servers refuse a history past their limit with this wording,
    // and the confirmed-status variant is the same refusal on another call.
    expect(classifyAddressError(new Error('history too long'))).toBe('address-history-too-large');
    expect(classifyAddressError(new Error('cannot determine confirmed status'))).toBe('address-history-too-large');
  });

  it('names a timeout as a timeout and never as an oversized history', () => {
    const timedOut = Object.assign(new Error('timeout of 10000ms exceeded'), { code: 'ECONNABORTED' });
    expect(classifyAddressError(timedOut)).toBe('address-query-timeout');
    expect(classifyAddressError(Object.assign(new Error('x'), { code: 'ETIMEDOUT' }))).toBe('address-query-timeout');
  });

  it('names a history the index is still reading as a timeout, and other refusals of the index as before', () => {
    const data = 'The address history is still being read (done up to block 700000). Try again.';
    for (const status of [503, 504]) {
      const reason = classifyAddressError({ message: `Request failed with status code ${status}`, code: 'ERR_BAD_RESPONSE', response: { status, data } });
      expect(reason).toBe('address-query-timeout'); expect(addressErrorStatus(reason)).toBe(504);
    }
    expect(classifyAddressError({ response: { status: 503, data: 'busy' } })).toBe('upstream-unavailable');
    expect(classifyAddressError({ response: { status: 500, data } })).toBe('upstream-unavailable');
  });
  it('names an index that is not listening as unreachable, not as an oversized history', () => {
    for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EHOSTUNREACH']) {
      expect(classifyAddressError(Object.assign(new Error('connect'), { code }))).toBe('upstream-unavailable');
    }
  });

  it('names a bad address as a bad address', () => {
    expect(classifyAddressError(new Error('Invalid Bitcoin address'))).toBe('invalid-address');
  });

  it('falls back to unreachable rather than inventing a reason it did not observe', () => {
    expect(classifyAddressError(new Error('something unexpected'))).toBe('upstream-unavailable');
    expect(classifyAddressError(null)).toBe('upstream-unavailable');
    expect(classifyAddressError({})).toBe('upstream-unavailable');
  });
});

describe('address error transport', () => {
  const codes: AddressErrorCode[] = [
    'address-backend-unavailable',
    'address-backend-syncing',
    'address-history-too-large',
    'address-query-timeout',
    'invalid-address',
    'address-source-disagreement',
    'upstream-unavailable',
  ];

  it('gives every reason a status and a sentence', () => {
    for (const code of codes) {
      expect(Number.isInteger(addressErrorStatus(code))).toBe(true);
      expect(addressErrorMessage(code).length).toBeGreaterThan(0);
    }
  });

  it('carries a missing index as a temporary server state rather than a method problem', () => {
    // It used to answer 405, which says the method is not allowed on a path
    // that answers GET perfectly well everywhere else. A cache reading only the
    // number should treat this as "not now", not as "never".
    expect(addressErrorStatus('address-backend-unavailable')).toBe(503);
    expect(addressErrorStatus('address-backend-syncing')).toBe(503);
  });

  it('keeps the oversized history on the one status that means it', () => {
    expect(addressErrorStatus('address-history-too-large')).toBe(413);
  });

  it('never describes one of our own failures as a property of the address', () => {
    for (const code of ['address-backend-unavailable', 'address-backend-syncing', 'address-query-timeout', 'upstream-unavailable'] as const) {
      expect(addressErrorMessage(code)).not.toMatch(/too many transactions/i);
    }
  });
});
