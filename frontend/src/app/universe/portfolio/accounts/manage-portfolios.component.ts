/**
 * Manage portfolios: create, rename, duplicate settings, archive, restore,
 * delete with an explicit explanation, switch, set default.
 */

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PortfoliosStore } from '../stores/portfolios.store';
import { findDuplicateAddresses, newLocalId } from '../stores/portfolio-model';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-manage-portfolios',
  standalone: true,
  imports: [RelativeUrlPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="manage">
      <header class="head">
        <h1 i18n="@@universe.portfolio.manage.title">Manage portfolios</h1>
        <a [routerLink]="'/portfolio/settings' | relativeUrl" i18n="@@universe.portfolio.manage.settings">Settings</a>
        <a class="primary" [routerLink]="'/portfolio/new' | relativeUrl" i18n="@@universe.portfolio.manage.new">New portfolio</a>
      </header>

      @if (store.vaultKind() !== 'unlocked') {
        <div class="locked-banner">
          <p class="soft" i18n="@@universe.portfolio.manage.locked">
            The vault is locked. Unlock your vault to view or manage stored portfolios.
          </p>
          <a class="primary" [routerLink]="'/portfolio/settings' | relativeUrl" i18n="@@universe.portfolio.manage.unlock-link">Unlock vault</a>
        </div>
      }

      <ul class="list">
        @for (portfolio of store.portfolios(); track portfolio.id) {
          <li>
            <div class="row">
              <div class="info">
                @if (renaming() === portfolio.id) {
                  <div class="rename-inline">
                    <input #renameInput type="text" [value]="portfolio.name" (keydown.enter)="confirmRename(portfolio.id, renameInput.value)" (keydown.escape)="cancelRename()" />
                    <button type="button" (click)="confirmRename(portfolio.id, renameInput.value)" i18n="@@universe.portfolio.manage.save">Save</button>
                    <button type="button" (click)="cancelRename()" i18n="@@universe.portfolio.manage.cancel">Cancel</button>
                  </div>
                  @if (renameError()) {
                    <p class="warning" role="alert">{{ renameError() }}</p>
                  }
                } @else {
                  <strong>{{ portfolio.name }}</strong>
                  <span class="meta">
                    {{ portfolio.accounts.length }} account(s)
                    @if (portfolio.archived) { · <span i18n="@@universe.portfolio.manage.archived">archived</span> }
                  </span>
                }
              </div>
              <div class="actions">
                @if (!portfolio.archived) {
                  <a [routerLink]="['/portfolio/p' | relativeUrl, portfolio.id, 'overview']" i18n="@@universe.portfolio.manage.open">Open</a>
                }
                <button type="button" (click)="renaming.set(portfolio.id)" i18n="@@universe.portfolio.manage.rename">Rename</button>
                <button type="button" (click)="duplicate(portfolio)" i18n="@@universe.portfolio.manage.duplicate">Duplicate</button>
                <button type="button" (click)="toggleArchive(portfolio)">
                  {{ portfolio.archived ? restoreLabel() : archiveLabel() }}
                </button>
                <button type="button" class="danger" (click)="confirmDelete(portfolio.id)" i18n="@@universe.portfolio.manage.delete">Delete…</button>
              </div>
            </div>
            @if (findDuplicateAddresses(portfolio).length > 0) {
              <p class="warning" role="note" i18n="@@universe.portfolio.manage.duplicates">
                Some addresses appear under more than one account - aggregation counts them once.
              </p>
            }
          </li>
        }
      </ul>

      @if (deleting(); as id) {
        <div class="dialog" role="alertdialog" aria-labelledby="delete-title">
          <div class="dialog-panel">
            <h2 id="delete-title" i18n="@@universe.portfolio.manage.delete-title">Delete "{{ deletingPortfolioName() }}"?</h2>
            <p i18n="@@universe.portfolio.manage.delete-copy">
              This removes the local portfolio definition for <strong>{{ deletingPortfolioName() }}</strong>, its accounts, labels, views, and
              snapshots from the encrypted vault on this device. Your blockchain assets are
              untouched - this deletes only what this browser stored.
            </p>
            @if (deleteError()) { <p role="alert">{{ deleteError() }}</p> }
            <div class="actions">
              <button type="button" class="danger" [disabled]="deleteBusy()" (click)="confirmDeleteStep2()" i18n="@@universe.portfolio.manage.delete-confirm">Delete local data</button>
              <button type="button" [disabled]="deleteBusy()" (click)="deleting.set('')" i18n="@@universe.portfolio.manage.cancel">Cancel</button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .manage { max-width: 760px; margin: 0 auto; padding: 16px 8px; display: flex; flex-direction: column; gap: 14px; }
      .head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
      h1 { margin: 0; font-size: 20px; }
      a.primary { background: var(--u-brand); color: var(--u-brand-contrast); text-decoration: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; min-height: 44px; display: inline-flex; align-items: center; }
      .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
      .row { display: flex; justify-content: space-between; gap: 12px; align-items: center; flex-wrap: wrap; border: 1px solid var(--u-separator, rgba(0,0,0,0.08)); border-radius: 12px; padding: 12px 14px; }
      .info strong { font-size: 14.5px; }
      .meta { display: block; font-size: 12.5px; color: var(--u-fg-soft, inherit); }
      .actions { display: flex; gap: 6px; flex-wrap: wrap; }
      .actions a, .actions button { min-height: 36px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--u-separator, rgba(0,0,0,0.12)); background: transparent; cursor: pointer; font-size: 12.5px; display: inline-flex; align-items: center; }
      .actions a { text-decoration: none; }
      .actions .danger { color: #a02020; }
      input { min-height: 40px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--u-separator, rgba(0,0,0,0.16)); font: inherit; }
      .warning { font-size: 12.5px; color: #8a6100; margin: 6px 4px 0; }
      .dialog { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 100; padding: 16px; }
      .dialog-panel { background: var(--u-surface-raised); color: var(--u-text-primary); border: 1px solid var(--u-border); border-radius: 14px; padding: 22px; max-width: 460px; }
      .dialog h2 { margin: 0 0 8px; font-size: 16px; }
      .actions { display: flex; gap: 10px; margin-top: 14px; }
      .actions button { border-radius: 8px; border: 1px solid var(--u-separator, rgba(0,0,0,0.14)); background: transparent; padding: 8px 14px; cursor: pointer; min-height: 44px; }
      .actions .danger { color: #fff; background: #a02020; border: none; }
      .rename-inline { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .rename-inline button { min-height: 36px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--u-border); background: var(--u-surface-sunken); color: var(--u-text-primary); cursor: pointer; font-size: 12.5px; }
      .soft { color: var(--u-fg-soft, inherit); font-size: 13px; }
    `,
  ],
})
export class ManagePortfoliosComponent {
  readonly store = inject(PortfoliosStore);
  private readonly router = inject(Router);

  readonly renaming = signal('');
  readonly renameError = signal('');
  readonly deleting = signal('');
  readonly deletingPortfolioName = computed(() => {
    const id = this.deleting();
    return this.store.portfolios().find((p) => p.id === id)?.name ?? 'this portfolio';
  });
  readonly deleteBusy = signal(false);
  readonly deleteError = signal('');

  protected findDuplicateAddresses = findDuplicateAddresses;

  protected archiveLabel(): string {
    return $localize`:@@universe.portfolio.manage.archive:Archive`;
  }

  protected restoreLabel(): string {
    return $localize`:@@universe.portfolio.manage.restore:Restore`;
  }

  protected cancelRename(): void {
    this.renameError.set('');
    this.renaming.set('');
  }

  protected async confirmRename(id: string, name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      this.renameError.set($localize`:@@universe.portfolio.manage.rename-blank:Portfolio name cannot be blank.`);
      return;
    }
    this.renameError.set('');
    await this.store.updatePortfolio(id, (portfolio) => ({ ...portfolio, name: trimmed }));
    this.renaming.set('');
  }

  protected async duplicate(portfolio: { id: string; name: string }): Promise<void> {
    const source = this.store.portfolios().find((candidate) => candidate.id === portfolio.id);
    if (source === undefined) return;
    const copy = await this.store.createPortfolio(`${source.name} - copy`);
    const clonedAccounts = source.accounts.map((account) => ({
      ...account,
      id: newLocalId(),
      addresses: [...account.addresses],
      tags: [...account.tags],
    }));
    const clonedManualEntries = (source.manualEntries ?? []).map((entry) => ({
      ...entry,
      id: newLocalId(),
    }));
    await this.store.updatePortfolio(copy.id, (current) => ({
      ...current,
      accounts: clonedAccounts,
      manualEntries: clonedManualEntries,
      annotations: { ...source.annotations },
      groups: [...source.groups],
      tags: [...source.tags],
      quoteCurrency: source.quoteCurrency,
      privacy: { ...source.privacy },
      snapshotPolicy: { ...source.snapshotPolicy },
    }));
  }

  protected async toggleArchive(portfolio: { id: string; archived: boolean }): Promise<void> {
    await this.store.updatePortfolio(portfolio.id, (current) => ({
      ...current,
      archived: !current.archived,
    }));
  }

  protected confirmDelete(id: string): void {
    this.deleteError.set('');
    this.deleting.set(id);
  }

  protected async confirmDeleteStep2(): Promise<void> {
    const id = this.deleting();
    if (!id || this.deleteBusy()) return;
    this.deleteBusy.set(true);
    this.deleteError.set('');
    try {
      await this.store.deletePortfolio(id);
      this.deleting.set('');
      void this.router.navigate(['/portfolio']);
    } catch {
      this.deleteError.set($localize`:@@universe.portfolio.manage.delete-failed:Local data could not be deleted. Unlock the vault and retry. Nothing was partially deleted.`);
    } finally { this.deleteBusy.set(false); }
  }
}
