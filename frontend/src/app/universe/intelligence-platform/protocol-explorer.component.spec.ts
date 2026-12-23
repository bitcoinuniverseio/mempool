import { describe, expect, it, vi } from 'vitest';
import { Observable, Subject } from 'rxjs';
import { ProtocolExplorerComponent } from './protocol-explorer.component';

function component(streams: Observable<unknown>[]) {
  const api = { decodeProtocolPayload$: vi.fn() };
  streams.forEach(stream => api.decodeProtocolPayload$.mockReturnValueOnce(stream));
  return { c: new ProtocolExplorerComponent(api as never, { markForCheck: vi.fn() } as never), api };
}
describe('protocol decoder request ownership', () => {
  it('clear cancels the old request and a new request alone can populate results', () => {
    const old = new Subject(), current = new Subject(); const { c, api } = component([old, current]);
    c.decodeInput = '6a'; c.decodePayload(); expect(old.observed).toBe(true);
    c.resetDecode(); expect(old.observed).toBe(false); expect(c.decoding).toBe(false);
    c.decodeInput = '6a5d'; c.decodePayload();
    old.next({ decoded: [{ protocol_name: 'stale' }] });
    expect(c.decodedResults).toEqual([]);
    current.next({ decoded: [{ protocol_name: 'current' }] });
    expect(c.decodedResults[0].protocol_name).toBe('current');
    expect(api.decodeProtocolPayload$).toHaveBeenNthCalledWith(2, '6a5d');
    c.ngOnDestroy();
  });
  it('sample and direct duplicate invocation do not overwrite active request input or create concurrency', () => {
    const active = new Subject(); const { c, api } = component([active]);
    c.decodeInput = 'abcd'; c.decodePayload(); c.loadSamplePayload(); c.decodePayload();
    expect(c.decodeInput).toBe('abcd'); expect(api.decodeProtocolPayload$).toHaveBeenCalledOnce();
    c.ngOnDestroy(); expect(active.observed).toBe(false);
    c.loadSamplePayload(); c.decodePayload(); expect(api.decodeProtocolPayload$).toHaveBeenCalledOnce();
  });
  it('a failed request allows retry while clear removes its failure', () => {
    const failed = new Subject(), retry = new Subject(); const { c, api } = component([failed, retry]);
    c.decodeInput = '6a'; c.decodePayload(); failed.error({ message: 'controlled failure' });
    expect(c.decodeError).toBe('Not available right now.'); expect(c.decoding).toBe(false);
    c.decodePayload(); expect(api.decodeProtocolPayload$).toHaveBeenCalledTimes(2);
    expect(c.decodeError).toBeNull(); c.resetDecode(); expect(retry.observed).toBe(false);
  });
});

describe('looking inside a transaction', () => {
  const id = 'ab'.repeat(32), hi = { vout: [{ scriptpubkey: '6a026869' }] };
  function page(available = true) {
    const tx = new Subject<any>(), art = new Subject<any>();
    const transactions = { getTransaction$: vi.fn(() => tx) }, arts = { available, tx$: vi.fn(() => art) };
    const c = new ProtocolExplorerComponent({ decodeProtocolPayload$: vi.fn() } as never, { markForCheck: vi.fn() } as never, transactions as never, arts as never);
    c.decodeInput = id; c.look(); return { c, tx, art, transactions };
  }
  it('shows the message at once and waits for the pictures', () => {
    const { c, tx, art } = page(); tx.next(hi);
    expect(c.findings[0].text).toBe('hi'); expect(c.decoding).toBe(true); expect(c.decoded).toBe(false);
    art.next({ txid: id, inscriptions: [{ id: id + 'i0', kind: 'image', type: 'image/png', size: 9 }], rune: null });
    expect(c.findings.map((f) => f.title)).toEqual(['Picture', 'Message']); expect(c.decoded).toBe(true); expect(c.partial).toBe(false);
  });
  it('never calls it just a payment when the pictures could not be read', () => {
    const { c, tx, art } = page(); art.next(null); tx.next({ vout: [] });
    expect(c.decoded).toBe(true); expect(c.partial).toBe(true);
    const other = page(false); other.tx.next({ vout: [] }); expect(other.c.partial).toBe(true);
  });
  it('tells an unknown ID from a failed read, and offers another try only for the second', () => {
    const missing = page(); missing.tx.error({ status: 404 }); expect(missing.c.decodeError).toBe('No transaction with this ID.'); expect(missing.c.canRetry).toBe(false);
    expect(missing.art.observed).toBe(false);
    const down = page(); down.tx.error({ status: 502 }); down.art.next(null); expect(down.c.decodeError).toBe('Not available right now.'); expect(down.c.canRetry).toBe(true); down.c.look(); expect(down.transactions.getTransaction$).toHaveBeenCalledTimes(2);
  });
  it('keeps a picture that arrived when the transaction itself could not be read', () => {
    const { c, tx, art } = page(); art.next({ txid: id, inscriptions: [{ id: id + 'i0', kind: 'image', type: 'image/png', size: 9 }], rune: null }); tx.error({ status: 502 });
    expect(c.findings.map((f) => f.title)).toEqual(['Picture']); expect(c.partial).toBe(true); expect(c.decodeError).toBeNull();
  });
  it('never calls it just a payment when only the transaction failed', () => {
    const { c, tx, art } = page(); art.next({ txid: id, inscriptions: [], rune: null }); tx.error({ status: 502 });
    expect(c.decoded).toBe(false); expect(c.decodeError).toBe('Not available right now.');
  });
  it('asks nothing for input that is not hex, and says so', () => {
    const { c, transactions } = page(); c.resetDecode(); c.decodeInput = 'hello'; c.look();
    expect(c.unreadable).toBe(true); expect(transactions.getTransaction$).toHaveBeenCalledTimes(1);
  });
  it('drops both reads when starting again', () => {
    const { c, tx, art } = page(); c.resetDecode(); expect(tx.observed).toBe(false); expect(art.observed).toBe(false); expect(c.findings).toEqual([]);
  });
});
