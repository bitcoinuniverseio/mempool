// @vitest-environment jsdom
import 'zone.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { NavigationEnd, NavigationStart, Router, Scroll } from '@angular/router';
import { Subject } from 'rxjs';
import { KeepPlaceService } from './keep-place.service';

describe('KeepPlaceService', () => {
  let events: Subject<unknown>, grow: () => void, y: number, tallest: number, watching: Element | null;
  const back = (top: number): void => events.next(new Scroll(new NavigationEnd(2, '/protocols', '/protocols'), [0, top], null));
  beforeAll(() => { try { TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()); } catch { /* already there */ } });
  beforeEach(() => {
    vi.useFakeTimers(); events = new Subject(); y = 0; tallest = 451; watching = null; grow = () => undefined;
    document.body.innerHTML = '<app-root></app-root>';
    vi.stubGlobal('ResizeObserver', class { constructor(private run: () => void) {} observe(e: Element): void { watching = e; grow = this.run; } disconnect(): void { watching = null; grow = () => undefined; } });
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y);
    // A browser never scrolls past the end of the page.
    vi.spyOn(window, 'scrollTo').mockImplementation(((to: ScrollToOptions) => { y = Math.min(to.top!, tallest); }) as any);
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { events } }] });
    TestBed.inject(KeepPlaceService).start();
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('returns to the place once the list is as long as it was', () => {
    back(615); y = 451; grow(); expect(y).toBe(451);
    tallest = 900; grow(); expect(y).toBe(615);
    expect(watching?.tagName).toBe('APP-ROOT');
  });
  it('lets go as soon as the visitor moves the page', () => {
    for (const own of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      back(615); y = 100; document.dispatchEvent(new Event(own)); tallest = 900; grow(); expect(y, own).toBe(100); expect(watching).toBeNull();
    }
  });
  it('leaves a new page, a jump link and the top of a page alone', () => {
    events.next(new Scroll(new NavigationEnd(2, '/a', '/a'), null, null));
    events.next(new Scroll(new NavigationEnd(2, '/a', '/a'), null, 'part'));
    back(0); expect(watching).toBeNull();
  });
  it('stops at the next page, and after five seconds', () => {
    back(615); events.next(new NavigationStart(3, '/b')); expect(watching).toBeNull();
    back(615); expect(watching).not.toBeNull(); vi.advanceTimersByTime(5000); expect(watching).toBeNull();
  });
});
