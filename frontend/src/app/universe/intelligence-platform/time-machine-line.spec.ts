import { Subject, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TimeMachineComponent } from './time-machine.component';

const coverage = () => ({
  network: 'mainnet', observer_id: 'test', observing_since_utc: '2026-12-08T14:11:28Z', earliest_recorded_event_utc: null, latest_recorded_event_utc: null, observed_through_utc: null,
  persistence: { enabled: true, pending: false, error: null }, total_events: 0, total_checkpoints: 2, earliest_checkpoint_height: 100, latest_checkpoint_height: 200,
  coverage_gaps: [
    { start_utc: '1970-01-01T00:00:00Z', end_utc: '2026-12-08T14:11:28Z', reason: 'before' },
    { start_utc: '2026-12-09T10:00:00Z', end_utc: '2026-12-09T11:00:00Z', reason: 'older' },
    { start_utc: '2026-12-10T10:00:00Z', end_utc: '2026-12-10T11:00:00Z', reason: 'newer' }],
});
function page(replay: any = new Subject()) {
  const api = { getTimeMachineCoverage$: () => of(coverage()), replayHistory$: vi.fn(() => replay) };
  const view = new TimeMachineComponent(api as any, { markForCheck() {} } as any);
  view.ngOnInit();
  return { view, api };
}
const drag = (value: number) => ({ target: { value: String(value) } }) as any;

describe('the time machine line', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stands at the newest block and asks for nothing by itself', () => {
    const { view, api } = page();
    expect([view.position, view.progress, view.moment]).toEqual([200, '100%', 'Block 200']);
    vi.runAllTimers();
    expect(api.replayHistory$).not.toHaveBeenCalled();
  });

  it('asks once when a drag comes to rest', () => {
    const { view, api } = page();
    for (const height of [190, 170, 150]) { view.drag(drag(height)); vi.advanceTimersByTime(100); }
    vi.advanceTimersByTime(400);
    expect(api.replayHistory$).toHaveBeenCalledTimes(1);
    expect(api.replayHistory$).toHaveBeenCalledWith(undefined, 150);
  });

  it('asks for nothing after the page is left', () => {
    const { view, api } = page();
    view.step(-1); view.ngOnDestroy(); vi.runAllTimers();
    expect(api.replayHistory$).not.toHaveBeenCalled();
  });

  it('only offers jumps that were saved, and leaves out the time before saving began', () => {
    const { view } = page();
    expect(view.jumps.map(j => j.height)).toEqual([200, 190, 100]);
    expect(view.gaps.map((g: any) => g.reason)).toEqual(['newer', 'older']);
  });

  it('turns a picked time into the exact time it asks for', () => {
    const { view, api } = page();
    view.pickTime('2026-12-24T10:30'); view.runReplay();
    expect(api.replayHistory$).toHaveBeenCalledWith('2026-12-24T10:30:00Z', undefined);
  });

  it('says when a moment was not saved', () => {
    const { view } = page(throwError(() => ({ status: 404 })));
    view.goTo(151);
    expect(view.replayError).toContain('not saved');
  });

  it('names the fee ranges the way the service sorts them', () => {
    const { view } = page();
    expect(view.range('1-5 sat/vB')).toBe('Under 5');
    expect(view.range('something new')).toBe('something new');
  });
});
