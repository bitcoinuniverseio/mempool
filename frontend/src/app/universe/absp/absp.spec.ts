import { describe, expect, it, vi } from 'vitest';
import { of, Subject, throwError } from 'rxjs';
import { ABSP_CHAIN, AbspEvent, amount, checkedEvidence, checkedToken, DBTC, DBTC_ADDRESS, DBTC_LAUNCH, DBTC_LAUNCH_RECEIPT, marketOf, percent, receiptTitle, referenceOf, searchedTo, shareOf, troubleOf, wordFor } from './absp';
import { AbspApiService } from './absp-api.service';
import { AbspListComponent } from './absp-list.component';
import { AbspTokenComponent } from './absp-token.component';
import { AbspReceiptComponent } from './absp-receipt.component';

const OTHER = '0x' + 'ab'.repeat(20), HASH = '0x' + 'cd'.repeat(32), LIVE = { state: 'live', verifiedAt: '2026-12-23T00:00:00.000Z', checkpoint: { heightAtomic: '140000000' } };
const token = (over: any = {}): any => ({ ...DBTC, id: `${ABSP_CHAIN}:${OTHER}`, chain: ABSP_CHAIN, address: OTHER, name: 'Other', symbol: 'DBTC', links: { core: `https://bitcoinuniverse.io/index/absp/${OTHER}` }, ...over });
const dbtc = (over: any = {}): any => ({ ...DBTC, chain: ABSP_CHAIN, ...over });
const event = (kind: string, logIndex = 0, amountAtomic: string | null = '1'): AbspEvent => ({ kind, logIndex, amountAtomic, transactionHash: HASH, blockHeightAtomic: '139887955', from: OTHER, to: OTHER });
const code = (error: string): any => ({ status: 503, error: { error } });
const params = (values: Record<string, string>): any => ({ paramMap: of({ get: (key: string) => values[key] ?? null }) });
const cd: any = { markForCheck: vi.fn() }, seo: any = { setTitle: vi.fn() };

