import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/**
 * The mining and consensus lab's front door.
 *
 * Three modules, each naming what it is built on. Nothing here links to a
 * page the deployment cannot fill with real data: where a module needs data
 * the deployment does not produce, the hub says so in the same breath.
 */
@Component({
  selector: 'app-universe-mining-lab',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterLink],
  template: `
    <div class="hub">
      <h1 class="title" i18n="universe.mining.hub-title">Mining</h1>

      <a class="module" [routerLink]="'/labs/mining/bitcoin' | relativeUrl">
        <img src="/resources/universe/chains/bitcoin.svg" alt="" width="56" height="56">
        <h2 i18n="universe.mining.bitcoin-title">Bitcoin</h2>
        <p i18n="universe.mining.bitcoin-desc">Block times and who found them</p>
      </a>

      <a class="module" [routerLink]="'/labs/mining/dogecoin' | relativeUrl">
        <img src="/resources/universe/chains/dogecoin.png" alt="" width="56" height="56">
        <h2 i18n="universe.mining.dogecoin-title">Dogecoin</h2>
        <p i18n="universe.mining.dogecoin-desc">Block times and mining proofs</p>
      </a>

      <a class="module" [routerLink]="'/labs/mining/reorgs' | relativeUrl">
        <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true" focusable="false">
          <path class="won" d="M8,28 C28,28 26,14 44,14" /><path class="lost" d="M8,28 C28,28 26,42 44,42" />
          <rect class="root" x="3" y="22" width="12" height="12" rx="3" /><rect class="kept" x="41" y="8" width="12" height="12" rx="3" />
          <rect class="gone" x="41" y="36" width="12" height="12" rx="3" />
        </svg>
        <h2 i18n="universe.mining.reorgs-title">Orphaned blocks</h2>
        <p i18n="universe.mining.reorgs-desc">Blocks that lost the race</p>
      </a>
    </div>
  `,
  styles: [`
    .hub { display: grid; gap: var(--u-space-4); grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); margin: var(--u-space-5) auto; max-width: 64rem; padding: 0 var(--u-space-4); }
    .title { grid-column: 1 / -1; margin: 0; }
    .title { font-size: var(--u-text-2xl); }
    .module {
      background: var(--u-surface-raised); border: 1px solid var(--u-border);
      border-radius: var(--u-radius-lg); box-shadow: var(--u-shadow-sm); color: inherit; padding: var(--u-space-5); text-decoration: none;
      transition: border-color var(--u-duration-fast) var(--u-ease-out), transform var(--u-duration-fast) var(--u-ease-out);
    }
    .module:hover { border-color: var(--u-brand); transform: translateY(-3px); }
    .module:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .module h2 { font-size: var(--u-text-lg); font-weight: var(--u-weight-bold); margin: var(--u-space-4) 0 var(--u-space-1); }
    .module p { color: var(--u-text-secondary); margin: 0; }
    @media (max-width: 575.98px) {
      .module { column-gap: var(--u-space-4); display: grid; grid-template-columns: 56px 1fr; padding: var(--u-space-4); }
      .module > :first-child { align-self: center; grid-row: span 2; }
      .module h2 { align-self: end; margin: 0; }
    }
    path { fill: none; stroke-width: 3; }
    .won { stroke: var(--u-state-proven); }
    .lost { stroke: var(--u-state-unavailable); stroke-dasharray: 4 4; }
    .root { fill: var(--u-block-confirmed-from); }
    .kept { fill: var(--u-state-proven); }
    .gone { fill: var(--u-surface-raised); stroke: var(--u-state-unavailable); stroke-width: 2; }
    @media (prefers-reduced-motion: reduce) { .module { transition: none; } .module:hover { transform: none; } }
  `],
})
export class MiningLabComponent {}
