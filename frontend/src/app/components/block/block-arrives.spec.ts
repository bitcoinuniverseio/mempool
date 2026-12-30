// @vitest-environment jsdom
import '@angular/compiler';
import { BehaviorSubject, EMPTY, Subject, of, throwError } from 'rxjs';
import { convertToParamMap } from '@angular/router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BlockComponent } from './block.component';

vi.mock('@app/shared/graphs.utils', async (original) => ({ ...await original<object>(), detectWebGL: () => false }));

const block = (height: number): any => ({ id: `hash-${height}`, height, timestamp: Date.now() / 1000, tx_count: 1, extras: { feeRange: [1, 2], reward: 312_500_000 } });

/** The block page opened by number, with the newest blocks under the test's control. */
function open(height: number, newest: number[]) {
  const blocks$ = new BehaviorSubject<any[]>(newest.map(block));
  const params = { get: () => String(height) }, paramMap = convertToParamMap({ id: String(height) });
  const state: any = {
    network: '', isBrowser: false, env: { AUDIT: false, BASE_MODULE: 'mempool' }, latestBlockHeight: Math.max(...newest), blocks$,
    hideAudit: new BehaviorSubject(true), timeLtr: new BehaviorSubject(false), markBlock$: new Subject(), networkChanged$: EMPTY, keyNavigation$: EMPTY, fiatCurrency$: EMPTY,
  };
  const asked = vi.fn(() => throwError(() => ({ status: 404 })));
  const quiet: any = new Proxy({}, { get: () => () => EMPTY });
  const page = new BlockComponent(
    { paramMap: of(paramMap), queryParams: EMPTY, fragment: EMPTY, snapshot: { paramMap, queryParams: {}, queryParamMap: params } } as any,
    { replaceState: vi.fn() } as any, { createUrlTree: () => '' } as any, { getBlockHashFromHeight$: asked } as any, state,
    { setTitle: vi.fn(), setDescription: vi.fn(), logSoft404: vi.fn(), updateCanonical: vi.fn() } as any, { want: vi.fn() } as any, { transform: (v: string) => v } as any,
    quiet, quiet, { loadedBlocks$: EMPTY, getCachedBlock: () => null, loadBlock: vi.fn() } as any, quiet, { detectChanges: vi.fn(), markForCheck: vi.fn() } as any,
    { block$: new Subject(), blockAudit$: new Subject() } as any);
  page.ngOnInit();
  const arrive = (...heights: number[]) => { state.latestBlockHeight = Math.max(...heights); blocks$.next(heights.map(block)); };
  return { page, asked, arrive };
}

describe('a block that arrives while its page is open', () => {
  beforeAll(() => { window.matchMedia ??= (() => ({ matches: false })) as any; document.body.scrollTo = () => undefined; history.replaceState({}, ''); });

  it('replaces the countdown with the real block, without asking the server for it', () => {
    const { page, asked, arrive } = open(1_000, [997, 996]);
    expect(page.toCome).toBe(1_000);
    arrive(998, 997); arrive(999, 998);
    expect(page.toCome).toBe(1_000);
    expect(asked).toHaveBeenCalledTimes(1);
    arrive(1_000, 999);
    expect(page.block?.id).toBe('hash-1000');
    expect(page.error).toBeUndefined();
    expect(page.toCome).toBeNull();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('asks again when the page slept through its block', () => {
    const { asked, arrive } = open(1_000, [997, 996]);
    arrive(1_020, 1_019);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('does not call the block replaced when the next one arrives', () => {
    const { page, arrive } = open(1_000, [997, 996]);
    arrive(1_000, 999); arrive(1_001, 1_000);
    expect(page.block?.id).toBe('hash-1000');
    expect(page.block?.stale).toBeFalsy();
  });

  it('does not call a recent block opened by its number replaced either', () => {
    const { page, arrive } = open(1_000, [1_000, 999]);
    arrive(1_001, 1_000);
    expect(page.block?.stale).toBeFalsy();
  });
});
