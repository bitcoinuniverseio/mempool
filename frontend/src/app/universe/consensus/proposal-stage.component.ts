import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import type { ConsensusProposal } from './consensus.service';
import { STAGES, stageOf } from './proposal-view';

/** Draft, Written, Live: a finished text is not a live rule. */
@Component({
  selector: 'app-proposal-stage',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-container *ngIf="proposal">
      <b *ngIf="stage === null" i18n="@@mempool.upg-stage.replaced">Replaced</b>
      <ol *ngIf="stage !== null" aria-label="Progress" i18n-aria-label="@@mempool.snap-say.t-progress">
        <li *ngFor="let name of stages; let i = index" [class.done]="i <= stage!" [class.now]="i === stage" [attr.aria-current]="i === stage ? 'step' : null">{{ name }}</li>
      </ol>
    </ng-container>
  `,
  styles: [`
    ol { display: flex; gap: 6px; list-style: none; margin: 0; max-width: 320px; padding: 0; }
    li { border-top: 5px solid var(--u-border); color: var(--u-text-secondary); flex: 1; font-size: 14px; padding-top: 6px; }
    li.done { border-color: var(--u-brand); }
    li.now { color: var(--u-text-primary); font-weight: 700; }
  `],
})
export class ProposalStageComponent {
  readonly stages = STAGES;
  @Input() proposal: ConsensusProposal | null = null;
  get stage(): number | null { return this.proposal ? stageOf(this.proposal) : null; }
}
