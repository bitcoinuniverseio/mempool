import { describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import { ConsensusCompareComponent } from './consensus-compare.component';
import { plainSummary, stageOf } from './proposal-view';

const p = (over: object = {}): any => ({ proposal_id: 'bip-347', status: 'complete', summary: 'Source text', expressiveness_score: null, security_surface_rating: null, ...over });
const cd = { markForCheck: vi.fn() } as any;

describe('Bitcoin upgrade proposals', () => {
  it('never shows a finished text as live', () => {
    expect(['draft', 'proposed', 'active_discussion', 'complete'].map(status => stageOf(p({ status })))).toEqual([0, 0, 0, 1]);
    expect(stageOf(p({ status: 'superseded' }))).toBeNull();
  });
  it('keeps the source summary for a proposal it does not know', () => {
    expect(plainSummary(p({ proposal_id: 'bip-999' }))).toBe('Source text');
    expect(plainSummary(p({ proposal_id: 'bip-0119' }))).toContain('Lock coins');
  });
  it('hides columns without a single value, and loads again after a failure', () => {
    const get = vi.fn().mockReturnValueOnce(throwError(() => ({ status: 503 }))).mockReturnValueOnce(of([p()])).mockReturnValueOnce(of([p({ security_surface_rating: 'minimal' })]));
    const c = new ConsensusCompareComponent({ getProposals$: get } as any, cd);
    c.ngOnInit();
    expect(c.error).toBeTruthy();
    c.load();
    expect([c.error, c.scored, c.rated]).toEqual([null, false, false]);
    c.load();
    expect(c.rated).toBe(true);
  });
});
