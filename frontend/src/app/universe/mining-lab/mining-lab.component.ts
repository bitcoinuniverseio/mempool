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
      <h1 class="title" i18n="universe.mining.hub-title">Mining and consensus lab</h1>
      <p class="lede" i18n="universe.mining.hub-lede">
        How blocks get built, and what can go wrong.
      </p>

      <a class="module" [routerLink]="'/labs/mining/bitcoin' | relativeUrl">
        <h2 i18n="universe.mining.bitcoin-title">Bitcoin</h2>
        <p i18n="universe.mining.bitcoin-desc">
          Block times, empty blocks, pool shares and fees in recent blocks.
        </p>
      </a>

      <a class="module" [routerLink]="'/labs/mining/dogecoin' | relativeUrl">
        <h2 i18n="universe.mining.dogecoin-title">Dogecoin and AuxPoW</h2>
        <p i18n="universe.mining.dogecoin-desc">
          Check a merge mined Dogecoin block, plus Dogecoin block times.
        </p>
      </a>

      <a class="module" [routerLink]="'/labs/mining/reorgs' | relativeUrl">
        <h2 i18n="universe.mining.reorgs-title">Reorgs</h2>
        <p i18n="universe.mining.reorgs-desc">
          Blocks that lost a race, and the blocks that replaced them.
        </p>
      </a>
    </div>
  `,
  styles: [`
    .hub { margin: var(--u-space-5) auto; max-width: 52rem; padding: 0 var(--u-space-4); }
    .title { font-size: var(--u-text-xl); margin: 0 0 var(--u-space-2); }
    .lede { color: var(--u-text-secondary); margin: 0 0 var(--u-space-5); }
    .module {
      background: var(--u-surface-raised); border: 1px solid var(--u-border);
      border-radius: var(--u-radius-md); display: block; margin-bottom: var(--u-space-3);
      color: inherit; padding: var(--u-space-4); text-decoration: none;
    }
    .module:hover { border-color: var(--u-brand); }
    .module:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .module h2 { font-size: var(--u-text-lg); margin: 0 0 var(--u-space-1); }
    .module p { color: var(--u-text-secondary); margin: 0; }
  `],
})
export class MiningLabComponent {}
