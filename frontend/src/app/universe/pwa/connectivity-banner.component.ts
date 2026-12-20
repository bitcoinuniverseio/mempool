import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AsyncPipe, CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, Observable, combineLatest, map } from 'rxjs';
import { PwaService } from './pwa.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const INSTALL_DISMISS_KEY = 'universe.pwa.install-dismissed';
const VISITS_KEY = 'universe.pwa.visits';
const VISIT_SEEN_KEY = 'universe.pwa.visit-counted';
/** The install offer waits for a returning visitor instead of greeting everyone. */
export const INSTALL_AFTER_VISITS = 3;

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
  private readonly installDismissed$ = new BehaviorSubject<boolean>(this.readDismissed() || this.countVisit() < INSTALL_AFTER_VISITS);

  readonly state$: Observable<BannerState> = combineLatest([
    this.pwa.offline$,
    this.pwa.updateReady$,
    this.pwa.installable$,
    this.installDismissed$,
  ]).pipe(map(([offline, update, install, dismissed]) => bannerState(offline, update, install && !dismissed)));

  private readDismissed(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(INSTALL_DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  }

  /** Counts one visit per browser session and returns the running total. */
  private countVisit(): number {
    try {
      if (typeof localStorage === 'undefined' || typeof sessionStorage === 'undefined') {return 0;}
      let visits = Number(localStorage.getItem(VISITS_KEY)) || 0;
      if (!sessionStorage.getItem(VISIT_SEEN_KEY)) {
        visits += 1;
        localStorage.setItem(VISITS_KEY, String(visits));
        sessionStorage.setItem(VISIT_SEEN_KEY, '1');
      }
      return visits;
    } catch {
      return 0;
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