describe('ABSP facts', () => {
  it('knows a contract, a transaction and a name, and never guesses at a broken address', () => {
    expect(referenceOf(`eip155:56:${OTHER}`)).toEqual({ kind: 'token', value: OTHER });
    expect(referenceOf(' ' + HASH.toUpperCase().replace('0X', '0x'))).toEqual({ kind: 'transaction', value: HASH });
    expect(referenceOf(DBTC.address.replace('E3b', 'e3b')).value).toBe(DBTC.address); expect(referenceOf('$dbtc')).toEqual({ kind: 'token', value: DBTC.address }); expect(referenceOf('ABSB')).toEqual({ kind: 'name', value: 'ABSB' });
    expect(referenceOf('0x123').kind).toBe('mistyped'); expect(referenceOf('  ').kind).toBe('empty');
  });
  it('writes exact amounts, never rounds one up, and shows nothing for an unknown one', () => {
    expect(amount('21000000000000000000000', 18)).toBe('21,000'); expect(amount('20990927571830000000000', 18)).toBe('20,990.9275');
    expect(amount('1999999999999999999', 18)).toBe('1.9999'); expect(amount('1', 18)).toBe('under 0.0001'); expect(amount('0', 18)).toBe('0'); expect(amount('1', 18, 78)).toBe('0.000000000000000001');
    expect(amount('1234567', 0)).toBe('1,234,567');
    for (const [value, decimals] of [[null, 18], ['1', null], ['1.5', 18], ['-1', 18], ['', 18]] as any) { expect(amount(value, decimals)).toBeNull(); }
  });
  it('gives a share only when both sides are known', () => {
    expect(shareOf('1', '4')).toBe(0.25); expect(shareOf(null, '4')).toBeNull(); expect(shareOf('1', '0')).toBeNull(); expect(shareOf('5', '4')).toBeNull();
    expect(percent(0.25)).toBe('25%'); expect(percent(0.0001)).toBe('under 0.1%'); expect(percent(0)).toBe('0%'); expect(percent(null)).toBeNull();
  });
  it('links only to our own market, and DBTC to its trade page', () => {
    expect(marketOf(DBTC)).toBe('https://bitcoinuniverse.io/trade/absp'); expect(marketOf(token())).toBe(`https://bitcoinuniverse.io/index/absp/${OTHER}`);
    for (const core of [null, 'https://evil.test/', 'https://bitcoinuniverse.io.evil.test/x', 'javascript:alert(1)']) { expect(marketOf(token({ links: { core } }))).toBe('https://bitcoinuniverse.io/index/absp'); }
  });
  it('names a whole receipt and never half of one', () => {
    const named = (...events: AbspEvent[]): string => receiptTitle({ ...DBTC_LAUNCH_RECEIPT, status: 'indexed', events });
    expect(receiptTitle(DBTC_LAUNCH_RECEIPT)).toBe('Launch'); expect(named(event('token_transfer'), event('pair_swap', 1))).toBe('Trade'); expect(named(event('token_transfer'))).toBe('Transfer'); expect(named(event('burn_to_dead'))).toBe('Burn');
    expect(receiptTitle({ ...DBTC_LAUNCH_RECEIPT, status: 'indexed', events: [event('token_transfer')], nextCursor: 'c' })).toBe('Receipt');
    expect(wordFor('something_new')).toBe('Other');
  });
  it('does not take a missing reader for a missing token', () => {
    expect(troubleOf({ status: 404, error: { message: 'Cannot GET' } })).toBe('unknown'); expect(troubleOf(code('not-registered'))).toBe('missing'); expect(troubleOf(code('no-indexed-events'))).toBe('no-events'); expect(troubleOf(code('index-not-live'))).toBe('waiting'); expect(troubleOf(code('unavailable'))).toBe('unknown'); expect(troubleOf(undefined)).toBe('unknown');
  });
  it('says how far it searched only when the answer says so', () => {
    expect(searchedTo({ error: { error: 'no-indexed-events', searchedThroughAtomic: '140000000' } })).toBe('140000000');
    for (const value of [undefined, null, 140000000, '-1', 'latest', '']) { expect(searchedTo({ error: { searchedThroughAtomic: value } })).toBeNull(); }
    expect(searchedTo(null)).toBeNull();
  });
  it('refuses another contract, another chain and a DBTC that can be minted', () => {
    expect(checkedToken(dbtc(), DBTC_ADDRESS).symbol).toBe('DBTC');
    for (const bad of [dbtc({ chain: 'eip155:1' }), dbtc({ supply: { ...DBTC.supply, callableMint: true } }), dbtc({ id: `${ABSP_CHAIN}:${OTHER}` }), null]) { expect(() => checkedToken(bad)).toThrow(); }
    expect(() => checkedToken(token(), DBTC_ADDRESS)).toThrow(); expect(() => checkedEvidence({ state: 'live', checkpoint: null })).toThrow();
  });
});

