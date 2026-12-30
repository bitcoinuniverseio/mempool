import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * JoinMarket's makers archived it on 4 November 2026 with holes that stay open.
 * Sending a Payjoin with v0.7.0 to v0.9.12 can cost the full value of the coins
 * spent, so every page here that names JoinMarket says so.
 */
@Component({
  selector: 'app-joinmarket-warning',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="joinmarket-warning">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20.500h20zM12 10v5M12 17.900v.100" /></svg>
      <div>
        <h2 id="joinmarket-warning" i18n="@@mempool.jm.don-t-pay-with-joinmarket">Don't pay with JoinMarket</h2>
        <p i18n="@@mempool.jm.you-can-lose-all-the-coins-you-use">You can lose all the coins you use. It is no longer fixed.</p>
        <a href="https://github.com/JoinMarket-Org/joinmarket-clientserver#readme" target="_blank" rel="noopener noreferrer"><ng-container i18n="@@mempool.jm.read-their-warning">Read their warning</ng-container><span class="visually-hidden" i18n="@@mempool.mix-wabi.opens-in-a-new-tab"> (opens in a new tab)</span></a>
      </div>
    </section>
  `,
  styles: [`
    section { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: grid; gap: 1rem; grid-template-columns: 56px 1fr; padding: 1.25rem; }
    svg { fill: none; height: 56px; stroke: var(--u-state-unavailable); stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; width: 56px; }
    h2 { font-size: 1.375rem; font-weight: 700; margin: 0; }
    p { font-size: 1.125rem; margin: .25rem 0 0; }
    a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  `],
})
export class JoinmarketWarningComponent {}
