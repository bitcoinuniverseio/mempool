import { describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { OffchainRecoveryComponent, aboutHowLong, blocksToWait } from './offchain-recovery.component';

describe('how long until a backup can be sent', () => {
  it.each([[900000, 900100, 0], [900100, 900100, 0], [900101, 900100, 1], [null, 900100, null], [900100, null, null], [0, 1, null], [1.5, 1, null], [1789000000, 900100, null]])('unlock %s, newest %s', (unlock, tip, wait) => {
    expect(blocksToWait(unlock, tip)).toBe(wait);
  });
  it('speaks in hours, then days', () => {
    expect([1, 6, 144, 1008, 144000].map(aboutHowLong)).toEqual(['less than an hour', 'about 1 hour', 'about 24 hours', 'about 7 days', 'about 1,000 days']);
  });
  it('forgets the newest block when the network changes', () => {
    const chainTip$ = new Subject<number>();
    const page = new OffchainRecoveryComponent({ chainTip$ } as never, { markForCheck() {} } as never);
    page.locktimeHeight = 200; chainTip$.next(100); expect(page.wait).toBe(100);
    chainTip$.next(-1); expect(page.wait).toBeNull();
    page.ngOnDestroy(); expect(chainTip$.observed).toBe(false);
  });
});