describe('ABSP reads', () => {
  const api = (body: any): { api: AbspApiService; get: any } => { const get = vi.fn(() => of(body)); return { api: new AbspApiService({ get } as any, { isBrowser: true } as any), get }; };
  it('refuses holders and receipts that belong to something else', () => {
    const wrong = { token: `${ABSP_CHAIN}:${OTHER}`, holders: [], events: [], total: 0 };
    let failed = 0; api(wrong).api.holders$(DBTC_ADDRESS, null).subscribe({ error: () => failed++ }); api({ transactionHash: '0x1', events: [], status: 'indexed' }).api.receipt$(HASH).subscribe({ error: () => failed++ });
    expect(failed).toBe(2);
  });
  it('never takes recorded data for a live receipt, holder list or history', () => {
    const REF = { state: 'reference', verifiedAt: '2026-12-17T14:32:00.000Z', checkpoint: null }, id = `${ABSP_CHAIN}:${DBTC_ADDRESS}`, seen: string[] = [];
    const note = (name: string): any => ({ next: () => seen.push(name + ' shown'), error: () => seen.push(name + ' refused') });
    const asked = (status: string, evidence: any, hash = HASH): any => api({ transactionHash: hash, status, evidence, token: id, blockHeightAtomic: '5', events: status === 'indexed' ? [event('token_transfer')] : [] }).api.receipt$(hash);
    asked('indexed', REF).subscribe(note('sample')); asked('deployment-record', REF).subscribe(note('false launch')); asked('indexed', LIVE).subscribe(note('live')); asked('deployment-record', REF, DBTC_LAUNCH).subscribe(note('launch'));
    api({ token: id, evidence: REF, holders: [], total: 0 }).api.holders$(DBTC_ADDRESS, null).subscribe(note('holders')); api({ token: id, evidence: REF, events: [] }).api.activity$(DBTC_ADDRESS, null).subscribe(note('activity'));
    expect(seen).toEqual(['sample refused', 'false launch refused', 'live shown', 'launch shown', 'holders refused', 'activity refused']);
  });
  it('never turns a missing answer into zero', () => {
    const lost = dbtc({ holders: undefined, market: {}, supply: { callableMint: false } }), read = checkedToken(lost);
    expect(read.holders).toBeNull(); expect(read.market).toBeNull(); expect(read.supply.currentAtomic).toBeNull(); expect(read.supply.burnedAtomic).toBeNull();
    const held = { ...DBTC.supply, currentAtomic: '5' }; expect(checkedToken(dbtc({ holders: 0, supply: held })).holders).toBeNull(); expect(checkedToken(dbtc({ holders: 0, supply: { ...held, currentAtomic: '0' } })).holders).toBe(0); expect(checkedToken(dbtc({ holders: 3, supply: held })).holders).toBe(3);
    const tried = (read$: any): string => { let out = ''; read$.subscribe({ next: () => out = 'shown', error: () => out = 'refused' }); return out; };
    const list = (body: any): string => tried(api({ evidence: LIVE, nextCursor: null, ...body }).api.tokens$('all'));
    expect([list({ tokens: [], total: 0 }), list({ tokens: [], total: 4 }), list({ tokens: [] }), list({ total: 0 })]).toEqual(['shown', 'refused', 'refused', 'refused']);
    const sent = (body: any): string => tried(api({ transactionHash: HASH, status: 'indexed', evidence: LIVE, token: DBTC.id, blockHeightAtomic: '5', events: [event('token_transfer')], ...body }).api.receipt$(HASH));
    expect([sent({}), sent({ events: [] }), sent({ events: undefined }), sent({ blockHeightAtomic: undefined }), sent({ evidence: undefined })]).toEqual(['shown', 'refused', 'refused', 'refused', 'refused']);
  });
  it('passes the page marker on only when there is one', () => {
    const { api: reader, get } = api({ evidence: LIVE, tokens: [], total: 0, nextCursor: null });
    reader.tokens$('all').subscribe(); reader.tokens$('all', 'next').subscribe();
    expect(get.mock.calls[0][1].params.has('cursor')).toBe(false); expect(get.mock.calls[1][1].params.get('cursor')).toBe('next');
  });
});

