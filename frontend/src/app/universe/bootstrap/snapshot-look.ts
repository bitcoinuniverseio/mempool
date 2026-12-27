import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';
import { NodeBootstrapCheckName } from './bootstrap.service';

const from = (words: Record<string, string>, key: unknown, otherwise: string): string => new Map(Object.entries(words)).get(String(key)) ?? otherwise;
/** "Checked" only when a run over the real file ended well. */
export const snapshotSays = (status: unknown): string => from({ pinned_core: $localize`:@@mempool.snap-word.checked-and-right:Checked and right`, invalid: $localize`:@@mempool.snap-word.wrong-do-not-use-it:Wrong. Do not use it.`, pending: $localize`:@@mempool.snap-word.being-checked:Being checked`, verifying: $localize`:@@mempool.snap-word.being-checked:Being checked`, unverified: $localize`:@@mempool.light.unchecked:Not checked yet` }, status, $localize`:@@mempool.absp.not-known:Not known`);
export const phaseSays = (phase: unknown): string => from({
  traditional_ibd: $localize`:@@mempool.snap-word.getting-every-block:Getting every block`, snapshot_loading: $localize`:@@mempool.snap-word.loading-the-snapshot:Loading the snapshot`, snapshot_active_syncing_to_tip: $localize`:@@mempool.snap-word.catching-up:Catching up`, snapshot_at_tip: $localize`:@@mempool.snap-word.up-to-date-old-blocks-to-check:Up to date, old blocks to check`,
  background_validation: $localize`:@@mempool.snap-word.in-use-checking-old-blocks:In use, checking old blocks`, snapshot_validated_pending_cleanup: $localize`:@@mempool.snap-word.everything-checked:Everything checked`, fully_validated: $localize`:@@mempool.snap-word.everything-checked:Everything checked`, snapshot_failed: $localize`:@@mempool.snap-word.the-snapshot-was-wrong:The snapshot was wrong`,
}, phase, $localize`:@@mempool.absp.not-known:Not known`);
export const CHECK_NAMES: Record<NodeBootstrapCheckName, string> = {
  file_size: $localize`:@@mempool.snap-word.size-of-the-file:Size of the file`, sha256: $localize`:@@mempool.snap-word.fingerprint-of-the-file:Fingerprint of the file`, manifest_signature: $localize`:@@mempool.snap-word.signed-by-its-maker:Signed by its maker`, network_magic: $localize`:@@mempool.snap-word.made-for-this-network:Made for this network`,
  base_block_hash: $localize`:@@mempool.snap-word.taken-at-the-right-block:Taken at the right block`, base_height: $localize`:@@mempool.snap-word.right-block-number:Right block number`, coins_count: $localize`:@@mempool.snap-word.number-of-coins:Number of coins`, utxo_commitment: $localize`:@@mempool.snap-word.the-one-bitcoin-core-expects:The one Bitcoin Core expects`,
};
export const gigabytes = (bytes: unknown): string => typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 ? (bytes / 1073741824).toFixed(1) + ' GB' : $localize`:@@mempool.snap-word.size-not-known:Size not known`;

/** The heading and tabs of the snapshot pages. */
@Component({
  selector: 'app-snapshot-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Node setup pages" i18n-aria-label="@@mempool.snap-tab.node-setup-pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/node/bootstrap' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 10px; }
  `],
})
export class SnapshotHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.snap-say.t-start:Start`, path: '' }, { name: $localize`:@@mempool.snapshot.snapshots:Snapshots`, path: '/snapshots', also: ['/node/bootstrap/snapshot'] }, { name: $localize`:@@mempool.common.check:Check`, path: '/verify' }, { name: $localize`:@@mempool.snap-say.t-plan:Plan`, path: '/planner' }, { name: $localize`:@@mempool.snap-say.t-progress:Progress`, path: '/chainstates' }];
}

/** What a page shows while we offer no snapshot or see no node. */
@Component({
  selector: 'app-snapshot-off', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <img src="/resources/universe/brands/bitcoin-core.png" alt="" width="64" height="64">
      <div role="status"><h2>{{ title }}</h2></div>
      <p i18n="@@mempool.snap-tab.bitcoin-core-can-load-one-from-any">Bitcoin Core can load one from anywhere, and checks it itself.</p>
      <a class="btn btn-primary" href="https://github.com/bitcoin/bitcoin/blob/master/doc/assumeutxo.md" target="_blank" rel="noopener noreferrer"><ng-container i18n="@@mempool.snap-tab.see-how">See how</ng-container><span class="visually-hidden" i18n="@@mempool.snap-tab.at-bitcoin-core-opens-a-new-tab"> at Bitcoin Core (opens a new tab)</span></a>
    </section>
  `,
  styles: [`
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 32px 16px; text-align: center; }
    img { background: var(--u-logo-plate); border-radius: 14px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; text-decoration: none; }
  `],
})
export class SnapshotOffComponent { @Input() title = $localize`:@@mempool.snap-word.we-have-no-snapshot-to-offer-yet:We have no snapshot to offer yet`; }

export const SNAPSHOT_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .quiet { color: var(--u-text-secondary); }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .wide { width: 100%; }
  .big { font-size: clamp(1.7rem, 8vw, 2.6rem); font-weight: 700; line-height: 1.15; }
  .mid { margin: 24px 0; text-align: center; }
  .field { display: grid; gap: 8px; text-align: left; width: 100%; }
  .field label { font-size: 1.1rem; font-weight: 700; margin: 0; }
  .field input { min-height: 52px; }
  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); list-style: none; margin: 0 0 16px; padding: 0; width: 100%; }
  .cards > li { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; padding: 16px; position: relative; }
  .pair { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); width: 100%; }
  .pair > div { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 14px 8px; }
  .pair b { display: block; font-size: 1.15rem; }
  .bar { background: var(--u-surface-inset); border-radius: 999px; display: block; height: 14px; overflow: hidden; width: 100%; }
  .bar i { background: var(--u-brand); border-radius: 999px; display: block; height: 100%; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 10px; justify-content: center; list-style: none; min-height: 44px; }
  summary::-webkit-details-marker { display: none; }
  summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; flex: none; height: 9px; margin-top: -5px; transform: rotate(45deg); width: 9px; }
  details[open] > summary::after { margin-top: 5px; transform: rotate(225deg); }
  .more { margin: 8px 0 0; text-align: left; width: 100%; }
  .more dt { color: var(--u-text-secondary); font-weight: 400; }
  .more dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
