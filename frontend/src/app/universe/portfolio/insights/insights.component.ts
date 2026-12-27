/**
 * Insights: every entry comes from a fixed rule, said in everyday words, with
 * the addresses or coins it is about one tap away. Dismissal is local and
 * reappears only when the underlying state changes.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { PortfolioDataService } from '../data/portfolio-data.service';
import { PortfoliosStore } from '../stores/portfolios.store';
import { deriveInsights, type PortfolioInsight } from '../shared/insights';

@Component({
  selector: 'app-portfolio-insights',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="insights">
      @if (loading()) {
        <p class="empty" role="status" i18n="@@universe.portfolio.insights.loading">Looking at your holdings…</p>
      } @else if (insights().length === 0) {
        <div class="empty">
          <span class="pic good" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 13 4 4L19 7" /></svg></span>
          <h2 i18n="@@universe.portfolio.insights.empty">Nothing stands out</h2>
        </div>
      }
      <ul class="notes">
        @for (insight of insights(); track insight.insightId) {
          <li [attr.data-severity]="insight.severity" [class.dismissed]="dismissed().includes(insight.insightId)">
            @if (plain(insight); as say) {
              <span class="pic" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="say.icon" /></svg></span>
              <div class="words">
                <h2>{{ say.title }}</h2>
                @if (say.share !== null) { <div class="bar" aria-hidden="true"><i [style.width.%]="say.share"></i></div> }
                <p>{{ say.line }}</p>
                @if (say.which.length) {
                  <details>
                    <summary i18n="@@universe.portfolio.insights.which">Which ones?</summary>
                    <ul class="which">@for (one of say.which; track one) { <li>{{ one }}</li> }</ul>
                  </details>
                }
              </div>
            }
            <div class="act">
              @if (dismissed().includes(insight.insightId)) {
                <span class="visually-hidden" role="status" i18n="@@universe.portfolio.insights.dismissed">Dismissed on this page</span>
                <button type="button" class="back" (click)="restore(insight)" i18n="@@universe.portfolio.insights.restore">Restore</button>
              } @else {
                <button type="button" class="off" (click)="dismiss(insight)" title="Dismiss" aria-label="Dismiss"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
              }
            </div>
          </li>
        }
      </ul>
      <p class="limits" i18n="@@universe.portfolio.insights.limits">Not checked here: small coins and backups.</p>
    </div>
  `,
  styles: [
    `
      .notes { display: grid; gap: var(--u-space-3); list-style: none; margin: 0; padding: 0; }
      .notes > li { align-items: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); display: grid; gap: var(--u-space-3); grid-template-columns: 48px minmax(0, 1fr) auto; padding: var(--u-space-4) var(--u-space-3) var(--u-space-4) var(--u-space-4); }
      li[data-severity='attention'], li[data-severity='high'] { border-color: var(--u-border-strong); }
      li.dismissed { border-style: dashed; }
      li.dismissed .pic, li.dismissed .bar { opacity: 0.5; }
      .pic { align-items: center; background: var(--u-brand-subtle); border-radius: 50%; color: var(--u-brand); display: inline-flex; flex: none; height: 48px; justify-content: center; width: 48px; }
      li[data-severity='attention'] .pic, li[data-severity='high'] .pic { color: var(--u-state-pending); }
      .pic.good { color: var(--u-state-proven); height: 72px; width: 72px; }
      svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 24px; }
      h2 { color: var(--u-text-primary); font-size: var(--u-text-lg); margin: 0; overflow-wrap: anywhere; }
      p { color: var(--u-text-secondary); font-size: var(--u-text-base); margin: var(--u-space-1) 0 0; }
      .bar { background: var(--u-surface-inset); border-radius: var(--u-radius-pill); height: 10px; margin: var(--u-space-2) 0; overflow: hidden; }
      .bar i { background: var(--u-brand); border-radius: inherit; display: block; height: 100%; }
      summary { color: var(--u-text-primary); cursor: pointer; font-size: var(--u-text-base); font-weight: 600; line-height: 44px; }
      summary:focus-visible, button:focus-visible { outline: 3px solid var(--u-focus-ring); outline-offset: 2px; }
      .which { list-style: none; margin: 0; padding: 0; }
      .which li { border-top: 1px solid var(--u-border); color: var(--u-text-primary); overflow-wrap: anywhere; padding: var(--u-space-2) 0; }
      button { background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); cursor: pointer; min-height: 44px; padding: 0 var(--u-space-4); }
      .off { align-items: center; border-color: transparent; color: var(--u-text-secondary); display: inline-flex; justify-content: center; padding: 0; width: 44px; }
      .off:hover { background: var(--u-surface-inset); color: var(--u-text-primary); }
      .empty { padding: var(--u-space-6) var(--u-space-4); text-align: center; }
      .empty h2 { margin-top: var(--u-space-3); }
      .limits { font-size: var(--u-text-base); margin-top: var(--u-space-4); text-align: center; }
    `,
  ],
})
export class InsightsComponent {
  private readonly dataService = inject(PortfolioDataService);
  readonly data = this.dataService.state;
  readonly store = inject(PortfoliosStore);
  readonly portfolioId = input<string>('');
  private readonly openedAt = new Date().toISOString();

  private readonly dismissedSignal = signal<string[]>([]);
  readonly dismissed = this.dismissedSignal.asReadonly();

  readonly insights = computed<readonly PortfolioInsight[]>(() => {
    const state = this.data();
    const aggregation = state.aggregation;
    if (aggregation === null || state.loading) return [];
    return deriveInsights(
      {
        aggregation,
        utxos: [],
        duplicateAddresses: aggregation.duplicateAddresses,
        sourceStates: this.dataService.sourceStates?.() ?? [],
        vaultUnlockedHours: null,
        lastBackupAt: undefined,
        lastSnapshotAt: null,
      },
      state.completedAt || this.openedAt,
    );
  });

  protected loading(): boolean {
    const state = this.data();
    return state.loading === true && state.aggregation === null;
  }

  /** The rule in everyday words, and which addresses or coins it is about. */
  protected plain(insight: PortfolioInsight): { title: string; line: string; icon: string; share: number | null; which: string[] } {
    return { which: this.which(insight), ...this.words(insight) };
  }

  private which(insight: PortfolioInsight): string[] {
    if (insight.ruleId === 'accounts.duplicate-addresses') { return insight.evidenceRefs.map(ref => ref.replace(/^address:/, '')); }
    if (insight.ruleId !== 'valuation.unpriced-exposure') { return []; }
    const held = this.data().aggregation?.holdings ?? [];
    return insight.assetKeys.map(key => { const one = held.find(h => h.assetKey === key); return one?.displayName ?? one?.ticker ?? key; });
  }

  private words(insight: PortfolioInsight): { title: string; line: string; icon: string; share: number | null } {
    const many = Number(/^\d+/.exec(insight.title)?.[0] ?? 0);
    switch (insight.ruleId) {
      case 'allocation.asset-concentration': {
        const [, name, share] = /^(.*) is ([\d.]+)% of/.exec(insight.title) ?? [null, insight.title, '0'];
        const part = Math.floor(Number(share) * 10) / 10;
        return { title: `${name} is ${part}% of the total`, line: 'If its price moves, so does most of your total.', icon: 'M12 3a9 9 0 1 0 9 9h-9V3Z', share: Math.min(100, part) };
      }
      case 'valuation.unpriced-exposure':
        return { title: many === 1 ? '1 holding has no price' : `${many} holdings have no price`, line: 'The total leaves them out.', icon: 'M3 12V4h8l10 10-8 8L3 12ZM7.5 8.5h.01', share: null };
      case 'sources.degraded':
        return { title: 'Not everything is counted yet', line: 'You may hold more than the total shows.', icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', share: null };
      case 'accounts.duplicate-addresses':
        return { title: many === 1 ? '1 address is in two accounts' : `${many} addresses are in more than one account`, line: 'Each is counted once.', icon: 'M9 9h11v11H9zM5 15H4V4h11v1', share: null };
      default:
        return { title: insight.title, line: insight.explanation, icon: 'M12 8v5M12 16.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', share: null };
    }
  }

  protected dismiss(insight: PortfolioInsight): void {
    this.dismissedSignal.update((current) => [...current, insight.insightId]);
  }

  protected restore(insight: PortfolioInsight): void {
    this.dismissedSignal.update((current) => current.filter((id) => id !== insight.insightId));
  }
}
