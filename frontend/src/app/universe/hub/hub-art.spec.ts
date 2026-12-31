import { describe, expect, it, vi } from 'vitest';
import { ChangeDetectorRef } from '@angular/core';
import { HubArtComponent } from './hub-art.component';

const cd = { markForCheck: () => undefined } as unknown as ChangeDetectorRef;

function mount(src: string): HubArtComponent {
  const art = new HubArtComponent(cd);
  art.src = src;
  art.name = 'PUPS';
  art.ngOnChanges();
  return art;
}

describe('HubArtComponent', () => {
  it('retries twice, then shows the orb and does not ask again in this visit', () => {
    vi.useFakeTimers();
    const src = '/hub/ordinals/content/missing-spec-i0';
    const sized = src + '?w=480';
    const first = mount(src);
    expect(first.current).toBe(sized);
    first.onError();
    expect(first.retrying).toBe(true);
    vi.advanceTimersByTime(1500);
    expect(first.current).toBe(sized + '&retry=1');
    first.onError();
    vi.advanceTimersByTime(3000);
    expect(first.current).toBe(sized + '&retry=2');
    first.onError();
    expect(first.failed).toBe(true);

    const again = mount(src);
    expect(again.failed).toBe(true);
    expect(again.current).toBeNull();
    vi.useRealTimers();
  });

  it('still loads other art normally, at the size it is drawn', () => {
    const art = mount('/hub/ordinals/content/present-spec-i0');
    expect(art.failed).toBe(false);
    expect(art.current).toBe('/hub/ordinals/content/present-spec-i0?w=480');
  });

  it('stops at once when the piece is a web page, not a picture', async () => {
    vi.useFakeTimers();
    const ask = vi.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'content-type': 'text/html;charset=utf-8' }) });
    vi.stubGlobal('fetch', ask);
    const art = mount('/hub/ordinals/content/page-spec-i0');
    art.onError();
    await vi.advanceTimersByTimeAsync(10);
    expect(art.failed).toBe(true);
    expect(art.retrying).toBe(false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(art.current).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
});
