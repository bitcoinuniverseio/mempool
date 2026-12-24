import { Injector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflinePageComponent } from './offline-page.component';
import { PwaService } from './pwa.service';

function setup(key: string | null = null) {
  const names = ['universe.bookmarks.v2', ...(key ? [key] : [])];
  vi.stubGlobal('localStorage', { length: names.length, key: (i: number) => names[i] ?? null });
  const pwa = { offline$: of(false), updateReady$: of(false), installable$: of(false), storage$: of({ usageBytes: null, quotaBytes: null }), supported: true, refreshStorage: vi.fn(), clearLocalPersonalData: vi.fn(() => 3), clearStoredData: vi.fn(async () => true) };
  const injector = Injector.create({ providers: [{ provide: PwaService, useValue: pwa }] });
  return { pwa, page: runInInjectionContext(injector, () => new OfflinePageComponent()) };
}

afterEach(() => vi.unstubAllGlobals());

describe('this device', () => {
  it('asks before it deletes anything a person saved', () => {
    const { pwa, page } = setup();
    page.askFirst();
    expect(page.asking()).toBe(true);
    expect(pwa.clearLocalPersonalData).not.toHaveBeenCalled();
    page.keep();
    expect(page.asking()).toBe(false);
    expect(pwa.clearLocalPersonalData).not.toHaveBeenCalled();
    page.askFirst();
    page.deletePersonal();
    expect(pwa.clearLocalPersonalData).toHaveBeenCalledOnce();
    expect(page.deletedPersonal()).toBe(3);
  });

  it('warns about the API key only when there is one', () => {
    const without = setup().page;
    without.askFirst();
    expect(without.hasKey()).toBe(false);
    for (const name of ['universe.intelligence.owner-key', 'universe.intelligence.owner-key.signet']) {
      const withKey = setup(name).page;
      withKey.askFirst();
      expect(withKey.hasKey()).toBe(true);
    }
  });

  it('never shows an unknown size as zero', () => {
    const { page } = setup();
    expect(page.used({ usageBytes: null, quotaBytes: 1024 })).toBe('Size not known.');
    expect(page.used({ usageBytes: 2048, quotaBytes: null })).toBe('2.00 KiB');
    expect(page.used({ usageBytes: 2048, quotaBytes: 1048576 })).toBe('2.00 KiB of 1.00 MiB');
  });
});
