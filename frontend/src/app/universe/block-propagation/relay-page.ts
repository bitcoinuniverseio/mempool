import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';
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
  selector: 'app-relay-page', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, TabLightDirective],
  template: `
    <div class="container-xl py-4">
      <h1>{{ heading }}</h1>
      <nav class="nav nav-pills" aria-label="Block relay pages">
        <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="tab.path | relativeUrl">{{ tab.name }}</a>
      </nav>
      <app-page-state [loading]="loading" [error]="!off && error" (retry)="retry.emit()"></app-page-state>
      <section *ngIf="off" class="off">
        <svg viewBox="0 0 320 150" aria-hidden="true"><circle cx="160" cy="75" r="36" /><circle cx="160" cy="75" r="62" /><path d="M124 75H58M196 75h66M136 48L92 24M184 48l44-24M136 102l-44 24M184 102l44 24" /><g class="dots"><circle cx="50" cy="75" r="9" /><circle cx="270" cy="75" r="9" /><circle cx="84" cy="20" r="9" /><circle cx="236" cy="20" r="9" /><circle cx="84" cy="130" r="9" /><circle cx="236" cy="130" r="9" /></g><image href="/resources/universe/chains/bitcoin.svg" x="138" y="53" width="44" height="44" /></svg>
        <div role="status"><h2>We do not measure this yet</h2></div>
        <a class="btn btn-primary" [routerLink]="'/blocks' | relativeUrl">See new blocks</a>
      </section>
      <ng-content></ng-content>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
    .off { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: 720px; padding: 24px 16px; text-align: center; }
    .off h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    .off .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; text-decoration: none; }
    svg { color: var(--u-brand); fill: none; max-width: 400px; stroke: currentColor; stroke-dasharray: 2 8; stroke-linecap: round; stroke-width: 3; width: 100%; }
    .dots { fill: var(--u-surface-raised); stroke: var(--u-text-secondary); stroke-dasharray: none; }
  `],
})
export class RelayPageComponent {
  @Input() heading = '';
  @Input() loading = false;
  @Input() error: string | null = null;
  @Input() off = false;
  @Output() retry = new EventEmitter<void>();
  /** New and orphaned blocks have real pages of their own. */
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [
    { name: 'Speed', path: '/network/blocks', also: ['/network/blocks'] }, { name: 'New blocks', path: '/blocks' }, { name: 'Compact', path: '/network/compact-blocks' },
    { name: 'Races', path: '/network/fork-races', also: ['/network/fork-races'] }, { name: 'Orphans', path: '/blocks/stale' }, { name: 'Fast relay', path: '/network/fibre' },
  ];
}
