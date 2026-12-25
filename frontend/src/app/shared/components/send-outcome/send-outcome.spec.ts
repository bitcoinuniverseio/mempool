import { describe, expect, it } from 'vitest';
import { sendOutcome } from './send-outcome';

const id = 'ab'.repeat(32), other = 'cd'.repeat(32);
const live = (code: unknown, call = 'sendrawtransaction') => JSON.stringify({ error: `${call} RPC error: ` + JSON.stringify({ code }) });

describe('sendOutcome', () => {
  it.each([-1, -2, -8, -22, -25, -26])('believes the node when it refuses with %i', code => {
    expect(sendOutcome({ status: 400, error: live(code) }, [id])).toMatchObject({ kind: 'refused', txids: [] });
  });
  it.each(['ERPC_TRANSPORT', 'ETIMEDOUT', 'ERPC_HTTP', 26, null])('never calls code %j a refusal', code => {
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
  it('explains a refusal in plain words', () => {
    expect(sendOutcome({ status: 400, error: '{\\"code\\":-26,\\"message\\":\\"min relay fee not met\\"}' }).text).toContain('fee is too low');
  });
});
