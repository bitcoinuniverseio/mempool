import { describe, expect, it, vi } from 'vitest';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { cameWrong, readInParts } from './filter-parts';
import { LightClientFiltersComponent } from './light-client-filters.component';
import { LightClientVerifyComponent } from './light-client-verify.component';
import { blockOf, filterNetwork, serverSays, sizeOf } from './light-client-look';

const cdr: any = { markForCheck: vi.fn() };
const GENESIS = { network: 'main', block_height: 0, block_hash: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f', filter_bytes_hex: '017fa880', filter_size_bytes: 4, element_count: 1,
  filter_hash: '68b83ead19e023c91ae25811737541d3398fc7b5110feb5d4ddb343a6228bf12', filter_header: '02c2392180d0ce2b5b6f8b08d39a11ffe831c673311a3ecf77b97fc3f0303c9f', prev_filter_header: '00'.repeat(32) };

describe('light wallet pages', () => {
  it('reads a block the way people write it', () => {
    expect([blockOf(' 981,611 '), blockOf('0'), blockOf('AB'.repeat(32))]).toEqual(['981611', '0', 'ab'.repeat(32)]);
    for (const wrong of ['', 'abc', '-1', '1e5', '0x10', null]) { expect(blockOf(wrong)).toBeNull(); }
    expect([sizeOf(4), sizeOf(19512), filterNetwork(''), filterNetwork('testnet'), filterNetwork('signet')]).toEqual(['4 bytes', '19.5 KB', 'main', 'test', 'signet']);
  });
  it('opens with a fresh block and lets the reader take over', () => {
    const chainTip$ = new Subject<number>(), api: any = { getBlockFilter$: vi.fn(() => new Subject()) };
    const page = new LightClientFiltersComponent(api, cdr, { network: '', chainTip$ } as any);
    chainTip$.next(-1); expect(api.getBlockFilter$).not.toHaveBeenCalled();
    page.blockHash = '5'; page.typed(); chainTip$.next(981612);
    expect(api.getBlockFilter$).not.toHaveBeenCalled(); page.ngOnDestroy();
  });
  it('shows a filter only when it is the one asked for and it checks out', () => {
    const ask = (over: any, block = '0'): LightClientFiltersComponent => { const page = new LightClientFiltersComponent({ getBlockFilter$: () => of({ ...GENESIS, ...over }) } as any, cdr); page.blockHash = block; page.fetchFilter(); return page; };
    expect(ask({}).filter.block_height).toBe(0);
    for (const page of [ask({}, '7'), ask({ filter_bytes_hex: '017fa881' }), ask({ network: 'test' })]) { expect(page.filter).toBeNull(); expect(page.error).toContain('not right'); }
  });
  it('checks our filters on the device and says when they do not fit', () => {
    const check = (filter: any): LightClientVerifyComponent => { const page = new LightClientVerifyComponent({ getRanges$: () => of([{ network: 'main', filters: [filter] }]) } as any, cdr); page.startHeight = page.stopHeight = 0; page.verifyOwned(); return page; };
    expect(check(GENESIS).localHeaders).toBe(1);
    const bad = check({ ...GENESIS, filter_header: '11'.repeat(32) }); expect(bad.localHeaders).toBeNull(); expect(bad.error).toContain('Do not trust');
  });
  it('reads newest first in small parts that have to link, and asks a slow node once more', async () => {
    const part = (from: number, to: number, over: any = {}): any => [{ filters: Array.from({ length: to - from + 1 }, (_, i) => ({ filter_header: 'h' + (from + i), prev_filter_header: 'h' + (from + i - 1) })), ...over }];
    const asked: string[] = [], seen: number[] = [];
    readInParts((from, to) => { asked.push(from + '-' + to); return of(part(from, to)); }, 10, 19).subscribe((got) => seen.push(got.start));
    expect(asked).toEqual(['16-19', '12-15', '10-11']); expect(seen).toEqual([16, 12, 10]);
    let why: unknown = null, count = 0;
    readInParts((from, to) => of(count++ ? [{ filters: [{ filter_header: 'other', prev_filter_header: 'x' }] }] : part(from, to)), 10, 19).subscribe({ error: (error) => why = error });
    expect(why).not.toBeNull(); expect(cameWrong(why)).toBe(true); expect(cameWrong({ status: 503 })).toBe(false); expect(count).toBe(2);
    vi.useFakeTimers();
    let tries = 0, failed = false;
    readInParts(() => { tries++; return throwError(() => ({ status: 503 })); }, 1, 8).subscribe({ error: () => failed = true });
    expect([tries, failed]).toEqual([1, false]); vi.advanceTimersByTime(1500); expect([tries, failed]).toEqual([2, true]); vi.useRealTimers();
  });
  it('is not done while a part is missing', () => {
    let first = true;
    const page = new LightClientVerifyComponent({ getRanges$: () => first ? (first = false, of([{ network: 'main', filters: [GENESIS] }])) : NEVER } as any, cdr);
    page.startHeight = page.stopHeight = 0; page.verifyOwned(); expect(page.localHeaders).toBe(1);
    page.verifyOwned(); expect(page.localHeaders).toBeNull(); expect(page.verifying).toBe(true); page.ngOnDestroy();
  });
  it('calls servers equal only after a finished run that asked somebody', () => {
    const page = new LightClientVerifyComponent({} as any, cdr), run: any = { status: 'completed', all_agree: true, conflicts_found: 0, checked_providers: ['a'] };
    page.report = run; expect(page.agreed).toBe(true);
    for (const over of [{ status: 'in_progress' }, { all_agree: false }, { conflicts_found: 1 }, { checked_providers: [] }]) { page.report = { ...run, ...over }; expect(page.agreed).toBe(false); }
    expect(serverSays({ supports_compact_filters: true } as any)).toBe('Not checked yet');
    expect(serverSays({ supports_compact_filters: true, has_conflicting_headers: true } as any)).toBe('Gave a different answer');
  });
});
