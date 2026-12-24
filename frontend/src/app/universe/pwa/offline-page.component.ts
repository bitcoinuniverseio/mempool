import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { AsyncPipe, CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PwaService, StorageReport } from './pwa.service';
import { formatBytes } from './storage-format';

/** Shown once when it is made, so losing it here loses it for good. */
const OWNER_KEY = 'universe.intelligence.owner-key';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * The offline page, and with it the controls for everything this explorer
 * keeps on this device.
 *
 * This document is captured by the service worker at install, which is what
 * makes it openable with no network at all. It states what stored means,
 * shows the storage the browser reports, and offers every deletion as a
 * separate named action, because "clear everything" as one unlabeled lever is
 * how a visitor loses a workspace they meant to keep.
 */
@Component({
  selector: 'app-universe-offline-page',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterLink, AsyncPipe],
  templateUrl: './offline-page.component.html',
  styleUrls: ['./offline-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfflinePageComponent {
  private readonly pwa = inject(PwaService);

  readonly offline$ = this.pwa.offline$;
  readonly updateReady$ = this.pwa.updateReady$;
  readonly installable$ = this.pwa.installable$;
  readonly storage$ = this.pwa.storage$;
  readonly supported = this.pwa.supported;

  /** Results of each deletion, stated once and never summed into spinners. */
  readonly deletedStored = signal<boolean | null>(null);
  readonly deletedPersonal = signal<number | null>(null);

  /** Deleting what a person saved is asked twice; clearing copies is not. */
  readonly asking = signal(false);
  readonly hasKey = signal(false);

  @ViewChild('keepButton') keepButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('ask') ask?: ElementRef<HTMLButtonElement>;

  constructor() {
    this.pwa.refreshStorage();
  }

  async deleteStored(): Promise<void> {
    this.deletedStored.set(await this.pwa.clearStoredData());
    this.pwa.refreshStorage();
  }

  used(report: StorageReport): string {
    if (report.usageBytes === null) { return 'Size not known.'; }
    const used = formatBytes(report.usageBytes);
    return report.quotaBytes ? `${used} of ${formatBytes(report.quotaBytes)}` : used;
  }

  askFirst(): void {
    this.deletedPersonal.set(null);
    this.hasKey.set(holdsKey());
    this.asking.set(true);
    setTimeout(() => this.keepButton?.nativeElement.focus());
  }

  keep(): void {
    this.asking.set(false);
    setTimeout(() => this.ask?.nativeElement.focus());
  }

  deletePersonal(): void {
    this.asking.set(false);
    this.deletedPersonal.set(this.pwa.clearLocalPersonalData());
  }

  applyUpdate(): void {
    this.pwa.applyUpdate();
  }

  async install(): Promise<void> {
    await this.pwa.promptInstall();
  }
}

function holdsKey(): boolean {
  try {
    // Each network keeps its own key under a longer name.
    return typeof localStorage !== 'undefined'
      && Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).some((name) => !!name?.startsWith(OWNER_KEY));
  } catch {
    return false;
  }
}
