import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { ForkRaceBranch, ForkRaceRecord } from './block-propagation.models';
import { branchVerdict } from './block-propagation.service';

/** Milliseconds the way people say them. */
export function howLong(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

const BRANCH: Record<string, string> = {
  valid_stale_branch: 'Orphaned', invalid_branch: 'Invalid', competing_header_observed: 'In the race', competing_block_observed: 'In the race',
  sensor_disagreement: 'Our nodes disagree', node_lag: 'Our node was behind', source_gap: 'Not known', unresolved: 'Not decided', unknown: 'Not known',
  resolved_to_most_work: 'Not known',
};
/** Only the hash the source names as winner is kept. */
export function branchWord(race: ForkRaceRecord, branch: ForkRaceBranch): string {
  return branchVerdict(race, branch) === 'Winner' ? 'Kept' : BRANCH[branch.status] ?? 'Not known';
}

const VIA: Record<string, string> = { bip152_high_bandwidth: 'Compact, fast', bip152_low_bandwidth: 'Compact', legacy_inv: 'Whole block', fibre: 'Fast relay' };
export function viaWord(mechanism: string): string { return VIA[mechanism] ?? 'Not known'; }

const REGION: Record<string, string> = { 'us-east': 'US East', 'us-west': 'US West', 'eu-central': 'Central Europe', 'eu-north': 'Northern Europe', 'ap-southeast': 'Southeast Asia' };
export function regionWord(region: string): string { return REGION[region] ?? region; }

@Component({
  selector: 'app-relay-page', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent],
  template: `
    <div class="container-xl py-4">
      <h1>{{ heading }}</h1>
      <nav class="nav nav-pills" aria-label="Block relay pages">
        <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }" [routerLink]="tab.path | relativeUrl">{{ tab.name }}</a>
      </nav>
      <app-page-state [loading]="loading" [error]="error" (retry)="retry.emit()"></app-page-state>
      <ng-content></ng-content>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class RelayPageComponent {
  @Input() heading = '';
  @Input() loading = false;
  @Input() error: string | null = null;
  @Output() retry = new EventEmitter<void>();
  /** New and orphaned blocks have real pages of their own. */
  readonly tabs = [
    { name: 'Speed', path: '/network/blocks' }, { name: 'New blocks', path: '/blocks' }, { name: 'Compact', path: '/network/compact-blocks' },
    { name: 'Races', path: '/network/fork-races' }, { name: 'Orphans', path: '/blocks/stale' }, { name: 'Fast relay', path: '/network/fibre' },
  ];
}
