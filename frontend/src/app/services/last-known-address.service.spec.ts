import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Observable, ReplaySubject, concat, defer, of, throwError } from 'rxjs';
import { classifyAddressFailure } from '@app/shared/address-error';
import { AddressView, LIVE_RETRY_MS, LastKnownAddress, LastKnownAddressService, canShowLastKnown } from './last-known-address.service';

const ADDRESS = 'bc1qowned';
const hash = (digit: string): string => digit.repeat(64);
const failure = (code: string, status = 502): unknown => ({ status, error: { code } });
const DOWN = failure('upstream-unavailable');
const labels = (height = 100, blockHash = hash('a')) => ({
  address: ADDRESS, asOf: { heightAtomic: String(height), blockHash, blockTime: 1_798_000_000 },
  knownTip: { heightAtomic: '102', blockHash: hash('b') }, behindKnownTip: 102 - height, unconfirmed: 'partial', spendable: false,
});
const stats = { funded_txo_count: 1, funded_txo_sum: 1000, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 1 };
const tx = (txid: string, height?: number) => ({ txid, vin: [], vout: [], status: height === undefined
  ? { confirmed: false } : { confirmed: true, block_height: height, block_hash: hash('a') } });

let summary: any, page: any, live: () => Observable<string>, http: { get: ReturnType<typeof vi.fn> }, network: ReplaySubject<string>;
let tab: EventTarget & { visibilityState: string };
beforeEach(() => {
  vi.useFakeTimers();
  summary = { ...labels(), chain_stats: stats, mempool_stats: stats };
  page = { ...labels(), transactions: [tx(hash('1')), tx(hash('2'), 99)] };
  live = () => throwError(() => DOWN);
  network = new ReplaySubject<string>(1);
  tab = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  http = { get: vi.fn((url: string) => defer(() => {
    const body = url.endsWith('/txs') ? page : summary;
    return body instanceof Observable ? body : of(body);
  })) };
});
afterEach(() => vi.useRealTimers());
const service = (isBrowser = true) => new LastKnownAddressService(http as any, { isBrowser, env: { ROOT_NETWORK: 'mainnet' }, networkChanged$: network } as any, tab as any);
function watch(selected = service()) {
  const seen: AddressView<string>[] = [], asked = vi.fn(), done = vi.fn();
  const subscription = selected.view$(ADDRESS, defer(() => { asked(); return live(); })).subscribe({ next: value => seen.push(value), complete: done });
  return { seen, asked, done, subscription, kinds: () => seen.map(value => value.kind) };
}
const lastKnown = (view: AddressView<string>): LastKnownAddress => (view as { lastKnown: LastKnownAddress }).lastKnown;

describe('when old data may be shown', () => {
  it('gives the live answer without asking for anything older', () => {
    live = () => of('live');
    const page = watch();
    expect(page.seen).toEqual([{ kind: 'live', live: 'live' }]);
    expect(page.done).toHaveBeenCalled(); expect(http.get).not.toHaveBeenCalled();
  });
  it.each(['upstream-unavailable', 'address-query-timeout', 'address-backend-syncing'])('shows it when the live read fails with %s', code => {
    live = () => throwError(() => failure(code));
    expect(watch().kinds()).toEqual(['last-known']);
  });
  it('never shows it while two sources disagree, although the page classes that as unavailable', () => {
    const disagreement = failure('address-source-disagreement', 409);
    expect(classifyAddressFailure(disagreement)).toBe(classifyAddressFailure(DOWN));
    expect(canShowLastKnown(disagreement)).toBe(false);
    live = () => throwError(() => disagreement);
    const page = watch();
    expect(page.seen).toEqual([{ kind: 'failed', error: disagreement }]);
    expect(page.done).toHaveBeenCalled(); expect(http.get).not.toHaveBeenCalled();
  });
  it.each([
    failure('address-backend-busy', 429), failure('address-history-too-large', 413), failure('invalid-address', 400),
    failure('address-backend-unavailable', 503), { status: 502, error: '<html>' }, { status: 0 },
  ])('keeps the original error otherwise (%#)', error => {
    live = () => throwError(() => error);
    expect(watch().seen).toEqual([{ kind: 'failed', error }]);
    expect(http.get).not.toHaveBeenCalled();
  });
});

