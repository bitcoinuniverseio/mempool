import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { PortfolioDataState } from '@app/shared/universe-portfolio-v2.types';

/**
 * The one chip every answer is marked with: a drawn sign and an everyday
 * word, so the state never hangs on colour alone.
 */

@Component({
  selector: 'app-portfolio-data-state',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="u-portfolio-state" [attr.data-state]="state()" role="status">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path [attr.d]="icons[state()] ?? icons.unsupported" /></svg>
      <span class="label">{{ label() }}</span>
    </span>
  `,
  styles: [
    `
      :host { display: inline-flex; }
      .u-portfolio-state {
        align-items: center; background: var(--u-surface-inset); border: 1px solid var(--u-border); border-radius: var(--u-radius-pill);
        color: var(--u-text-primary); display: inline-flex; font-size: var(--u-text-sm); gap: 6px; line-height: 1.2; padding: 4px 10px;
      }
      svg { color: var(--u-text-secondary); fill: none; flex: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.4; }
      .label { font-weight: var(--u-weight-medium); }
      [data-state='proven'] svg { color: var(--u-state-proven); }
      [data-state='partial'] svg, [data-state='pending'] svg, [data-state='stale'] svg { color: var(--u-state-pending); }
      @media (prefers-reduced-motion: no-preference) {
        .u-portfolio-state { transition: background 140ms ease; }
      }
    `,
  ],
})
export class PortfolioDataStateComponent {
  readonly state = input.required<PortfolioDataState>();

  /** Drawn, because many phones have no letter for these signs. */
  protected readonly icons: Record<string, string> = {
    proven: 'm5 13 4 4L19 7',
    partial: 'M12 3a9 9 0 1 0 0 18V3ZM12 3a9 9 0 0 1 0 18',
    pending: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
    stale: 'M4 5v5h5M4.5 10a8 8 0 1 1-.5 4',
    outside_coverage: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM5.6 5.6l12.8 12.8',
    unavailable: 'M6 12h12',
    unsupported: 'M6 12h12',
  };

  protected readonly labels: Record<string, string> = {
    proven: $localize`:@@universe.portfolio.state.proven:Checked`,
    partial: $localize`:@@universe.portfolio.state.partial:Partly checked`,
    pending: $localize`:@@universe.portfolio.state.pending:Pending`,
    stale: $localize`:@@universe.portfolio.state.stale:Older`,
    outside_coverage: $localize`:@@universe.portfolio.state.outside:Not covered`,
    unavailable: $localize`:@@universe.portfolio.state.unavailable:Not loaded`,
    unsupported: $localize`:@@universe.portfolio.state.unsupported:Not supported yet`,
  };

  label(): string {
    return this.labels[this.state()] ?? this.state();
  }
}
