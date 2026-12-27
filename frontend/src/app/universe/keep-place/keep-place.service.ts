import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { NavigationStart, Router, Scroll } from '@angular/router';
import { Subscription } from 'rxjs';

/** How long a page may still grow into place after Back. */
const HOLD_MS = 5000;
/** The visitor moved, or is about to: the page is theirs from here on. */
const TAKEN_OVER = ['wheel', 'touchstart', 'pointerdown', 'keydown'];

/**
 * Keeps the visitor's place after Back and Forward.
 *
 * Angular returns to the old position once, as soon as the page is drawn. A list
 * that is still loading is shorter than it was, so the browser stops at its end
 * and the visitor lands somewhere else. This repeats the position while the page
 * grows, and lets go at the first touch, key or turn of the wheel.
 */
@Injectable({ providedIn: 'root' })
export class KeepPlaceService implements OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly window = this.document.defaultView;
  private events: Subscription | null = null;
  private letGo: (() => void) | null = null;

  start(): void {
    if (!this.window || this.events || typeof ResizeObserver !== 'function') { return; }
    this.events = this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) { this.letGo?.(); }
      // Only Back and Forward carry a position.
      if (event instanceof Scroll && event.position && event.position[1] > 0) { this.hold(event.position[1]); }
    });
  }

  ngOnDestroy(): void {
    this.events?.unsubscribe();
    this.letGo?.();
  }

  private hold(top: number): void {
    this.letGo?.();
    // The body is as tall as the window. What grows is inside it.
    const app = this.document.querySelector('app-root');
    if (!app) { return; }
    this.zone.runOutsideAngular(() => {
      const page = this.window!;
      const grown = new ResizeObserver(() => {
        if (Math.abs(page.scrollY - top) > 1) { page.scrollTo({ top, behavior: 'instant' as ScrollBehavior }); }
      });
      const stop = (): void => {
        grown.disconnect();
        page.clearTimeout(timer);
        TAKEN_OVER.forEach(name => this.document.removeEventListener(name, stop, { capture: true }));
        this.letGo = null;
      };
      const timer = page.setTimeout(stop, HOLD_MS);
      TAKEN_OVER.forEach(name => this.document.addEventListener(name, stop, { capture: true, passive: true }));
      this.letGo = stop;
      grown.observe(app);
    });
  }
}
