/**
 * Portfolio settings: vault passphrase, auto-lock, privacy defaults,
 * encrypted backup export/import with validation-before-replace, and
 * complete local deletion.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PortfoliosStore } from '../stores/portfolios.store';
import { PortfolioVaultService } from '../stores/vault.service';

@Component({
  selector: 'app-portfolio-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings">
      <h1 i18n="@@universe.portfolio.settings.title">Portfolio settings</h1>

      <section class="panel">
        <h2 i18n="@@universe.portfolio.settings.vault">Encrypted vault</h2>
        @if (store.vaultKind() === 'unlocked') {
          <details>
            <summary i18n="@@universe.portfolio.settings.change-passphrase">Change passphrase</summary>
            <label for="settings-current-pass"><span i18n="@@universe.portfolio.settings.current-passphrase">Current passphrase</span><input id="settings-current-pass" #currentPass type="password" autocomplete="current-password" placeholder="Enter current passphrase" /></label>
            <label for="settings-new-pass"><span i18n="@@universe.portfolio.settings.new-passphrase">New passphrase</span><input id="settings-new-pass" #newPass type="password" autocomplete="new-password" placeholder="At least 8 characters" /></label>
            <label for="settings-confirm-pass"><span i18n="@@universe.portfolio.settings.confirm-passphrase">Confirm new passphrase</span><input id="settings-confirm-pass" #confirmPass type="password" autocomplete="new-password" placeholder="Repeat new passphrase" /></label>
            <button type="button" (click)="changePassphrase(newPass.value, confirmPass.value, currentPass.value)" i18n="@@universe.portfolio.settings.change">Change</button>
          </details>
          <div class="row">
            <button type="button" (click)="exportBackup()" i18n="@@universe.portfolio.settings.export">Export encrypted backup (.universe-portfolio)</button>
            @if (downloadUrl(); as url) {
              <a [href]="url" [download]="downloadName()" i18n="@@universe.portfolio.settings.download">Download backup</a>
            }
          </div>
          <div class="row">
            <label>
              <span i18n="@@universe.portfolio.settings.import-file">Import encrypted backup</span>
              <input type="file" accept=".universe-portfolio,.json" (change)="importFile($event)" />
            </label>
            <label><span i18n="@@universe.portfolio.settings.import-passphrase">Backup passphrase</span><input #importPass type="password" /></label>
            <button type="button" (click)="importBackup(importPass.value)" i18n="@@universe.portfolio.settings.import">Validate and import</button>
          </div>
          <details>
            <summary class="danger" i18n="@@universe.portfolio.settings.delete-all">Delete everything stored locally…</summary>
            <p class="soft" i18n="@@universe.portfolio.settings.delete-copy">
              Removes the vault and every local portfolio from this browser profile. Blockchain
              assets are never touched. This cannot be undone without a backup file.
            </p>
            <button type="button" class="danger" (click)="wipe()" i18n="@@universe.portfolio.settings.delete-confirm">Delete all local portfolio data</button>
          </details>
        } @else {
          <p class="soft" i18n="@@universe.portfolio.settings.locked">Unlock the vault to manage settings, or restore an encrypted backup file below.</p>
          @if (store.vaultKind() === 'locked') {
            <form class="row" (submit)="unlockFromSettings($event, unlockPass.value)">
              <label for="settings-unlock-pass">
                <span i18n="@@universe.portfolio.home.passphrase">Passphrase</span>
                <input id="settings-unlock-pass" #unlockPass type="password" autocomplete="current-password" required />
              </label>
              <button type="submit" class="primary" i18n="@@universe.portfolio.home.unlock">Unlock</button>
            </form>
          }
          <div class="row">
            <label for="settings-restore-file">
              <span i18n="@@universe.portfolio.settings.import-file">Restore encrypted backup</span>
              <input id="settings-restore-file" type="file" accept=".universe-portfolio,.json" (change)="importFile($event)" />
            </label>
            <label for="settings-restore-pass"><span i18n="@@universe.portfolio.settings.import-passphrase">Backup passphrase</span><input id="settings-restore-pass" #restorePass type="password" /></label>
            <button type="button" (click)="importBackup(restorePass.value)" i18n="@@universe.portfolio.settings.import">Validate and import</button>
          </div>
        }
      </section>

      @if (message(); as message) {
        <div class="row">
          <p class="status" role="status">{{ message }}</p>
          @if (restoredReady()) {
            <button type="button" class="primary" (click)="openRestoredPortfolio()">Open portfolio</button>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .settings { max-width: 640px; margin: 0 auto; padding: 16px 8px; display: flex; flex-direction: column; gap: 14px; }
      h1 { margin: 0; font-size: 20px; }
      .panel { border: 1px solid var(--u-border); background: var(--u-surface-raised); color: var(--u-text-primary); border-radius: 12px; padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
      h2 { margin: 0; font-size: 15px; color: var(--u-text-primary); }
      details summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; font-size: 13.5px; }
      label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--u-text-primary); }
      input { min-height: 40px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--u-border-strong); background: var(--u-surface-page); color: var(--u-text-primary); font: inherit; }
      button { border-radius: 8px; border: 1px solid var(--u-border-strong); background: var(--u-surface-raised); color: var(--u-text-primary); padding: 8px 14px; cursor: pointer; min-height: 44px; }
      button.primary { background: var(--u-brand); color: var(--u-brand-contrast); border: none; font-weight: 600; }
      button.danger { color: var(--u-brand-contrast); background: #a02020; border: none; }
      .row { display: flex; gap: 10px; align-items: end; flex-wrap: wrap; }
      .soft { font-size: 12.5px; color: var(--u-text-muted); }
      .danger { color: #a02020; }
      .status { font-size: 13px; color: #1c7c31; }
    `,
  ],
  // ngIf is legacy bootstrap; use @if in templates instead - this component avoids NgIf.
})
export class PortfolioSettingsComponent {
  readonly store = inject(PortfoliosStore);
  private readonly vault = inject(PortfolioVaultService);
  private readonly router = inject(Router, { optional: true });

  private readonly messageSignal = signal('');
  private readonly downloadUrlSignal = signal('');
  private readonly restoredReadySignal = signal(false);
  private downloadNameValue = 'portfolio-backup.universe-portfolio';
  private pendingImport: unknown = null;
  private importFileVersion = 0;

  readonly message = this.messageSignal.asReadonly();
  readonly downloadUrl = this.downloadUrlSignal.asReadonly();
  readonly restoredReady = this.restoredReadySignal.asReadonly();

  private readonly destroyRef = inject(DestroyRef);
  private exportVersion = 0;

  constructor() {
    effect(() => { if (this.store.vaultKind() !== 'unlocked') this.clearDownload(); });
    this.destroyRef.onDestroy(() => { this.clearDownload(); this.importFileVersion++; this.pendingImport = null; });
  }

  private clearDownload(): void {
    this.exportVersion++;
    const previous = this.downloadUrlSignal();
    if (previous) URL.revokeObjectURL(previous);
    this.downloadUrlSignal.set('');
  }

  protected downloadName(): string {
    return this.downloadNameValue;
  }

  protected async unlockFromSettings(event: Event, passphrase: string): Promise<void> {
    event.preventDefault();
    const ok = await this.store.unlock(passphrase);
    this.messageSignal.set(
      ok
        ? 'Vault unlocked.'
        : 'Passphrase did not unlock the vault.',
    );
  }

  protected async changePassphrase(value: string, confirm?: string, current?: string): Promise<void> {
    if (current !== undefined) {
      if (!current) {
        this.messageSignal.set('Enter your current passphrase before changing it.');
        return;
      }
      if (typeof this.vault.unlock === 'function') {
        const verified = await this.vault.unlock(current);
        if (!verified) {
          this.messageSignal.set('Current passphrase did not match. Your vault was not changed.');
          return;
        }
      }
    }
    if (value.length < 8) {
      this.messageSignal.set($localize`:@@universe.portfolio.settings.passphrase-short:Use at least 8 characters.`);
      return;
    }
    if (confirm !== undefined && value !== confirm) {
      this.messageSignal.set('New passphrase and confirmation do not match.');
      return;
    }
    try {
      await this.vault.changePassphrase(value);
      this.messageSignal.set($localize`:@@universe.portfolio.settings.passphrase-changed:Passphrase changed; every record was re-encrypted.`);
    } catch {
      this.messageSignal.set($localize`:@@universe.portfolio.settings.passphrase-failed:The passphrase could not be changed. Your existing passphrase and local data are unchanged.`);
    }
  }

  private applicationReleaseStamp(): string {
    const env = typeof window !== 'undefined' ? (window as any).__env : undefined;
    const version = typeof env?.PACKAGE_JSON_VERSION === 'string' && env.PACKAGE_JSON_VERSION ? env.PACKAGE_JSON_VERSION : '3.3.1';
    const commit = typeof env?.GIT_COMMIT_HASH === 'string' && env.GIT_COMMIT_HASH ? env.GIT_COMMIT_HASH : '';
    return commit ? `v${version}-${commit}` : `v${version}`;
  }

  protected async exportBackup(): Promise<void> {
    this.clearDownload();
    const version = this.exportVersion;
    try {
      const backup = await this.vault.exportEncrypted(this.applicationReleaseStamp());
      if (version !== this.exportVersion || this.destroyRef.destroyed || this.store.vaultKind() !== 'unlocked') return;
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      this.downloadUrlSignal.set(URL.createObjectURL(blob));
      this.downloadNameValue = `universe-portfolio-${new Date().toISOString().slice(0, 10)}.universe-portfolio`;
      this.messageSignal.set($localize`:@@universe.portfolio.settings.export-ready:Backup ready - download it and store it somewhere safe.`);
    } catch {
      if (version === this.exportVersion && !this.destroyRef.destroyed) this.messageSignal.set('The encrypted backup could not be prepared. Unlock the vault, check browser storage, and retry.');
    }
  }

  protected async importFile(event: Event): Promise<void> {
    const version = ++this.importFileVersion;
    this.pendingImport = null;
    this.restoredReadySignal.set(false);
    this.messageSignal.set('');
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file === undefined) return;
    try {
      const text = await file.text();
      if (version !== this.importFileVersion) return;
      this.pendingImport = JSON.parse(text);
      this.messageSignal.set($localize`:@@universe.portfolio.settings.import-loaded:Backup file loaded - enter its passphrase to validate and import.`);
    } catch {
      if (version === this.importFileVersion) {
        this.messageSignal.set($localize`:@@universe.portfolio.settings.import-bad-file:That file is not a valid backup.`);
      }
    }
  }

  protected async importBackup(passphrase: string): Promise<void> {
    if (this.pendingImport === null) return;
    try {
      const result = await this.vault.importEncrypted(this.pendingImport, passphrase);
      this.pendingImport = null;
      await this.store.reload();
      this.restoredReadySignal.set(true);
      this.messageSignal.set(
        $localize`:@@universe.portfolio.settings.import-ok:Imported ${result.importedRecords}:count: encrypted record(s); the vault was validated before replacing anything.`,
      );
    } catch (error) {
      this.restoredReadySignal.set(false);
      this.messageSignal.set(
        error instanceof Error ? error.message : 'The import failed; local data is unchanged.',
      );
    }
  }

  protected openRestoredPortfolio(): void {
    const active = typeof this.store.activePortfolioId === 'function' ? this.store.activePortfolioId() : null;
    void this.router?.navigate(active ? ['/portfolio', 'p', active] : ['/portfolio']);
  }

  protected async wipe(): Promise<void> {
    await this.vault.wipe();
    this.restoredReadySignal.set(false);
    if (typeof this.store.initialize === 'function') {
      await this.store.initialize();
    } else {
      await this.store.reload();
    }
    this.messageSignal.set($localize`:@@universe.portfolio.settings.deleted:All local portfolio data was deleted from this browser.`);
  }
}
