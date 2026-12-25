import { describe, expect, it } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { DecentralizedMiningOverviewComponent } from './decentralized-mining-overview.component';
import { DecentralizedMiningCompareComponent } from './decentralized-mining-compare.component';
import { intelligenceFixtures } from '../../../../../scripts/universe/visual-qa/intelligence-fixtures.mjs';
import { shareSays, wayOf } from './mining-look';
import type { DecentralizedMiningApiService } from './decentralized-mining.service';

const unavailable = new HttpErrorResponse({ status: 503, error: { stage: 'unavailable-share-source', error: 'absent' } });
const cdr = { markForCheck: () => undefined } as never;
const overview = (getPoolWeek$: () => unknown): DecentralizedMiningOverviewComponent => {
  const page = new DecentralizedMiningOverviewComponent({ getPoolWeek$ } as unknown as DecentralizedMiningApiService, cdr);
  page.ngOnInit();
  return page;
};

describe('decentralized mining pages', () => {
  it('counts blocks from an unknown finder in the total, but never calls them a pool', () => {
    const page = overview(() => of({ blockCount: 100, pools: [{ name: 'Unknown', slug: 'unknown', blockCount: 40 }, { name: 'A', slug: 'a', blockCount: 30 }, { name: 'B', slug: 'b', blockCount: 15 }, { name: 'C', slug: 'c', blockCount: 10 }, { name: 'OCEAN', slug: 'ocean', blockCount: 5 }] }));
    expect(page.top.map(p => p.slug)).toEqual(['a', 'b', 'c']);
    expect(page.together).toBe(55);
    expect(page.rest).toBe(45);
    expect(page.ocean).toMatchObject({ blocks: 5, share: 5 });
  });

  it('shows no share at all when the week is empty, and offers another try when it cannot be read', () => {
    expect(overview(() => of({ blockCount: 0, pools: [] })).top).toEqual([]);
    const failed = overview(() => throwError(() => unavailable));
    expect(failed.loading).toBe(false);
    expect(failed.error).toBe('Not available right now.');
    expect(failed.top).toEqual([]);
  });

  it('keeps the comparison without inventing a match when the share feeds are absent', () => {
    const page = new DecentralizedMiningCompareComponent({ getTemplateComparison$: () => throwError(() => unavailable) } as unknown as DecentralizedMiningApiService, cdr);
    page.ngOnInit();
    expect(page.loading).toBe(false);
    expect(page.comparison).toBeNull();
    expect(page.same).toBeNull();
    expect(page.error).toBe('Not available right now.');
  });

  it('has sample work for every way, in the shape the server sends', () => {
    const shares = (intelligenceFixtures as any)['GET /api/v1/intelligence/mining/decentralized/shares'];
    expect(new Set(shares.map((s: any) => wayOf(s.protocol_id)?.kind))).toEqual(new Set(['datum', 'p2pool', 'braidpool']));
    for (const s of shares) { expect(Number.isInteger(s.height) && !Number.isNaN(Date.parse(s.mined_at)) && Array.isArray(s.states)).toBe(true); }
  });

  it('never calls work of an unknown origin a pool', () => {
    expect(wayOf(undefined)).toBeUndefined();
    expect(wayOf('something_new')).toBeUndefined();
    expect(wayOf('p2pool_v2')?.name).toBe('P2Pool');
  });

  it('says only what is known about a piece of work', () => {
    expect(shareSays({ is_valid: true, states: ['paid_on_chain'] }).text).toBe('Paid on Bitcoin');
    expect(shareSays({ is_valid: true, states: ['included_in_block_candidate'] }).text).toBe('Counted');
    expect(shareSays({ is_valid: false, states: [] }).text).toBe('Not counted');
    expect(shareSays({ is_valid: undefined as never, states: [] }).text).toBe('Not checked yet');
  });
});
