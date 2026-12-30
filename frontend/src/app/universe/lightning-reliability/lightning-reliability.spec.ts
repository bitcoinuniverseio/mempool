import { describe, expect, it, vi } from 'vitest';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { LightningLiquidityComponent } from './lightning-liquidity.component';
import { LightningReliabilityOverviewComponent } from './lightning-reliability-overview.component';
import { ShareRingComponent } from './lightning-look';

const cd = { markForCheck: vi.fn() } as never;
const NODE = '02' + 'ab'.repeat(32);

describe('Lightning reliability pages', () => {
  it('asks only for a real node key and a whole amount', () => {
    const api = { simulateLiquidity$: vi.fn(() => new Subject()) };
    const page = new LightningLiquidityComponent(api as never, cd);
    expect(page.ready).toBe(false);
    page.pickNode('not a key'); page.simulate();
    page.pickNode(NODE); page.pickAmount(1.5); page.simulate();
    page.pickAmount(null); page.simulate();
    expect(api.simulateLiquidity$).not.toHaveBeenCalled();
    page.pickAmount(10_000); page.simulate();
    expect(api.simulateLiquidity$.mock.calls).toEqual([[NODE, 10_000]]);
  });

  it('never shows an answer to an earlier question', () => {
    const answer = new Subject<any>();
    const page = new LightningLiquidityComponent({ simulateLiquidity$: () => answer } as never, cd);
    page.pickNode(NODE); page.simulate(); page.pickAmount(1_000_000);
    answer.next({ estimated_path_probability: 0.98 });
    expect(page.result).toBeNull();
    expect(page.simulating).toBe(false);
  });

  it('tells a missing source apart from a lost connection', () => {
    const said = (error: unknown): string | null => {
      const page = new LightningLiquidityComponent({ simulateLiquidity$: () => throwError(() => error) } as never, cd);
      page.pickNode(NODE); page.simulate(); return page.errorMessage;
    };
    expect(said({ error: { stage: 'unavailable-pathfinder' } })).toBe('We cannot estimate this yet');
    expect(said({ status: 0 })).toContain('Try again');
  });

  it('says we do not watch nodes only when the server has no source', () => {
    const page = (error: unknown): LightningReliabilityOverviewComponent => {
      const p = new LightningReliabilityOverviewComponent({ getOverview$: () => throwError(() => error) } as never, cd); p.ngOnInit(); return p;
    };
    expect(page(new HttpErrorResponse({ status: 503, error: { stage: 'unavailable-probe-fleet' } })).off).toBe(true);
    const lost = page(new HttpErrorResponse({ status: 0 }));
    expect(lost.off).toBe(false);
    expect(lost.error).toBeTruthy();
  });

  it('never rounds a share up to always', () => {
    const ring = new ShareRingComponent();
    ring.value = 99.98; expect(ring.shown).toBe('99.9');
    ring.value = 100; expect(ring.shown).toBe('100');
  });

  it('lists only the ways channels really closed', () => {
    const page = new LightningReliabilityOverviewComponent({ getOverview$: () => of({ recent_closures_24h: { cooperative: 42, unilateral: 5, penalty: 0 } }) } as never, cd);
    page.ngOnInit();
    expect(page.closed.total).toBe(47);
    expect(page.closed.parts.map(p => p.name)).toEqual(['Both sides agreed', 'One side left alone']);
  });
});
