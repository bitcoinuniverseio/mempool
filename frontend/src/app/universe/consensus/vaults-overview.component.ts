import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ConsensusApiService, VaultDesignTemplate } from './consensus.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { VaultPathComponent } from './vault-path.component';

@Component({
  selector: 'app-vaults-overview',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule, VaultPathComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0" i18n="@@mempool.vaults.bitcoin-vaults">Bitcoin vaults</h1>
        </div>
        <p class="subtitle text-muted mt-2 mb-3" i18n="@@mempool.vaults.every-withdrawal-waits-so-you-can">
          Every withdrawal waits, so you can stop a thief.
        </p>

        <!-- Navigation Tabs -->
        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle">
          <a class="nav-link" [routerLink]="'/labs/consensus' | relativeUrl" i18n="@@mempool.vaults.proposals">Proposals</a>
          <a class="nav-link" [routerLink]="'/labs/consensus/compare' | relativeUrl" i18n="@@mempool.vaults.compare">Compare</a>
          <a class="nav-link active" [routerLink]="'/labs/vaults' | relativeUrl" i18n="@@mempool.vaults.vaults">Vaults</a>
          <a class="nav-link" [routerLink]="'/labs/vaults/designer' | relativeUrl" i18n="@@mempool.vaults.designer">Designer</a>
          <a class="nav-link" [routerLink]="'/labs/vaults/simulate' | relativeUrl" i18n="@@mempool.common.check">Check</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div i18n="@@mempool.common.loading">Loading…</div>
      </div>

      <p class="plan" i18n="@@mempool.vaults.plans-only-bitcoin-cannot-enforce">Plans only. Bitcoin cannot enforce these yet, so never lock real coins.</p>

      <div *ngIf="error" class="my-3">
        <p class="text-muted" role="status" i18n="@@mempool.common.off">Not available right now.</p>
        <button type="button" class="btn btn-primary" (click)="load()" i18n="@@mempool.common.retry">Retry</button>
      </div>

      <ul *ngIf="!loading && templates.length > 0" class="vaults">
        <li *ngFor="let t of templates">
          <h2>{{ title(t) }}</h2>
          <app-vault-path [blocks]="t.recovery_delay_blocks"></app-vault-path>
          <dl>
            <div><dt i18n="@@mempool.vaults.keys-to-spend">Keys to spend</dt><dd>{{ t.hot_key_threshold }}</dd></div>
            <div><dt i18n="@@mempool.vaults.needs">Needs</dt><dd><a [routerLink]="['/labs/consensus' | relativeUrl, t.proposal_target]">{{ t.proposal_target.replace('-', ' ') | uppercase }}</a></dd></div>
          </dl>
          <a *ngIf="buildable(t)" [routerLink]="'/labs/vaults/designer' | relativeUrl" [queryParams]="{proposal:t.proposal_target,delay:t.recovery_delay_blocks}" class="btn btn-primary" i18n="@@mempool.vaults.design-this-vault">Design this vault</a>
        </li>
      </ul>
    </div>
  `,
  styles: [`
      .plan { background: var(--u-brand-subtle); border: 1px solid var(--u-brand-border); border-radius: 12px; font-weight: 600; margin: 0 0 16px; padding: 12px 16px; }
    .vaults { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); list-style: none; margin: 0; padding: 0; }
    .vaults > li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 16px; display: flex; flex-direction: column; padding: 16px; }
    .vaults h2 { font-size: 18px; font-weight: 700; margin: 0 0 16px; }
    .vaults dl { margin: 8px 0; }
    .vaults dl div { align-items: center; display: flex; justify-content: space-between; min-height: 44px; }
    .vaults dt { color: var(--u-text-secondary); font-weight: 400; }
    .vaults dd { font-weight: 600; margin: 0; }
    .vaults dd a { align-items: center; display: inline-flex; min-height: 44px; text-decoration: underline; }
    .vaults .btn { align-items: center; display: flex; justify-content: center; margin-top: auto; min-height: 48px; text-decoration: none; }
    .nav-link {
      color: inherit;
      padding: 0.4rem 0.8rem;
      border-radius: 0.375rem;
    }
    .nav-link.active {
      background-color: var(--u-brand);
      color: var(--u-brand-contrast);
    }
  `],
})
export class VaultsOverviewComponent implements OnInit, OnDestroy {
  templates: VaultDesignTemplate[] = [];
  loading = true;
  readonly title = (t: VaultDesignTemplate): string =>
    ({ 'bip-119': 'Simple vault', 'bip-347': 'Repeating vault' } as Record<string, string>)[t.proposal_target] ?? t.name;
  /** Only the CTV vault can be built in the designer, so only that one offers it. */
  readonly buildable = (t: VaultDesignTemplate): boolean => t.proposal_target === 'bip-119';
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: ConsensusApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.loading = true;
    this.sub.add(
      this.api.getVaultTemplates$().subscribe({
        next: data => {
          this.templates = data;
          this.loading = false;
          this.cd.markForCheck();
        },
        error: err => {
          this.error = $localize`:@@mempool.common.off:Not available right now.`;
          this.loading = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
