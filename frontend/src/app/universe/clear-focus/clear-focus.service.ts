import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/** Space left around the control, so its focus ring shows as well. */
const GAP = 8;
/** Of something taller than the free space, at least this much has to show. */
const SOME = 44;

export interface Band { readonly top: number; readonly bottom: number }

/**
 * How far the page has to move so that a control sits between the header and
 * the bottom bar. Zero when it already does. Positive moves the page down.
 */
export function moveFor(control: Band, free: Band): number {
  const room = free.bottom - free.top, height = control.bottom - control.top;
  if (height <= 0 || room <= 0) { return 0; }
  if (height > room) {
    // It can never fit. Its start has to show, and that is all.
    const shows = Math.min(control.bottom, free.bottom) - Math.max(control.top, free.top);
    return shows >= Math.min(SOME, room, height) ? 0 : Math.round(control.top - free.top);
  }
  // With little to spare, the same small gap on both sides.
  const gap = Math.min(GAP, Math.floor((room - height) / 2));
  if (control.bottom > free.bottom) { return Math.ceil(control.bottom + gap - free.bottom); }
  if (control.top < free.top) { return Math.floor(control.top - gap - free.top); }
  return 0;
}

/**
 * Keeps the control in focus out from under the header and the bottom bar.
 *
 * The stylesheet asks browsers for this with scroll-padding and scroll-margin.
 * Firefox still leaves a control where it is when any part of it shows, even
 * if the bar covers the rest, and no browser follows a control that content
 * arriving later pushes away. So the page moves by exactly what is missing.
 *
 * Only for someone using a keyboard. A finger or a mouse never makes the page
 * jump, and a page somebody scrolled themselves stays where they left it.
 */
@Injectable({ providedIn: 'root' })
export class ClearFocusService implements OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly window = this.document.defaultView;
  private readonly stops: (() => void)[] = [];
  private kept: Element | null = null;
  private pressed = false;
  private frame = 0;

  start(): void {
    if (!this.window || this.stops.length) { return; }
    this.zone.runOutsideAngular(() => {
      this.on('pointerdown', () => { this.pressed = true; this.kept = null; });
      for (const end of ['pointerup', 'pointercancel']) { this.on(end, () => { this.pressed = false; }); }
      for (const own of ['wheel', 'touchmove']) { this.on(own, () => { this.kept = null; }); }
      this.on('keydown', (event) => {
        // These scroll the page on purpose.
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes((event as KeyboardEvent).key)) { this.kept = null; }
      });
      // Back, a jump link or a script moved the page away: that wins. The scroll
      // a browser makes for the focus itself comes while a frame is waiting.
      this.on('scroll', () => {
        if (this.kept && !this.frame && moveFor(this.kept.getBoundingClientRect(), this.free())) { this.kept = null; }
      });
      this.on('focusin', (event) => {
        const control = event.target as Element;
        this.kept = !this.pressed && this.byKeyboard(control) && !this.pinned(control) ? control : null;
        this.soon();
      });
      if (typeof ResizeObserver === 'function') {
        const grown = new ResizeObserver(() => this.soon());
        grown.observe(this.document.body);
        // The body is as tall as the window. What grows is inside it.
        const app = this.document.querySelector('app-root');
        if (app) { grown.observe(app); }
        this.stops.push(() => grown.disconnect());
      }
    });
  }

  ngOnDestroy(): void {
    this.stops.splice(0).forEach((stop) => stop());
    if (this.frame) { this.window?.cancelAnimationFrame(this.frame); }
  }

  private on(name: string, listener: (event: Event) => void): void {
    this.document.addEventListener(name, listener, { capture: true, passive: true });
    this.stops.push(() => this.document.removeEventListener(name, listener, { capture: true }));
  }

  /** After the browser's own scroll, once per frame. */
  private soon(): void {
    if (!this.kept || this.frame) { return; }
    this.frame = this.window!.requestAnimationFrame(() => { this.frame = 0; this.clear(); });
  }

  private clear(): void {
    const control = this.kept;
    if (!control || control !== this.document.activeElement) { this.kept = null; return; }
    const by = moveFor(control.getBoundingClientRect(), this.free());
    // Instantly: an animated scroll would still be under way at the next Tab.
    if (by) { this.window!.scrollBy({ top: by, behavior: 'instant' as ScrollBehavior }); }
  }

  /** What the header and the bottom bar leave free. */
  private free(): Band {
    const header = this.layer('.site-header', ['sticky', 'fixed']), bar = this.layer('.primary-nav', ['fixed']);
    return { top: Math.max(0, header?.bottom ?? 0), bottom: bar?.top ?? this.window!.innerHeight };
  }

  private layer(selector: string, positions: string[]): DOMRect | null {
    const element = this.document.querySelector(selector);
    if (!element || !positions.includes(this.window!.getComputedStyle(element).position)) { return null; }
    const box = element.getBoundingClientRect();
    return box.height > 0 ? box : null;
  }

  private byKeyboard(control: Element): boolean {
    try { return control.matches(':focus-visible'); } catch { return true; }
  }

  /** Header, bar and dialogs do not move with the page. */
  private pinned(control: Element): boolean {
    for (let at: Element | null = control; at && at !== this.document.body; at = at.parentElement) {
      if (['fixed', 'sticky'].includes(this.window!.getComputedStyle(at).position)) { return true; }
    }
    return false;
  }
}
