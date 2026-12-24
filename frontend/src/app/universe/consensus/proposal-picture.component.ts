import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import type { ConsensusProposal } from './consensus.service';
import { proposalKey } from './proposal-view';

/** A small drawing of what a proposal does. Decorative: the line next to it says the same. */
@Component({
  selector: 'app-proposal-picture',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 240 72" aria-hidden="true" focusable="false" *ngIf="proposal" [ngSwitch]="key">
      <!-- One coin, one allowed way out. -->
      <g *ngSwitchCase="'bip-119'">
        <circle class="coin" cx="26" cy="36" r="16" /><text class="sign" x="26" y="43">₿</text>
        <path class="line" d="M46 36h34" />
        <rect class="lock" x="82" y="32" width="26" height="20" rx="4" /><path class="line" d="M88 32v-6a7 7 0 0 1 14 0v6" />
        <path class="line" d="M112 36h72M176 29l8 7l-8 7" />
        <path class="off" d="M112 32l66 -20M112 44l66 18" />
        <rect class="box" x="192" y="22" width="32" height="28" rx="6" /><path class="line" d="M200 36l6 6l11 -12" />
      </g>
      <!-- Two pieces become one. -->
      <g *ngSwitchCase="'bip-347'">
        <rect class="box" x="12" y="22" width="36" height="28" rx="6" /><rect class="lock" x="66" y="22" width="36" height="28" rx="6" />
        <path class="line" d="M57 30v12M51 36h12M114 36h24M130 29l8 7l-8 7" />
        <path class="box" d="M188 22h-30a6 6 0 0 0 -6 6v16a6 6 0 0 0 6 6h30z" /><path class="lock" d="M188 22h30a6 6 0 0 1 6 6v16a6 6 0 0 1 -6 6h-30z" />
      </g>
      <!-- The same rules on the coin before and after it moves. -->
      <g *ngSwitchCase="'bip-443'">
        <ng-container *ngFor="let x of [12, 94, 176]">
          <circle class="coin" [attr.cx]="26 + x" cy="26" r="14" /><text class="sign" [attr.x]="26 + x" y="33">₿</text><rect class="lock" [attr.x]="10 + x" y="46" width="32" height="16" rx="4" />
          <path class="on" [attr.d]="'M' + (17 + x) + ' 54h18'" />
        </ng-container>
        <path class="line" d="M60 36h38M90 29l8 7l-8 7M142 36h38M172 29l8 7l-8 7" />
      </g>
      <g *ngSwitchDefault>
        <rect class="box" x="98" y="12" width="44" height="48" rx="6" /><path class="line" d="M108 26h24M108 36h24M108 46h14" />
      </g>
    </svg>
  `,
  styles: [`
    :host { background: var(--u-surface-sunken); border-radius: 12px; display: block; padding: 12px; }
    svg { display: block; height: 72px; margin: 0 auto; max-width: 100%; }
    .line, .off, .on { fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    .line { stroke: var(--u-text-secondary); }
    .off { opacity: 0.45; stroke: var(--u-text-secondary); stroke-dasharray: 3 6; stroke-width: 2; }
    .on { stroke: var(--u-brand-contrast); }
    .sign { fill: var(--u-brand-contrast); font: 700 19px sans-serif; text-anchor: middle; }
    .coin, .lock { fill: var(--u-brand); }
    .box { fill: var(--u-surface-raised); stroke: var(--u-text-secondary); stroke-width: 2; }
  `],
})
export class ProposalPictureComponent {
  @Input() proposal: ConsensusProposal | null = null;
  get key(): string { return this.proposal ? proposalKey(this.proposal) : ''; }
}
