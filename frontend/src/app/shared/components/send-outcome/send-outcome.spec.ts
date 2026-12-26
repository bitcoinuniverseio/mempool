import { afterEach, describe, expect, it, vi } from 'vitest';
import { sendOutcome } from './send-outcome';
import { forgetMemory, isUnclear, markSending, settleSending } from './unclear-sends';

const id = 'ab'.repeat(32), other = 'cd'.repeat(32);
const live = (code: unknown, call = 'sendrawtransaction') => JSON.stringify({ error: `${call} RPC error: ` + JSON.stringify({ code }) });
const said = (code: number, message: string) => JSON.stringify({ error: 'sendrawtransaction RPC error: ' + JSON.stringify({ code, message }) });

describe('sendOutcome', () => {
  it.each([-1, -2, -3, -4, -5, -8, -22, -26, -32602])('believes the node when it refuses with %i', code => {
    expect(sendOutcome({ status: 400, error: live(code) }, [id])).toMatchObject({ kind: 'refused', txids: [] });
  });
  it.each(['ERPC_TRANSPORT', 'ETIMEDOUT', 'ERPC_HTTP', 26, null, -28, -32603, -99])('never calls code %j a refusal', code => {
    expect(sendOutcome({ status: 400, error: live(code) }, [id])).toMatchObject({ kind: 'unknown', txids: [id] });
  });
  it.each([{ status: 0 }, { status: 500 }, { status: 502 }, { status: 503 }, { status: 504 }, { status: 404 }, { status: 405 }, { status: 400, error: '{"error":"Failed to send raw transaction"}' }, { message: 'lost' }, undefined])('is unsure without a verdict: %j', error => {
    expect(sendOutcome(error, [id])).toMatchObject({ kind: 'unknown', title: 'This may have been sent', txids: [id] });
  });
  it('never trusts a code outside a 400', () => { expect(sendOutcome({ status: 503, error: live(-26) }).kind).toBe('unknown'); });
  it('reads the new answers, as text or as an object', () => {
    const body = { error: 'No clear answer', outcome: 'unclear', txids: [other, 'javascript:alert(1)'] };
    for (const error of [body, JSON.stringify(body)]) { expect(sendOutcome({ status: 503, error }, [id])).toMatchObject({ kind: 'unknown', txids: [other] }); }
    expect(sendOutcome({ status: 503, error: { outcome: 'not-sent' } }, [id])).toMatchObject({ kind: 'not-sent', txids: [] });
  });
  it.each([403, 413, 429])('knows %i never reached a node', status => { expect(sendOutcome({ status }, [id]).kind).toBe('not-sent'); });
  it('knows a payment that already went through', () => {
    expect(sendOutcome({ status: 400, error: live(-27) }, [id])).toMatchObject({ kind: 'confirmed', txids: [id] });
    expect(sendOutcome({ status: 400, error: '{"error":"{\\"code\\":-26,\\"message\\":\\"txn-already-in-mempool\\"}"}' }, [id]).kind).toBe('waiting');
  });
  it.each([live(-25), said(-25, 'bad-txns-inputs-missingorspent')])('points to an earlier send when the coins are spent: %s', error => {
    const say = sendOutcome({ status: 400, error }, [id]);
    expect(say).toMatchObject({ kind: 'refused', txids: [id] }); expect(say.text).toContain('If you sent it before');
  });
  it('does not blame the coins when a limit was passed', () => {
    expect(sendOutcome({ status: 400, error: said(-25, 'Fee exceeds maximum configured by user') }, [id])).toMatchObject({ text: expect.stringContaining('far too high'), txids: [] });
  });
  it('explains a refusal in plain words', () => {
    expect(sendOutcome({ status: 400, error: '{\\"code\\":-26,\\"message\\":\\"min relay fee not met\\"}' }).text).toContain('fee is too low');
  });
});

describe('one payment, whichever page it was sent from', () => {
  const store = () => { const items = new Map<string, string>(); return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } }; };
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); forgetMemory(); });

  it('is known to a second tab, and settled there too', () => {
    vi.stubGlobal('localStorage', store());
    markSending('signet', ['0300']);
    forgetMemory();
    expect(isUnclear('signet', ['0300'])).toBe(true);
    settleSending('signet', ['0300']);
    forgetMemory();
    expect(isUnclear('signet', ['0300'])).toBe(false);
  });
  it('is forgotten after a day', () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', store());
    markSending('signet', ['0300']);
    vi.advanceTimersByTime(23 * 3600_000);
    expect(isUnclear('signet', ['0300'])).toBe(true);
    vi.advanceTimersByTime(2 * 3600_000);
    expect(isUnclear('signet', ['0300'])).toBe(false);
  });
  it('still holds in this tab when the browser refuses to store it', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    markSending('signet', ['0300']);
    expect(isUnclear('signet', ['0300'])).toBe(true);
  });
  it('knows mainnet with and without its name, and keeps networks apart', () => {
    markSending('', ['0200']);
    expect(isUnclear('mainnet', [' 0200 '])).toBe(true);
    expect(isUnclear('signet', ['0200'])).toBe(false);
    settleSending('mainnet', ['0200']);
    expect(isUnclear('', ['0200'])).toBe(false);
  });
});
