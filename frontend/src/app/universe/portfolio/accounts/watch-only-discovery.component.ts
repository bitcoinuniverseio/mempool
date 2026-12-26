import { ChangeDetectionStrategy, Component, Input, effect, inject, signal } from '@angular/core';
import type { LocalPortfolio } from '../stores/portfolio-model';
import { PortfoliosStore } from '../stores/portfolios.store';
import { WatchOnlyDiscoveryService } from '../data/watch-only-discovery.service';

@Component({
  selector: 'app-watch-only-discovery', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WatchOnlyDiscoveryService],
  template: `
    @for (account of selectedPortfolio()?.accounts; track account.id) {
      @if (account.kind === 'xpub' || account.kind === 'descriptor') {
        <section class="discovery-card" aria-label="Watch-only address discovery">
          <p class="discovery-title">{{ account.name }} · {{ account.chain }}/{{ account.network }}</p>
          <p class="discovery-note">Only derived public addresses are queried. Key material stays in this browser.
            Each action checks at most 20 addresses. A declared gap limit does not prove addresses beyond that range are unused.</p>
          <p class="discovery-status">
            @if (account.discovery) {
              External index {{ account.discovery.lastIndexExternal }}; internal index {{ account.discovery.lastIndexInternal }}.
              {{ account.discovery.complete ? 'Declared range scanned' : 'Discovery partial' }}.
            } @else {
              Not yet scanned (0 addresses checked). Discovery partial or not started.
            }
          </p>
          @if (account.discovery?.sourceIdentity; as source) {
            <details class="discovery-source"><summary>Observed discovery source</summary>
              <p>{{ source.network }} at block {{ source.checkpoint.heightAtomic }}: <code>{{ source.checkpoint.blockHash }}</code>.</p>
              <p>Genesis: <code>{{ source.genesisHash }}</code>. Build: <code>{{ source.releaseSha }}</code>.</p>
              <p>Configuration: <code>{{ source.configurationSha256 }}</code>. Observed {{ source.observedAt }}.</p>
              @if (source.signetChallenge) { <p>Signet challenge: <code>{{ source.signetChallenge }}</code>.</p> }
            </details>
          }
          <div class="discovery-actions">
            @if (!account.discovery?.complete) {
              <button type="button" class="btn-discovery-primary" [disabled]="discovery.busy() || store.vaultKind() !== 'unlocked'" (click)="discovery.advance(selectedPortfolio()!.id, account)">Check next address batch</button>
            }
            @if (account.discovery) {
              <button type="button" class="btn-discovery-secondary" [disabled]="discovery.busy() || store.vaultKind() !== 'unlocked'" (click)="discovery.restart(selectedPortfolio()!.id, account)">Restart address range</button>
            }
          </div>
          @if (account.discovery) {
            <p class="discovery-note">Restart clears saved derived-address progress, then checks the range from index zero. Account labels and key material stay saved.</p>
          }
        </section>
      }
    }
    @if (discovery.busy()) {
      <div class="discovery-busy">
        <p role="status">Checked {{ discovery.checked() }} addresses in this batch.</p>
        <button type="button" class="btn-discovery-secondary" (click)="discovery.cancel()">Cancel discovery</button>
      </div>
    }
    @if (discovery.message()) { <p class="discovery-message" role="status">{{ discovery.message() }}</p> }
  `,
  styles: [
    `
      :host { display: block; padding: 0 12px; margin: 12px auto; max-width: 960px; }
      .discovery-card {
        background: var(--u-surface-raised);
        border: 1px solid var(--u-border);
        border-radius: 12px;
        padding: 16px 18px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .discovery-title { margin: 0; font-weight: 600; color: var(--u-text-primary); font-size: 14px; }
      .discovery-status { margin: 0; font-size: 13.5px; color: var(--u-text-primary); }
      .discovery-note { margin: 0; font-size: 12.5px; color: var(--u-text-secondary); }
      .discovery-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
      .btn-discovery-primary {
        min-height: 40px; padding: 8px 14px; border-radius: 8px; border: 1px solid var(--u-brand);
        background: var(--u-brand); color: var(--u-brand-contrast); font-weight: 600; font-size: 13px; cursor: pointer;
      }
      .btn-discovery-secondary {
        min-height: 40px; padding: 8px 14px; border-radius: 8px; border: 1px solid var(--u-border-strong);
        background: var(--u-surface-sunken); color: var(--u-text-primary); font-weight: 500; font-size: 13px; cursor: pointer;
      }
      .discovery-actions button:disabled { background: var(--u-surface-hover); border-color: transparent; color: var(--u-text-muted); cursor: not-allowed; }
      .discovery-source summary { cursor: pointer; font-size: 12.5px; color: var(--u-brand); }
      .discovery-busy { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
      .discovery-message { margin: 8px 0 0; font-size: 13px; color: var(--u-text-secondary); }
    `,
  ],
})
export class WatchOnlyDiscoveryComponent {
  readonly selectedPortfolio = signal<LocalPortfolio | null>(null);
  @Input() set portfolio(value: LocalPortfolio | null) { this.selectedPortfolio.set(value); }
  readonly store = inject(PortfoliosStore);
  readonly discovery = inject(WatchOnlyDiscoveryService);
  private scope = '';

  constructor() {
    effect(() => {
      const portfolio = this.selectedPortfolio();
      const scope = JSON.stringify([this.store.vaultKind(), portfolio?.id, portfolio?.accounts.map(account =>
        [account.id, account.kind, account.chain, account.network, account.xpub, account.descriptor])]);
      if (scope !== this.scope) { this.scope = scope; this.discovery.cancel(); }
    });
  }
}
