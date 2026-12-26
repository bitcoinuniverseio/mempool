import { Injectable, inject } from '@angular/core';
import { DOCUMENT, Location } from '@angular/common';
import { NavigationError } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

const KEY = 'universe.lost-page';
/** A second loss this soon means a fresh load does not help. */
const AGAIN_AFTER_MS = 60_000;

/** True when a page's own file did not arrive, not when the page itself failed. */
export function isLostFile(error: unknown): boolean {
  const { name = '', message = '' } = (error ?? {}) as { name?: string; message?: string };
  return name === 'ChunkLoadError' || /Loading (CSS )?chunk \S+ failed|dynamically imported module|Importing a module script failed/i.test(String(message));
}

/**
 * Each page is its own file. When a release replaced that file while a tab was
 * open, or one request failed, the page stayed blank. A fresh load of the
 * wanted address fixes both. It happens once, so a real outage never turns
 * into a page that keeps reloading.
 */
@Injectable({ providedIn: 'root' })
export class LostPageService {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly location = inject(Location);
  /** The address that could not be opened, for the card that says so. */
  readonly lost$ = new BehaviorSubject<string | null>(null);

  failed(error: unknown, url: string): void {
    if (!isLostFile(error) || !this.window) { return; }
    if (this.window.navigator.onLine !== false && this.firstTime()) { this.open(url); } else { this.lost$.next(url); }
  }
  open(url: string): void { this.window?.location.assign(this.location.prepareExternalUrl(url)); }

  /** Without storage nobody can count, so nothing reloads by itself. */
  private firstTime(): boolean {
    try {
      const last = Number(this.window?.sessionStorage.getItem(KEY)), now = Date.now();
      if (last && now - last < AGAIN_AFTER_MS) { return false; }
      this.window?.sessionStorage.setItem(KEY, String(now));
      return this.window?.sessionStorage.getItem(KEY) === String(now);
    } catch { return false; }
  }
}

/** Given to the router, so that it also sees the very first page. */
export function lostPageHandler(failure: NavigationError): void { inject(LostPageService).failed(failure.error, failure.url); }
