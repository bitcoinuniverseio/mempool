import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PageStateComponent, SLOW_AFTER_MS } from './page-state.component';

const make = () => {
  const reload = vi.fn();
  const c = new PageStateComponent({ markForCheck: vi.fn() } as never, { defaultView: { setTimeout }, location: { reload } } as never);
  return { c, reload };
};

describe('a page that is waiting or failed', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', {}); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('says so when loading takes long, and forgets it afterwards', () => {
    const { c } = make();
    c.loading = true;
    vi.advanceTimersByTime(SLOW_AFTER_MS - 1);
    expect(c.slow).toBe(false);
    vi.advanceTimersByTime(1);
    expect(c.slow).toBe(true);
    c.loading = false;
    expect(c.slow).toBe(false);
  });
  it('leaves no timer behind', () => {
    const { c } = make();
    c.loading = true;
    c.ngOnDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('tries again', () => {
    const { c, reload } = make();
    c.again();
    expect(reload).toHaveBeenCalledOnce();
  });
  it('asks the page itself when the page can', () => {
    const { c, reload } = make();
    const asked = vi.fn();
    c.retry.subscribe(asked);
    c.again();
    expect(asked).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });
  it('never calls a failed ecash list empty', () => {
    for (const name of ['cashu', 'fedimint']) {
      const source = readFileSync(`src/app/universe/ecash/ecash-${name}.component.ts`, 'utf8');
      expect(source).toMatch(/<app-page-state [^>]*\[error\]="!off && error && say\.weCouldNotLoadThis"/);
      expect(source).toMatch(/weCouldNotLoadThis: \$localize`:@@[\w.-]+:We could not load this\.`/);
      expect(source).toMatch(/<app-ecash-off \*ngIf="off"/);
      expect(source).toMatch(/\*ngIf="!loading && !error && !\w+\.length"[^>]*>No (mint|group) yet\./);
    }
  });
});
