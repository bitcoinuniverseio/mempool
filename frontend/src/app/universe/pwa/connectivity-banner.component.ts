import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, CommonModule } from '@angular/common';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, distinctUntilChanged, filter, map, scan, startWith } from 'rxjs';
import { PwaService } from './pwa.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const INSTALL_DISMISS_KEY = 'universe.pwa.install-dismissed';
/** The install offer waits until somebody has looked around. Counted in memory: visits are not recorded. */
export const INSTALL_AFTER_PAGES = 5;

/**
 * What the interface says about this browser's own state.
 *
 * The explorer's subject is the chain; this banner's subject is the window it
 * is being read in. Three facts can be worth saying, and no more:
 *
 * - the network is gone, so every page is the last captured one;
 * - a newer build is waiting, and applying it is the visitor's call;
 * - the browser offers installation, and this surface offers it politely.
 *
 * None of the three is ever shown as a number about the chain, and none of
 * the three interrupts what the visitor is reading.
 */

export type BannerState = 'offline' | 'update' | 'install' | null;

export function bannerState(
  offline: boolean,
  updateReady: boolean,
  installable: boolean,
): BannerState {
  if (offline) { return 'offline'; }
  if (updateReady) { return 'update'; }
  if (installable) { return 'install'; }
  return null;
}

@Component({
  selector: 'app-universe-connectivity-banner',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterLink, AsyncPipe],
  templateUrl: './connectivity-banner.component.html',
  styleUrls: ['./connectivity-banner.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectivityBannerComponent {
  private readonly pwa = inject(PwaService);
  private readonly installDismissed$ = new BehaviorSubject<boolean>(this.readDismissed());
  private readonly lookedAround$ = inject(Router).events.pipe(
    filter(event => event instanceof NavigationEnd), scan(pages => pages + 1, 0), map(pages => pages >= INSTALL_AFTER_PAGES), startWith(false), distinctUntilChanged());

  readonly state$: Observable<BannerState> = combineLatest([
    this.pwa.offline$,
    this.pwa.updateReady$,
    this.pwa.installable$,
    this.installDismissed$,
    this.lookedAround$,
  ]).pipe(map(([offline, update, install, dismissed, lookedAround]) => bannerState(offline, update, install && !dismissed && lookedAround)));

  private readDismissed(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(INSTALL_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  }

  dismissInstall(): void {
    this.installDismissed$.next(true);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(INSTALL_DISMISS_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }
  }

  applyUpdate(): void {
    this.pwa.applyUpdate();
  }

  async install(): Promise<void> {
    await this.pwa.promptInstall();
  }
}
