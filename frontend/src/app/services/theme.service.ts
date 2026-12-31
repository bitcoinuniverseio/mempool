import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { defaultMempoolFeeColors, contrastMempoolFeeColors } from '@app/app.constants';
import { StorageService } from '@app/services/storage.service';
import { StateService } from '@app/services/state.service';
import { invalidateChartChrome } from '@app/shared/chart-theme';

const THEME_KEY = 'theme-preference';

/**
 * The theme for a saved preference. 'light', 'dark' and 'contrast' are choices
 * somebody made. Older versions saved 'default' on every first visit, so that
 * value (like no value) means nobody chose yet: follow the device.
 */
export function themeForPreference(saved: string | null | undefined, deviceIsDark: boolean): string {
  if (saved === 'dark' || saved === 'contrast') { return saved; }
  if (saved === 'light') { return 'default'; }
  return deviceIsDark ? 'dark' : 'default';
}

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  /** Themes offered in the interface. 'default' is the light theme. */
  static readonly PUBLIC_THEMES = ['default', 'dark', 'contrast'];

  style: HTMLLinkElement | null = null;
  theme: string = 'default';
  themeState$: BehaviorSubject<{ theme: string; loading: boolean; }>;
  mempoolFeeColors: string[] = defaultMempoolFeeColors;
  initialLoad: boolean = true;

  constructor(
    private storageService: StorageService,
    private stateService: StateService,
  ) {
    const theme = this.stateService.env.customize?.theme || this.preferredTheme();
    this.themeState$ = new BehaviorSubject({ theme, loading: false });
    if (typeof document !== 'undefined') {
      this.style = document.getElementById('universe-theme-link') as HTMLLinkElement | null;
      document.documentElement.dataset.theme = theme;
    }
    this.apply(theme);
    this.initialLoad = false;
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', (event: StorageEvent) => {
        if (this.stateService.env.customize?.theme) { return; }
        if (event.key !== THEME_KEY) { return; }
        this.followPreference();
      });
      // The device can switch at sunset while the page is open.
      this.deviceDark()?.addEventListener?.('change', () => this.followPreference());
    }
  }

  private deviceDark(): MediaQueryList | null {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;
  }

  private preferredTheme(): string {
    return themeForPreference(this.storageService.getValue(THEME_KEY), !!this.deviceDark()?.matches);
  }

  private followPreference(): void {
    if (this.stateService.env.customize?.theme) { return; }
    const next = this.preferredTheme();
    if (next !== this.theme) {
      this.apply(next);
    }
  }

  /** A choice made in the interface: kept, and stronger than the device setting. */
  choose(theme: string): void {
    if (!this.stateService.env.customize?.theme) {
      this.storageService.setValue(THEME_KEY, theme === 'default' ? 'light' : theme);
    }
    this.apply(theme);
  }

  cycleTheme(): string {
    const idx = ThemeService.PUBLIC_THEMES.indexOf(this.theme);
    const next = ThemeService.PUBLIC_THEMES[(idx + 1) % ThemeService.PUBLIC_THEMES.length];
    this.choose(next);
    return next;
  }

  apply(theme: string): void {
    const preloadedHref = this.style?.getAttribute('href') || '';
    const targetHref = theme === 'default' ? '' : this.getThemeFile(theme);
    if (this.theme === theme && (theme === 'default' ? !this.style : preloadedHref.endsWith(targetHref))) {
      if (this.style && this.style.media !== 'all') {
        this.style.media = 'all';
      }
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = theme;
      }
      return;
    }

    this.theme = theme;
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = theme;
    }
    if (theme === 'default') {
      if (this.style) {
        this.style.remove();
        this.style = null;
      }
      this.mempoolFeeColors = defaultMempoolFeeColors;
      invalidateChartChrome();
      this.themeState$.next({ theme, loading: false });
      return;
    }

    // Load theme stylesheet
    this.themeState$.next({ theme, loading: true });
    try {
      if (!this.style) {
        this.style = document.createElement('link');
        this.style.id = 'universe-theme-link';
        this.style.rel = 'stylesheet';
      }
      // Keep the active theme link at the end of <head> so its custom properties
      // always win the cascade over the base styles.css bundle on reload.
      document.head.appendChild(this.style);

      const finish = () => {
        if (this.style) {
          this.style.media = 'all';
        }
        this.initialLoad = false;
        this.mempoolFeeColors = theme === 'contrast' ? contrastMempoolFeeColors : defaultMempoolFeeColors;
        invalidateChartChrome();
        this.themeState$.next({ theme, loading: false });
      };
      this.style.onload = finish;
      this.style.onerror = () => this.apply('default');
      if (preloadedHref.endsWith(targetHref) && (this.style as any).sheet) {
        finish();
      } else {
        this.style.href = targetHref;
      }
    } catch (err) {
      console.log('failed to apply theme stylesheet: ', err);
      this.apply('default');
    }
  }

  private getThemeFile(theme: string): string {
    const themeFiles = (window as any).__env?.THEME_FILES;
    if (themeFiles?.[theme]) {
      return themeFiles[theme];
    }
    return `${theme}.css`;
  }
}