describe('what it accepts', () => {
  it('passes on the block, the distance and the original error', () => {
    const { seen } = watch();
    expect(seen[0]).toMatchObject({ error: DOWN, lastKnown: { address: ADDRESS, asOf: { height: 100, blockHash: hash('a'), blockTime: 1_798_000_000 }, behindKnownTip: 2, spendable: false } });
    expect(lastKnown(seen[0]).transactions).toHaveLength(2);
  });
  it('names the lower block when the two reads were proven at different ones', () => {
    page = { ...labels(99, hash('c')), transactions: [] };
    expect(lastKnown(watch().seen[0])).toMatchObject({ asOf: { height: 99, blockHash: hash('c') }, behindKnownTip: 3 });
  });
  it.each<[string, () => void]>([
    ['no block', () => { delete summary.asOf; }],
    ['no block on the history', () => { delete page.asOf; }],
    ['another address', () => { summary.address = 'bc1qother'; }],
    ['history of another address', () => { page.address = 'bc1qother'; }],
    ['spendable true', () => { summary.spendable = true; }],
    ['spendable missing', () => { delete page.spendable; }],
    ['unconfirmed not marked partial', () => { page.unconfirmed = 'complete'; }],
    ['two different blocks at one height', () => { page.asOf.blockHash = hash('c'); }],
    ['inexact balances', () => { summary.chain_stats = { ...stats, funded_txo_sum: '1000' }; }],
    ['more spent than received', () => { summary.chain_stats = { ...stats, spent_txo_sum: 2000 }; }],
    ['a repeated transaction', () => { page.transactions = [tx(hash('2'), 99), tx(hash('2'), 99)]; }],
    ['a confirmed row without its block', () => { page.transactions = [{ ...tx(hash('2')), status: { confirmed: true } }]; }],
    ['a failed read', () => { page = throwError(() => failure('address-backend-syncing')); }],
  ])('refuses %s and keeps the original error', (_name, arrange) => {
    arrange();
    expect(watch().seen).toEqual([{ kind: 'failed', error: DOWN }]);
  });
  it('gives up on a last-known read that never ends', () => {
    page = new Observable(() => undefined);
    const { seen } = watch();
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(15_000);
    expect(seen).toEqual([{ kind: 'failed', error: DOWN }]);
  });
});