describe('ABSP pages', () => {
  const page = (reference: string, over: any = {}): { c: AbspTokenComponent; api: any; router: any } => {
    const api = { token$: vi.fn(() => throwError(() => ({ status: 404 }))), named$: vi.fn(), holders$: vi.fn(() => of({ rows: [], total: 0, nextCursor: null })), activity$: vi.fn(() => of({ rows: [], total: null, nextCursor: null })), ...over };
    const router: any = { navigate: vi.fn() }, c = new AbspTokenComponent(params({ reference }), router, api as any, cd, seo); c.ngOnInit(); return { c, api, router };
  };
  it('shows DBTC from its launch record when nothing can be read, without inventing a number', () => {
    const { c, api } = page('dbtc');
    expect(c.token.symbol).toBe('DBTC'); expect(c.live).toBe(false); expect(c.trouble).toBeNull(); expect(c.unread).toBe(true); expect(c.units(c.token.supply.currentAtomic)).toBeNull(); expect(c.token.holders).toBeNull(); expect(c.burned).toBeNull(); expect(c.unknown).toBe('Left today, burned, holders, price'); expect(api.holders$).not.toHaveBeenCalled();
  });
  it('fills in live numbers, holders and activity when the index runs', () => {
    const live = dbtc({ holders: 105, supply: { ...DBTC.supply, currentAtomic: '20790000000000000000000', burnedAtomic: '210000000000000000000' } });
    const { c, api } = page(DBTC.address, { token$: vi.fn(() => of({ evidence: LIVE, token: live })) });
    expect(c.live).toBe(true); expect(c.burned).toBe(0.01); expect(c.unknown).toBe('Price'); expect(api.holders$).toHaveBeenCalledWith(DBTC.address, null); expect(api.activity$).toHaveBeenCalledOnce();
  });
  it('lets the reader choose between contracts with one name', () => {
    const { c } = page('abc', { named$: vi.fn(() => of({ evidence: LIVE, tokens: [token(), dbtc()], complete: true })) });
    expect(c.token).toBeNull(); expect(c.choices).toHaveLength(2);
    expect(page('abc', { named$: vi.fn(() => of({ evidence: LIVE, tokens: [token()], complete: false })) }).c.choices).toHaveLength(1);
  });
  it('separates an unlisted token, a typing mistake and a failed read', () => {
    expect(page(OTHER, { token$: vi.fn(() => throwError(() => code('not-registered'))) }).c.trouble).toBe('missing'); expect(page('0x12').c.trouble).toBe('mistyped'); expect(page(OTHER).c.trouble).toBe('unknown');
    expect(page(HASH).router.navigate).toHaveBeenCalledWith(['/protocols/absp/tx', HASH], { replaceUrl: true });
  });
  it('starts a list over when it changed while being read', () => {
    const holders$ = vi.fn().mockReturnValueOnce(of({ rows: [{ address: OTHER, balanceAtomic: '1' }], total: 2, nextCursor: 'n' })).mockReturnValueOnce(throwError(() => code('cursor-stale'))).mockReturnValueOnce(of({ rows: [], total: 0, nextCursor: null }));
    const { c } = page(DBTC.address, { token$: vi.fn(() => of({ evidence: LIVE, token: dbtc() })), holders$ }); c.holders.load('n');
    expect(holders$.mock.calls.map((call: any) => call[1])).toEqual([null, 'n', null]); expect(c.holders.rows).toEqual([]);
  });
  it('keeps DBTC on the list when the list cannot be read, and tells shared symbols apart', () => {
    const api: any = { tokens$: vi.fn(() => throwError(() => ({ status: 404 }))) }, router: any = { navigate: vi.fn() }, c = new AbspListComponent(api, cd, router, seo); c.ngOnInit();
    expect(c.failed).toBe(true); expect(c.tokens).toEqual([DBTC]);
    api.tokens$.mockReturnValue(of({ evidence: LIVE, tokens: [dbtc(), token()], total: 2, nextCursor: null })); c.load(); expect(c.tokens).toHaveLength(2); expect(c.shared(c.tokens[0])).toBe(true); expect(c.partial).toBe(false);
    c.query = HASH; c.open(); expect(router.navigate).toHaveBeenLastCalledWith(['/protocols/absp/tx', HASH]); c.query = '0x1'; c.open(); expect(c.mistyped).toBe(true);
  });
  it('says when a kept record was read, and never takes one for live', () => {
    const readAt = '2026-12-23T22:41:00.000Z', KEPT: any = { state: 'reference', verifiedAt: '2026-12-17T14:32:00.000Z', checkpoint: null, retained: { readAt } };
    expect(checkedEvidence(KEPT)).toBe(KEPT); expect(() => checkedEvidence({ ...KEPT, retained: {} })).toThrow(); expect(() => checkedEvidence({ ...LIVE, retained: { readAt } })).toThrow();
    const { c, api } = page('dbtc', { token$: vi.fn(() => of({ evidence: KEPT, token: dbtc() })) }); expect(c.live).toBe(false); expect(c.evidence.retained.readAt).toBe(readAt); expect(api.holders$).not.toHaveBeenCalled();
    expect(page('abc', { named$: vi.fn(() => of({ evidence: KEPT, tokens: [token(), dbtc()], complete: true })) }).c.keptAt).toBe(readAt);
    const reader: any = { tokens$: vi.fn(() => of({ evidence: KEPT, tokens: [dbtc()], total: 2, nextCursor: 'n' })) }, list = new AbspListComponent(reader, cd, {} as any, seo); list.ngOnInit(); expect(list.keptAt).toBe(readAt);
    reader.tokens$.mockReturnValue(of({ evidence: LIVE, tokens: [token()], total: 2, nextCursor: null })); list.load('n'); expect(list.keptAt).toBe(readAt); list.load(); expect(list.keptAt).toBeNull();
  });
  const receipt = (hash: string, receipt$: any): AbspReceiptComponent => { const c = new AbspReceiptComponent(params({ hash }), { receipt$, token$: vi.fn(() => new Subject()) } as any, cd, seo); c.ngOnInit(); return c; };
  it('shows the launch without a read, and steps in the order they happened', () => {
    const read = vi.fn(); const launch = receipt(DBTC_LAUNCH, read); expect(launch.title).toBe('Launch'); expect(read).not.toHaveBeenCalled();
    const c = receipt(HASH, vi.fn(() => of({ ...DBTC_LAUNCH_RECEIPT, status: 'indexed', transactionHash: HASH, events: [event('token_transfer', 9), event('pair_sync', 8), event('burn_to_dead', 7)] })));
    expect(c.steps.map((step) => step.kind)).toEqual(['burn_to_dead', 'token_transfer']);
  });
  it('hides amounts of a token whose decimals are not known, and never calls a failed read a failed transaction', () => {
    const c = receipt(HASH, vi.fn(() => of({ ...DBTC_LAUNCH_RECEIPT, status: 'indexed', token: `${ABSP_CHAIN}:${OTHER}`, events: [event('token_transfer')] }))); expect(c.units('1')).toBeNull();
    expect(receipt(HASH, vi.fn(() => throwError(() => code('no-indexed-events')))).trouble).toBe('no-events'); expect(receipt(HASH, vi.fn(() => throwError(() => code('unavailable')))).trouble).toBe('unknown'); expect(receipt('0x1', vi.fn()).trouble).toBe('mistyped');
  });
  it('asks again by itself for a new transaction, then stops, and never for an index that is not running', () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('document', { hidden: false });
      const none = vi.fn(() => throwError(() => code('no-indexed-events'))), page = receipt(HASH, none);
      expect(page.checking).toBe(true); vi.advanceTimersByTime(20_000); expect(none).toHaveBeenCalledTimes(2); expect(page.loading).toBe(false); expect(page.trouble).toBe('no-events');
      vi.advanceTimersByTime(3_600_000); expect(none).toHaveBeenCalledTimes(16); expect(page.checking).toBe(false);
      const found = vi.fn().mockReturnValueOnce(throwError(() => code('no-indexed-events'))).mockReturnValue(of({ ...DBTC_LAUNCH_RECEIPT, status: 'indexed', transactionHash: HASH, events: [event('token_transfer')] })), late = receipt(HASH, found);
      vi.advanceTimersByTime(20_000); expect(late.trouble).toBeNull(); expect(late.title).toBe('Transfer');
      const off = vi.fn(() => throwError(() => code('index-not-live'))); expect(receipt(HASH, off).checking).toBe(false); vi.advanceTimersByTime(600_000); expect(off).toHaveBeenCalledTimes(1);
      const left = vi.fn(() => throwError(() => code('unavailable'))), gone = receipt(HASH, left); gone.ngOnDestroy(); vi.advanceTimersByTime(600_000); expect(left).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
});
