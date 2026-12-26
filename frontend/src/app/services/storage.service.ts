import { Injectable } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { forgetRecent, remembersRecent } from '@app/shared/privacy/browser-data';

/** Ranges the charts start with. */
const WINDOW_DEFAULTS: Readonly<Record<string, string>> = { graphWindowPreference: '2h', miningWindowPreference: '1w' };
/** Stored by earlier versions without anybody asking for it. */
export const RETIRED_KEYS = ['referralCode', 'universe.pwa.visits'];

function defaultFor(key: string): string | undefined {
  switch (key) {
    case 'theme-preference': return 'default';
    case 'audit-preference': return 'show';
    // Time runs the other way in right-to-left languages.
    case 'time-preference-ltr': return /^\/(ar|fa|he)(\/|$)/.test(window.location.pathname) ? 'true' : 'false';
    default: return WINDOW_DEFAULTS[key];
  }
}

function removeRetiredKeys(): void {
  try { RETIRED_KEYS.forEach(key => localStorage.removeItem(key)); } catch { /* storage is off, so nothing is kept */ }
  // Earlier versions remembered opened pages without asking.
  if (!remembersRecent()) { forgetRecent(); }
}

@Injectable({
  providedIn: 'root'
})
export class StorageService {
  /** What a link like graphs#1w asks for. It counts for this visit only: opening a link is not a choice to remember. */
  private readonly asked = new Map<string, string>();

  constructor(private router: Router, private route: ActivatedRoute) {
    const span = window.location.hash.replace('#', '');
    if (span && window.location.pathname.includes('graphs')) { this.asked.set('graphWindowPreference', span); }
    if (span && window.location.pathname.includes('pools')) { this.asked.set('miningWindowPreference', span); }
    removeRetiredKeys();
  }

  getValue(key: string): string {
    try {
      return this.asked.get(key) ?? localStorage.getItem(key) ?? WINDOW_DEFAULTS[key] ?? null;
    } catch (e) {
      console.log(e);
      return WINDOW_DEFAULTS[key] ?? '';
    }
  }

  /** Nothing is stored for somebody who changed nothing: a default is only written over an earlier choice. */
  setValue(key: string, value: any): void {
    this.asked.delete(key);
    try {
      if (localStorage.getItem(key) === null && String(value) === defaultFor(key)) { return; }
      localStorage.setItem(key, value);
    } catch (e) {
      console.log(e);
    }
  }

  removeItem(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.log(e);
    }
  }

  getAuth(): any | null {
    try {
      return JSON.parse(localStorage.getItem('auth'));
    } catch(e) {
      return null;
    }
  }
}
