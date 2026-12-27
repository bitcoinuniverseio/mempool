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
  valid_stale_branch: $localize`:@@mempool.relay-say.orphaned:Orphaned`, invalid_branch: $localize`:@@mempool.relay-say.invalid:Invalid`, competing_header_observed: $localize`:@@mempool.relay-say.in-the-race:In the race`, competing_block_observed: $localize`:@@mempool.relay-say.in-the-race:In the race`,
  sensor_disagreement: $localize`:@@mempool.relay-say.our-nodes-disagree:Our nodes disagree`, node_lag: $localize`:@@mempool.relay-say.our-node-was-behind:Our node was behind`, source_gap: $localize`:@@mempool.absp.not-known:Not known`, unresolved: $localize`:@@mempool.relay-say.not-decided:Not decided`, unknown: $localize`:@@mempool.absp.not-known:Not known`,
  resolved_to_most_work: $localize`:@@mempool.absp.not-known:Not known`,
};
/** For the colour. The words change with the language, so they are never compared. */
export function branchFate(race: ForkRaceRecord, branch: ForkRaceBranch): 'good' | 'bad' | '' {
  return branchVerdict(race, branch) === 'Winner' ? 'good' : ['valid_stale_branch', 'invalid_branch'].includes(branch.status) ? 'bad' : '';
}
/** Only the hash the source names as winner is kept. */
export function branchWord(race: ForkRaceRecord, branch: ForkRaceBranch): string {
  return branchVerdict(race, branch) === 'Winner' ? $localize`:@@mempool.relay-say.kept:Kept` : BRANCH[branch.status] ?? $localize`:@@mempool.absp.not-known:Not known`;
}

const VIA: Record<string, string> = { bip152_high_bandwidth: $localize`:@@mempool.relay-say.compact-fast:Compact, fast`, bip152_low_bandwidth: $localize`:@@mempool.relay-say.compact:Compact`, legacy_inv: $localize`:@@mempool.relay-say.whole-block:Whole block`, fibre: $localize`:@@mempool.relay-say.fast-relay:Fast relay` };
export function viaWord(mechanism: string): string { return VIA[mechanism] ?? $localize`:@@mempool.absp.not-known:Not known`; }

const REGION: Record<string, string> = { 'us-east': $localize`:@@mempool.relay-say.us-east:US East`, 'us-west': $localize`:@@mempool.relay-say.us-west:US West`, 'eu-central': $localize`:@@mempool.relay-say.central-europe:Central Europe`, 'eu-north': $localize`:@@mempool.relay-say.northern-europe:Northern Europe`, 'ap-southeast': $localize`:@@mempool.relay-say.southeast-asia:Southeast Asia` };
export function regionWord(region: string): string { return REGION[region] ?? region; }

@Component({
  selector: 'app-relay-page', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, PageStateComponent, TabLightDirective],
  template: `
    <div class="container-xl py-4">
      <h1>{{ heading }}</h1>
      <nav class="nav nav-pills" aria-label="Block relay pages" i18n-aria-label="@@mempool.relay-tab.block-relay-pages">
        <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="tab.path | relativeUrl">{{ tab.name }}</a>
      </nav>
      <app-page-state [loading]="loading" [error]="!off && error" (retry)="retry.emit()"></app-page-state>
      <section *ngIf="off" class="off">
        <svg viewBox="0 0 320 150" aria-hidden="true"><circle cx="160" cy="75" r="36" /><circle cx="160" cy="75" r="62" /><path d="M124 75H58M196 75h66M136 48L92 24M184 48l44-24M136 102l-44 24M184 102l44 24" /><g class="dots"><circle cx="50" cy="75" r="9" /><circle cx="270" cy="75" r="9" /><circle cx="84" cy="20" r="9" /><circle cx="236" cy="20" r="9" /><circle cx="84" cy="130" r="9" /><circle cx="236" cy="130" r="9" /></g><image href="/resources/universe/chains/bitcoin.svg" x="138" y="53" width="44" height="44" /></svg>
        <div role="status"><h2 i18n="@@mempool.relay-tab.we-do-not-measure-this-yet">We do not measure this yet</h2></div>
        <a class="btn btn-primary" [routerLink]="'/blocks' | relativeUrl" i18n="@@mempool.relay-tab.see-new-blocks">See new blocks</a>
      </section>
      <ng-content></ng-content>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
    .off { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
    .off h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    .off .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; text-decoration: none; }
    svg { color: var(--u-brand); fill: none; max-width: clamp(400px, 38.0952vw, 560px); stroke: currentColor; stroke-dasharray: 2 8; stroke-linecap: round; stroke-width: 3; width: 100%; }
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
    { name: $localize`:@@mempool.relay-say.speed:Speed`, path: '/network/blocks', also: ['/network/blocks'] }, { name: $localize`:@@mempool.relay-say.new-blocks:New blocks`, path: '/blocks' }, { name: $localize`:@@mempool.relay-say.compact:Compact`, path: '/network/compact-blocks' },
    { name: $localize`:@@mempool.relay-say.races:Races`, path: '/network/fork-races', also: ['/network/fork-races'] }, { name: $localize`:@@mempool.relay-say.orphans:Orphans`, path: '/blocks/stale' }, { name: $localize`:@@mempool.relay-say.fast-relay:Fast relay`, path: '/network/fibre' },
  ];
}