describe('going back to live', () => {
  it('asks less often as the outage lasts, leaves the view alone, then replaces it once', () => {
    const page = watch();
    for (const [index, wait] of [...LIVE_RETRY_MS, LIVE_RETRY_MS[LIVE_RETRY_MS.length - 1]].entries()) {
      vi.advanceTimersByTime(wait - 1); expect(page.asked).toHaveBeenCalledTimes(index + 1);
      vi.advanceTimersByTime(1); expect(page.asked).toHaveBeenCalledTimes(index + 2);
    }
    expect(page.kinds()).toEqual(['last-known']); expect(http.get).toHaveBeenCalledTimes(2);
    live = () => of('live');
    vi.advanceTimersByTime(120_000);
    expect(page.kinds()).toEqual(['last-known', 'live']); expect(page.done).toHaveBeenCalled();
    vi.advanceTimersByTime(600_000); expect(page.asked).toHaveBeenCalledTimes(6);
  });
  it('keeps trying after a failed last-known read, and shows one when it arrives', () => {
    const good = page; page = throwError(() => failure('upstream-unavailable'));
    const view = watch();
    page = good; vi.advanceTimersByTime(LIVE_RETRY_MS[0]);
    expect(view.kinds()).toEqual(['failed', 'last-known']);
  });
  const silent: [string, unknown][] = [
    ['a busy index', failure('address-backend-busy', 429)], ['a dropped connection', { status: 0 }],
    ['a 502 without a reason', { status: 502, error: '<html>' }], ['a 503 without a reason', { status: 503 }], ['a 504 without a reason', { status: 504, error: null }],
  ];
  it.each(silent)('keeps the old view and keeps asking through %s', (_name, error) => {
    const view = watch();
    live = () => throwError(() => error);
    vi.advanceTimersByTime(LIVE_RETRY_MS[0] + LIVE_RETRY_MS[1]);
    expect(view.kinds()).toEqual(['last-known']); expect(view.asked).toHaveBeenCalledTimes(3); expect(view.done).not.toHaveBeenCalled();
    live = () => of('live'); vi.advanceTimersByTime(LIVE_RETRY_MS[2]);
    expect(view.kinds()).toEqual(['last-known', 'live']);
  });
  it.each(silent)('fails at once when the first load meets %s', (_name, error) => {
    live = () => throwError(() => error);
    const view = watch();
    expect(view.seen).toEqual([{ kind: 'failed', error }]); expect(view.done).toHaveBeenCalled(); expect(http.get).not.toHaveBeenCalled();
  });
  it.each([failure('address-source-disagreement', 409), failure('address-source-disagreement', 502), failure('invalid-address', 400), failure('address-history-too-large', 413), { status: 404 }])(
    'takes the old view away for a reason that is about the address or its sources (%#)', error => {
      const view = watch();
      live = () => throwError(() => error);
      vi.advanceTimersByTime(LIVE_RETRY_MS[0]);
      expect(view.seen[1]).toEqual({ kind: 'failed', error }); expect(view.done).toHaveBeenCalled();
      vi.advanceTimersByTime(600_000); expect(view.asked).toHaveBeenCalledTimes(2);
    });
  it('passes the balance on before the transactions, and drops both when the second read fails', () => {
    live = () => of('balance', 'balance and transactions');
    expect(watch().seen.map(value => (value as { live: string }).live)).toEqual(['balance', 'balance and transactions']);
    live = () => concat(of('balance'), throwError(() => DOWN));
    expect(watch().kinds()).toEqual(['live', 'last-known']);
  });
  it('does not flip to live and back while the index has only half recovered', () => {
    const view = watch();
    for (const error of [DOWN, { status: 0 }]) {
      live = () => concat(of('balance'), throwError(() => error));
      vi.advanceTimersByTime(LIVE_RETRY_MS[2]);
    }
    expect(view.kinds()).toEqual(['last-known']);
    live = () => of('balance', 'balance and transactions'); vi.advanceTimersByTime(LIVE_RETRY_MS[2]);
    expect(view.seen.slice(1)).toEqual([{ kind: 'live', live: 'balance and transactions' }]);
  });
  it('asks nothing in a hidden tab, and once when the reader returns', () => {
    const view = watch();
    tab.visibilityState = 'hidden'; vi.advanceTimersByTime(3_600_000);
    tab.dispatchEvent(new Event('visibilitychange')); expect(view.asked).toHaveBeenCalledTimes(1);
    tab.visibilityState = 'visible'; tab.dispatchEvent(new Event('visibilitychange')); tab.dispatchEvent(new Event('visibilitychange'));
    expect(view.asked).toHaveBeenCalledTimes(2);
  });
  it('stops asking when the reader leaves, and never starts on the server', () => {
    const view = watch(); view.subscription.unsubscribe();
    vi.advanceTimersByTime(600_000); expect(view.asked).toHaveBeenCalledTimes(1);
    const rendered = watch(service(false));
    expect(rendered.kinds()).toEqual(['failed']); expect(rendered.done).toHaveBeenCalled();
  });
});

describe('older pages', () => {
  const read = (selected: LastKnownAddressService, view: LastKnownAddress) => {
    let rows: unknown, error: unknown;
    selected.older$(view).subscribe({ next: value => { rows = value; }, error: value => { error = value; } });
    return { rows, error };
  };
  it('continues after the last row on the selected network', () => {
    network.next('testnet4');
    const selected = service(), view = lastKnown(watch(selected).seen[0]);
    page = { ...labels(101), transactions: [tx(hash('3'), 90)] };
    expect(read(selected, view).rows).toHaveLength(1);
    const [url, options] = http.get.mock.calls.at(-1)!;
    expect(url).toBe(`/testnet4/api/v1/address/${ADDRESS}/last-known/txs`);
    expect(options.params.get('after_txid')).toBe(hash('2'));
  });
  it.each<[string, () => unknown]>([
    ['reaches less far', () => ({ ...labels(99), transactions: [] })],
    ['is on another branch', () => ({ ...labels(100, hash('c')), transactions: [] })],
    ['repeats a row', () => ({ ...labels(), transactions: [tx(hash('2'), 99)] })],
  ])('refuses a page that %s', (_name, next) => {
    const selected = service(), view = lastKnown(watch(selected).seen[0]);
    page = next();
    expect(read(selected, view).error).toBeInstanceOf(Error);
  });
});
