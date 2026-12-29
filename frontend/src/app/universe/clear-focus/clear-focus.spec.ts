// @vitest-environment jsdom
import 'zone.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { ClearFocusService, moveFor } from './clear-focus.service';

const free = { top: 121, bottom: 515 };

describe('how far the page moves', () => {
  it('leaves a control alone that shows completely', () => {
    expect(moveFor({ top: 121, bottom: 165 }, free)).toBe(0);
    expect(moveFor({ top: 471, bottom: 515 }, free)).toBe(0);
  });
  it('brings a covered control back, wholly or partly hidden, at either end', () => {
    for (const control of [{ top: 500, bottom: 544 }, { top: 515, bottom: 559 }, { top: 900, bottom: 944 }, { top: 100, bottom: 144 }, { top: -80, bottom: -36 }, { top: 300, bottom: 690 }, { top: 60, bottom: 450 }]) {
      const by = moveFor(control, free);
      expect(control.top - by).toBeGreaterThanOrEqual(free.top); expect(control.bottom - by).toBeLessThanOrEqual(free.bottom);
    }
  });
  it('shows the start of something too tall, and does not fight over the rest', () => {
    expect(moveFor({ top: 200, bottom: 900 }, free)).toBe(0);
    expect(moveFor({ top: 510, bottom: 1210 }, free)).toBe(389);
    expect(moveFor({ top: 0, bottom: 0 }, free)).toBe(0);
  });
});

describe('ClearFocusService', () => {
  let scrolled: number, frames: FrameRequestCallback[], grow: () => void, place: Record<string, [number, number]>, keyboard: boolean;
  const frame = (): void => frames.splice(0).forEach(run => run(0));
  const focus = (id: string): void => { document.getElementById(id)!.focus(); frame(); };
  beforeAll(() => { try { TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()); } catch { /* already there */ } });
  beforeEach(() => {
    scrolled = 0; frames = []; keyboard = true; place = { head: [0, 121], bar: [515, 568], low: [500, 544], fine: [200, 244], menu: [540, 560] };
    document.body.innerHTML = '<app-root></app-root><header id="head" class="site-header" style="position:sticky"></header><a id="low" href="#">a</a><a id="fine" href="#">b</a><nav id="bar" class="primary-nav" style="position:fixed"><a id="menu" href="#">c</a></nav>';
    vi.stubGlobal('ResizeObserver', class { constructor(run: () => void) { grow = run; } observe(): void {} disconnect(): void {} });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(run => frames.push(run));
    vi.spyOn(window, 'scrollBy').mockImplementation(((to: ScrollToOptions) => { scrolled += to.top!; }) as any);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function(this: Element) {
      const [top, bottom] = place[this.id] ?? [0, 0], by = ['head', 'bar', 'menu'].includes(this.id) ? 0 : scrolled;
      return { top: top - by, bottom: bottom - by, height: bottom - top } as DOMRect;
    });
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function(this: Element, q: string) { return q === ':focus-visible' ? keyboard : matches.call(this, q); });
    TestBed.inject(ClearFocusService).start();
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('moves the page just enough for a link the bar half covers', () => { focus('low'); expect(scrolled).toBe(37); frame(); expect(scrolled).toBe(37); });
  it('does not move for a link that shows, or for the bar itself', () => { focus('fine'); focus('menu'); expect(scrolled).toBe(0); });
  it('follows a link that late content pushes away', () => { focus('fine'); place.fine = [700, 744]; grow(); frame(); expect(744 - scrolled).toBe(507); });
  it('never moves the page back after somebody scrolled it', () => {
    for (const own of [new Event('wheel'), new Event('touchmove'), new KeyboardEvent('keydown', { key: 'PageDown' })]) {
      (document.activeElement as HTMLElement).blur(); place.fine = [200, 244]; scrolled = 0; focus('fine');
      document.dispatchEvent(own); place.fine = [700, 744]; grow(); frame(); expect(scrolled).toBe(0);
    }
  });
  it('lets Back and jump links win, but not the scroll a browser makes for the focus', () => {
    focus('fine'); place.fine = [900, 944]; document.dispatchEvent(new Event('scroll')); grow(); frame(); expect(scrolled).toBe(0);
    document.getElementById('low')!.focus(); document.dispatchEvent(new Event('scroll')); frame(); expect(scrolled).toBe(37);
    document.dispatchEvent(new Event('scroll')); place.low = [600, 644]; grow(); frame(); expect(644 - scrolled).toBe(507);
  });
  it('only ever moves up or down', () => {
    focus('low'); expect(Object.keys(vi.mocked(window.scrollBy).mock.calls[0][0] as object).sort()).toEqual(['behavior', 'top']);
  });
  it('never moves under a finger or a mouse', () => {
    document.dispatchEvent(new Event('pointerdown')); focus('low'); document.dispatchEvent(new Event('pointerup')); expect(scrolled).toBe(0);
    (document.activeElement as HTMLElement).blur(); keyboard = false; focus('low'); expect(scrolled).toBe(0);
  });
});
