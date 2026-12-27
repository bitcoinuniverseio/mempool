import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IncidentRecord } from './incident-observations';

/** Blocks in a row, and what happened to the last one: dropped, disputed or late. */
@Component({
  selector: 'app-split-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 320 150" aria-hidden="true">
      <path class="link" d="M54 75H86" />
      <rect x="10" y="53" width="44" height="44" rx="9" /><rect x="86" y="53" width="44" height="44" rx="9" />
      <text *ngIf="from !== null" x="108" y="118">{{ from | number }}</text>
      <ng-container *ngIf="kind !== 'stale_tip'">
        <path class="link" d="M130 68C160 60 160 34 190 34" [class.lost]="kind === 'reorg'" />
        <rect x="190" y="12" width="44" height="44" rx="9" [class.lost]="kind === 'reorg'" />
        <path *ngIf="kind === 'reorg'" class="cross" d="M203 25l18 18M221 25l-18 18" />
      </ng-container>
      <ng-container *ngIf="kind !== 'stale_tip' && !rolledBack">
        <path class="link" d="M130 82C160 90 160 116 190 116" /><rect x="190" y="94" width="44" height="44" rx="9" [class.kept]="kind === 'reorg'" />
        <path *ngIf="kind === 'reorg'" class="tick" d="M202 117l7 7l13-15" />
        <text class="side" *ngIf="block !== null" x="244" y="121">{{ block | number }}</text>
      </ng-container>
      <ng-container *ngIf="kind === 'node_tip_divergence'"><text class="ask" x="212" y="42">?</text><text class="ask" x="212" y="124">?</text></ng-container>
      <ng-container *ngIf="kind === 'stale_tip'"><path class="link lost" d="M130 75H176" /><circle cx="204" cy="75" r="26" /><path class="link" d="M204 60v16l10 7" /></ng-container>
    </svg>
  `,
  styles: [`
    :host { display: block; margin: 0 auto; max-width: 380px; width: 100%; }
    svg { display: block; width: 100%; }
    rect, circle { fill: var(--u-surface-raised); stroke: var(--u-text-primary); stroke-width: 2.5; }
    path { fill: none; stroke: var(--u-text-primary); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; }
    .lost { stroke: var(--u-text-secondary); stroke-dasharray: 5 6; }
    .cross { stroke: var(--u-text-secondary); stroke-width: 3; }
    .kept { fill: var(--u-brand); stroke: var(--u-brand); }
    .tick { stroke: var(--u-surface-raised); stroke-width: 4; }
    text { fill: var(--u-text-primary); font-size: 14px; font-weight: 600; text-anchor: middle; }
    .side { text-anchor: start; }
    .ask { font-size: 22px; }
  `],
})
export class SplitPictureComponent {
  @Input() kind: IncidentRecord['incident_type'] = 'reorg';
  /** The last block both sides share, when it is known. */
  @Input() from: number | null = null;
  @Input() block: number | null = null;
  /** Nothing took the place of the dropped block. */
  @Input() rolledBack = false;
}
