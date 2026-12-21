/**
 * Sources: the coverage disclosure - what every authority answered for
 * this portfolio, with serving mode, checkpoint, and release identity.
 */

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { catchError, concatMap, from, map, of, timeout } from 'rxjs';
import { accountReadScope, matchesAccount } from '../data/account-read-scope';
import { PortfolioV2ApiService } from '../data/portfolio-v2-api.service';
import { PortfoliosStore } from '../stores/portfolios.store';
import { PortfolioSessionService } from '../stores/session.service';
import { PortfolioDataStateComponent } from '../shared/data-state.component';
import { maskedValue, truncateIdentifier } from '../shared/exact';
import type { PortfolioDataState, PortfolioV2CoverageEntry } from '@app/shared/universe-portfolio-v2.types';
import { SourceHealthRegistryService } from '@app/universe/source-health-registry.service';

@Component({
  selector: 'app-portfolio-sources',
  standalone: true,
  imports: [PortfolioDataStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sources">
      @if (loading()) { <p role="status">Reading source coverage…</p> }
      @for (warning of warnings(); track $index) { <p role="note">{{ warning }}</p> }
      @for (read of reads(); track read.key) {
        <p>{{ readHeading(read) }}: {{ read.status }}</p>
      }
      @if (groups().length === 0) {
        <p class="soft" i18n="@@universe.portfolio.sources.empty">
          No source roster is available in the current read. See account coverage above.
        </p>
      } @else {
        @for (group of groups(); track group.key) {
          <section class="source-group">
            <h3>{{ groupHeading(group) }}</h3>
            <table>
              <caption class="visually-hidden" i18n="@@universe.portfolio.sources.caption">
                Source coverage per protocol with state and checkpoints
              </caption>
              <thead>
                <tr>
                  <th scope="col" i18n="@@universe.portfolio.sources.protocol">Protocol</th>
                  <th scope="col" i18n="@@universe.portfolio.sources.serving">Serving</th>
                  <th scope="col" i18n="@@universe.portfolio.sources.state">State</th>
                  <th scope="col" i18n="@@universe.portfolio.sources.checkpoint">Provenance</th>
                </tr>
              </thead>
              <tbody>
                @for (entry of group.entries; track $index) {
                  <tr>
                    <td>{{ entry.protocol }}</td>
                    <td>{{ entry.servingMode }}</td>
                    <td><app-portfolio-data-state [state]="entry.state" /></td>
                    <td>
                      <details class="provenance-disclosure">
                        <summary>Details</summary>
                        <div class="mono">
                          <div>Authority: {{ entry.authorityId ?? '-' }}</div>
                          <div>Checkpoint: {{ entry.checkpoint === null ? '-' : height(entry.checkpoint.heightAtomic) }}</div>
                          <div>Release: {{ entry.releaseSha ?? 'Release unknown' }}</div>
                        </div>
                      </details>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
        }
        <p class="soft" i18n="@@universe.portfolio.sources.note">
          Available release and checkpoint identities are shown. Missing identities remain unknown; this table does not prove source completeness.
        </p>
      }
    </div>
  `,
  styles: [
    `
      .sources { display: flex; flex-direction: column; gap: 12px; }
      .source-group { border: 1px solid var(--u-border, rgba(0,0,0,0.1)); border-radius: 10px; padding: 10px 12px; background: var(--u-surface-raised, transparent); }
      .source-group h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--u-text-primary, inherit); overflow-wrap: anywhere; }
      .provenance-disclosure summary { cursor: pointer; font-size: 12px; color: var(--u-brand, inherit); }
      .provenance-disclosure .mono { margin-top: 4px; display: flex; flex-direction: column; gap: 2px; }
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th, td { text-align: left; padding: 7px 6px; border-bottom: 1px solid var(--u-separator, rgba(0,0,0,0.06)); }
      th { font-size: 11.5px; text-transform: uppercase; color: var(--u-fg-soft, inherit); }
      .mono { font-family: monospace; font-size: 12px; }
      .soft { font-size: 12.5px; color: var(--u-fg-soft, inherit); }
      .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    `,
  ],
})
export class SourcesComponent {
  readonly store = inject(PortfoliosStore);
  readonly session = inject(PortfolioSessionService);
  private readonly api = inject(PortfolioV2ApiService);
  private readonly sourceHealthRegistry = inject(SourceHealthRegistryService, { optional: true });
  readonly portfolioId = input<string>('');

  private readonly entriesSignal = signal<readonly (PortfolioV2CoverageEntry & { key: string; prefix: string; address: string })[]>([]);
  readonly entries = this.entriesSignal.asReadonly();
  readonly groups = computed(() => {
    const grouped = new Map<string, { key: string; prefix: string; address: string; entries: PortfolioV2CoverageEntry[] }>();
    for (const entry of this.entriesSignal()) {
      const existing = grouped.get(entry.key) ?? { key: entry.key, prefix: entry.prefix, address: entry.address, entries: [] };
      existing.entries.push(entry);
      grouped.set(entry.key, existing);
    }
    return Array.from(grouped.values());
  });
  readonly loading = signal(false);
  readonly warnings = signal<readonly string[]>([]);
  readonly reads = signal<readonly { key: string; accounts: readonly string[]; chain: string; network: string; address: string; status: string }[]>([]);

  constructor() {
    effect((cleanup) => {
      const scope = accountReadScope(this.store.activePortfolio());
      this.entriesSignal.set([]);
      this.warnings.set(scope.warnings);
      this.reads.set(scope.targets.map(target => ({ ...target, status: 'Pending' })));
      this.loading.set(scope.targets.length > 0);
      const sub = from(scope.targets).pipe(concatMap(target => this.api.getCoverage$(target.chain, target.network, target.address).pipe(
        timeout(15000),
        map(coverage => {
          if (!matchesAccount(coverage.account, target) || !Array.isArray(coverage.roster)) throw new Error('Invalid source identity');
          return { target, coverage };
        }),
        catchError(() => of({ target, coverage: null })),
      ))).subscribe({
        next: ({ target, coverage }) => {
          this.reads.update(rows => rows.map(row => row.key === target.key ? { ...row, status: coverage ? 'Answered; see each source state' : 'Unavailable; coverage unknown' } : row));
          if (coverage) {
            const evaluatedRoster = coverage.roster.map(entry => ({
              ...entry,
              state: this.reconcileEntryState(entry, target.chain, target.network),
              key: target.key,
              prefix: `${target.accounts.join(', ')} · ${this.chainTicker(target.chain)} (${target.network})`,
              address: target.address,
            }));
            this.entriesSignal.update(rows => [...rows, ...evaluatedRoster]);
          }
        },
        complete: () => this.loading.set(false),
      });
      cleanup(() => sub.unsubscribe());
    });
  }

  protected chainTicker(chain: string): string {
    const normalized = (chain || '').trim().toLowerCase();
    if (normalized === 'bitcoin') return 'BTC';
    if (normalized === 'dogecoin') return 'DOGE';
    if (normalized === 'zcash') return 'ZEC';
    return (chain || '').toUpperCase();
  }

  protected displayAddress(address: string): string {
    return this.session.valuesHidden() ? maskedValue() : address;
  }

  protected readHeading(read: { accounts: readonly string[]; chain: string; network: string; address: string }): string {
    const chainPart = `${this.chainTicker(read.chain)} (${read.network})`;
    if (this.session.valuesHidden()) {
      return `Protected account · ${chainPart} · ${maskedValue()}`;
    }
    return `${read.accounts.join(', ')} · ${chainPart} · ${read.address}`;
  }

  protected groupHeading(group: { prefix: string; address: string }): string {
    if (this.session.valuesHidden()) {
      return `Protected account · ${maskedValue()}`;
    }
    return `${group.prefix} · ${group.address}`;
  }

  protected height(value: string): string {
    return truncateIdentifier(value, 9, 4);
  }

  private reconcileEntryState(
    entry: PortfolioV2CoverageEntry,
    chain: string,
    network: string,
  ): PortfolioDataState {
    if (!this.sourceHealthRegistry || !entry.authorityId) {
      return entry.state;
    }
    const mappedStatus =
      entry.state === 'proven' ? 'ready'
      : entry.state === 'stale' ? 'stale'
      : entry.state === 'unavailable' ? 'unreachable'
      : entry.state === 'partial' ? 'degraded'
      : entry.state === 'unsupported' ? 'unsupported'
      : 'unknown';
    const evaluated = this.sourceHealthRegistry.observe(
      {
        authorityId: entry.authorityId,
        chain,
        network,
        protocols: [entry.protocol],
        status: mappedStatus,
        ready: entry.state === 'proven',
        stale: entry.state === 'stale',
        degradedReason: entry.detail,
        checkpoint: entry.checkpoint
          ? {
            chain,
            network,
            heightAtomic: entry.checkpoint.heightAtomic,
            blockHash: entry.checkpoint.blockHash,
            observedAt: entry.checkpoint.observedAt,
          }
          : null,
      },
      { expectedChain: chain, expectedNetwork: network },
    );
    if (entry.state === 'proven' && !evaluated.strictlyReady) {
      return evaluated.state === 'behind' || evaluated.state === 'catching-up' ? 'stale' : 'partial';
    }
    return entry.state;
  }
}
