// @vitest-environment jsdom
import 'zone.js';
import { DOCUMENT, Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterModule } from '@angular/router';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LostPageComponent } from './lost-page.component';
import { LostPageService, isLostFile, lostPageHandler } from './lost-page.service';

const lost = Object.assign(new Error('Loading chunk 8064 failed.\n(missing: https://x/8064.js)'), { name: 'ChunkLoadError' });
let assign: ReturnType<typeof vi.fn>, kept: Record<string, string>, view: any;
beforeAll(() => TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()));
beforeEach(() => {
  assign = vi.fn(); kept = {};
  view = { navigator: { onLine: true }, location: { assign }, sessionStorage: { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; } } };
});
afterEach(() => { TestBed.resetTestingModule(); vi.useRealTimers(); });
const service = (): LostPageService => {
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: view } }, { provide: Location, useValue: { prepareExternalUrl: (u: string) => '/es' + u } }] });
  return TestBed.inject(LostPageService);
};

describe('A page whose file did not arrive', () => {
  it('knows a lost file in every engine, and leaves other faults alone', () => {
    expect([lost, new Error('Loading CSS chunk 12 failed.'), new TypeError('Failed to fetch dynamically imported module: x'), new TypeError('error loading dynamically imported module'), new TypeError('Importing a module script failed.')].every(isLostFile)).toBe(true);
    expect([new Error('Cannot read properties of undefined'), null, undefined, 'x', new Error('Http failure response')].some(isLostFile)).toBe(false);
  });
  it('opens the wanted address fresh, in the chosen language, and only once', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const page = service();
    page.failed(lost, '/pulse?a=1');
    expect(assign.mock.calls).toEqual([['/es/pulse?a=1']]);
    page.failed(lost, '/blocks');
    expect(assign).toHaveBeenCalledTimes(1);
    expect(page.lost$.value).toBe('/blocks');
    vi.setSystemTime(1_000_000 + 61_000);
    page.failed(lost, '/pulse');
    expect(assign).toHaveBeenCalledTimes(2);
  });
  it('never reloads by itself when offline or when it cannot count', () => {
    view.navigator.onLine = false;
    const page = service(); page.failed(lost, '/pulse');
    expect([assign.mock.calls.length, page.lost$.value]).toEqual([0, '/pulse']);
    view.navigator.onLine = true; view.sessionStorage.setItem = () => { throw new Error('blocked'); };
    page.lost$.next(null); page.failed(lost, '/blocks');
    expect([assign.mock.calls.length, page.lost$.value]).toEqual([0, '/blocks']);
  });
  it('does nothing for a fault of the page itself', () => {
    const page = service(); page.failed(new Error('boom'), '/pulse');
    expect([assign.mock.calls.length, page.lost$.value]).toEqual([0, null]);
  });
});

describe('Together with the real router', () => {
  @Component({ standalone: true, template: 'fine' }) class Fine {}
  it('shows the card with one button and takes it away when the next page opens', async () => {
    // Wired the way app-routing.module.ts does it.
    TestBed.configureTestingModule({ imports: [LostPageComponent, RouterModule.forRoot(
      [{ path: 'gone', loadComponent: () => Promise.reject(lost) }, { path: 'fine', component: Fine }], { errorHandler: lostPageHandler },
    )] });
    const page = TestBed.inject(LostPageService), open = vi.spyOn(page, 'open').mockImplementation(() => undefined), router = TestBed.inject(Router);
    const card = TestBed.createComponent(LostPageComponent); card.detectChanges();
    await router.navigateByUrl('/gone').catch(() => undefined);
    expect(open.mock.calls).toEqual([['/gone']]);
    await router.navigateByUrl('/gone').catch(() => undefined); card.detectChanges();
    expect(card.nativeElement.querySelector('[role=alert]').textContent).toContain('This page did not open');
    card.nativeElement.querySelector('button').click();
    expect(open).toHaveBeenCalledTimes(2);
    await router.navigateByUrl('/fine'); card.detectChanges();
    expect(card.nativeElement.querySelector('[role=alert]')).toBeNull();
  });
});
