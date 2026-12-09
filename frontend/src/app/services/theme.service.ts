import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { defaultMempoolFeeColors, contrastMempoolFeeColors } from '@app/app.constants';
import { StorageService } from '@app/services/storage.service';
import { StateService } from '@app/services/state.service';
import { invalidateChartChrome } from '@app/shared/chart-theme';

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
    let theme = this.stateService.env.customize?.theme || this.storageService.getValue('theme-preference') || 'default';
    // theme preference must be a valid known public theme. 'default' is light,
    // which lives on :root so it needs no stylesheet and cannot flash.
    if (!this.stateService.env.customize?.theme && !ThemeService.PUBLIC_THEMES.includes(theme)) {
      theme = 'default';
      this.storageService.setValue('theme-preference', 'default');
    }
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
        if (event.key !== 'theme-preference') { return; }
        const nextTheme = event.newValue && ThemeService.PUBLIC_THEMES.includes(event.newValue)
          ? event.newValue
          : 'default';
        if (nextTheme !== this.theme) {
          this.apply(nextTheme);
        }
      });
    }
  }

  cycleTheme(): string {
    const idx = ThemeService.PUBLIC_THEMES.indexOf(this.theme);
    const next = ThemeService.PUBLIC_THEMES[(idx + 1) % ThemeService.PUBLIC_THEMES.length];
    this.apply(next);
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
      if (!this.stateService.env.customize?.theme) {
        this.storageService.setValue('theme-preference', theme);
      }
      this.mempoolFeeColors = defaultMempoolFeeColors;
      invalidateChartChrome();
      this.themeState$.next({ theme, loading: false });
      return;
    }

    // Load theme stylesheet
    if (!this.stateService.env.customize?.theme) {
      this.storageService.setValue('theme-preference', theme);
    }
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
