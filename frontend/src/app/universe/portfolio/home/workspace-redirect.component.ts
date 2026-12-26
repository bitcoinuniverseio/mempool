/**
 * /portfolio/workspace compatibility route: runs the local-data migration
 * from the old plaintext watchlist and redirects to the right view.
 */

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PortfoliosStore } from '../stores/portfolios.store';
import {
  migrateWorkspace,
  type MigrationPreview,
} from '../shared/migration';

@Component({
  selector: 'app-workspace-redirect',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap" role="status">
      <section class="panel">
        <div class="move" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg>
          <svg class="arrow" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          <svg viewBox="0 0 24 24"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2" /></svg>
        </div>
        @if (store.migrated()) {
          <h1 i18n="@@universe.portfolio.workspace.already">Opening your portfolio…</h1>
          @if (error()) {
            <p class="error" role="alert">{{ error() }}</p>
            <button type="button" class="primary" [disabled]="pending()" (click)="skip()" i18n="@@universe.portfolio.workspace.open">Open portfolio</button>
          }
        } @else if (preview(); as preview) {
          <h1 i18n="@@universe.portfolio.workspace.title">Lock your watchlist away</h1>
          <p i18n="@@universe.portfolio.workspace.copy">It moves into your locked portfolio. Your old list stays until that has worked.</p>
          <ul>
            <li><strong>{{ preview.watchedCount }}</strong> {{ preview.watchedCount === 1 ? 'address' : 'addresses' }}</li>
            <li><strong>{{ preview.labelCount }}</strong> {{ preview.labelCount === 1 ? 'name' : 'names' }}</li>
            <li><strong>{{ preview.groupCount }}</strong> {{ preview.groupCount === 1 ? 'group' : 'groups' }}</li>
          </ul>
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <button type="button" class="primary" [disabled]="pending()" (click)="run()">{{ pending() ? 'Moving…' : 'Move it' }}</button>
          <button type="button" [disabled]="pending()" (click)="skip()" i18n="@@universe.portfolio.workspace.skip">Not now</button>
        } @else {
          <h1 i18n="@@universe.portfolio.workspace.locked">Unlock your portfolio first</h1>
          <a class="primary" routerLink="/portfolio" i18n="@@universe.portfolio.workspace.unlock">Unlock</a>
        }
      </section>
    </div>
  `,
  styles: [
    `
      .wrap { display: flex; justify-content: center; padding: var(--u-space-6) var(--u-space-3); }
      .panel { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; gap: var(--u-space-3); max-width: 440px; padding: var(--u-space-6) var(--u-space-4); text-align: center; width: 100%; }
      .move { align-items: center; color: var(--u-brand); display: flex; gap: var(--u-space-3); justify-content: center; }
      svg { background: var(--u-brand-subtle); border-radius: 50%; fill: none; height: 64px; padding: 18px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 64px; }
      svg.arrow { background: none; color: var(--u-text-secondary); height: 28px; padding: 0; width: 28px; }
      h1 { font-size: var(--u-text-xl); margin: 0; }
      p { color: var(--u-text-secondary); margin: 0; }
      ul { display: flex; flex-wrap: wrap; gap: var(--u-space-2); justify-content: center; list-style: none; margin: 0; padding: 0; }
      li { background: var(--u-surface-inset); border-radius: var(--u-radius-pill); color: var(--u-text-primary); padding: var(--u-space-2) var(--u-space-3); }
      button, a { align-items: center; background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); cursor: pointer; display: flex; font-size: var(--u-text-base); justify-content: center; min-height: 48px; padding: 0 var(--u-space-4); text-decoration: none; }
      .primary { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); font-weight: var(--u-weight-bold); }
      button:disabled { cursor: default; opacity: 0.6; }
      button:focus-visible, a:focus-visible { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
      p.error { color: var(--u-state-unavailable); }
    `,
  ],
})
export class WorkspaceRedirectComponent implements OnInit {
  readonly store = inject(PortfoliosStore);
  private readonly router = inject(Router);
  private readonly previewSignal = signal<MigrationPreview | null>(null);
  private readonly errorSignal = signal('');
  readonly pending = signal(false);

  ngOnInit(): void {
    if (this.store.migrated()) {
      void this.redirect().catch(() => this.errorSignal.set('Migration is saved. Opening the portfolio failed; retry opening it.'));
      return;
    }
    if (!this.store.isUnlocked()) {
      return; // Template explains: unlock first.
    }
    this.previewSignal.set(migrateWorkspace());
  }

  protected preview(): MigrationPreview | null {
    return this.previewSignal();
  }

  protected error(): string {
    return this.errorSignal();
  }

  protected async run(): Promise<void> {
    const preview = this.previewSignal();
    if (this.pending() || !this.store.isUnlocked() || !preview) return;
    this.pending.set(true);
    this.errorSignal.set('');
    try {
      const name = $localize`:@@universe.portfolio.workspace.default-name:Migrated watchlist`;
      await this.store.migrateWorkspace(name, preview);
      await this.redirect();
    } catch {
      this.errorSignal.set(
        this.store.migrated()
          ? 'Migration is saved. Opening the portfolio failed; retry opening it.'
          : 'The migration did not complete. Reload the vault before retrying. Your old watchlist is retained.',
      );
    } finally { this.pending.set(false); }
  }

  protected skip(): void {
    if (!this.pending()) void this.redirect().catch(() => this.errorSignal.set('Opening the portfolio failed. Please retry.'));
  }

  private async redirect(): Promise<void> {
    const active = this.store.activePortfolio();
    const opened = await this.router.navigate(
      active !== null ? ['/portfolio/p', active.id, 'overview'] : ['/portfolio/new'],
    );
    if (!opened) throw new Error('Portfolio navigation was cancelled.');
  }
}
