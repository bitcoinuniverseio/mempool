import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TimestampAnchor } from './opentimestamps.service';

export interface StampedBlock { hash: string; height: number; at: string; root: string; helpers: string[]; }
/** One card for each block. Several helpers can put the same stamp in one block, so their counts are never added up. */
export function stampedBlocks(anchors: TimestampAnchor[] | null | undefined): StampedBlock[] {
  const blocks = new Map<string, StampedBlock>();
  for (const a of anchors ?? []) {
    const block = blocks.get(a.block_hash) ?? { hash: a.block_hash, height: a.block_height, at: a.anchored_at, root: a.merkle_root, helpers: [] };
    if (a.calendar_id && !block.helpers.includes(a.calendar_id)) { block.helpers.push(a.calendar_id); }
    blocks.set(a.block_hash, block);
  }
  return [...blocks.values()].sort((a, b) => b.height - a.height);
}

/** The heading and tabs of the timestamp pages. */
@Component({
  selector: 'app-timestamp-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Timestamp pages" i18n-aria-label="@@mempool.stamp.pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class TimestampHeadComponent {
  @Input() heading = '';
  readonly tabs = [{ name: $localize`:@@mempool.stamp.t-start:Start`, path: '/tools/timestamp' }, { name: $localize`:@@mempool.stamp.t-stamp:Stamp`, path: '/tools/timestamp/stamp' }, { name: $localize`:@@mempool.stamp.t-check:Check`, path: '/tools/timestamp/verify' }, { name: $localize`:@@mempool.stamp.t-in:In Bitcoin`, path: '/intelligence/timestamps/batches' }, { name: $localize`:@@mempool.stamp.t-helpers:Helpers`, path: '/intelligence/timestamps/calendars' }];
}

/** The blocks that hold stamps made here. */
@Component({
  selector: 'app-stamped-blocks', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      <li *ngFor="let b of blocks">
        <img src="/resources/universe/chains/bitcoin.svg" alt="" width="44" height="44">
        <div><a [routerLink]="['/block' | relativeUrl, b.hash]" i18n="@@mempool.stamp.block-n">Block {{ b.height | number }}</a><span>{{ b.at | date:'d MMM y, HH:mm' }}</span></div>
        <details *ngIf="more"><summary i18n="@@mempool.common.details">Details</summary><dl><dt i18n="@@mempool.stamp.t-helpers">Helpers</dt><dd>{{ b.helpers.join(', ') || unknown }}</dd><dt i18n="@@mempool.stamp.block-hash">Block hash</dt><dd>{{ b.hash }}</dd><dt i18n="@@mempool.stamp.root">Merkle root</dt><dd>{{ b.root }}</dd></dl></details>
      </li>
    </ul>
  `,
  styles: [`
    ul { display: grid; gap: 12px; list-style: none; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
    li { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 0 14px; grid-template-columns: 44px minmax(0, 1fr); padding: 16px; }
    a { align-items: center; color: var(--u-brand); display: flex; font-size: 1.15rem; font-weight: 700; min-height: 44px; }
    span { color: var(--u-text-secondary); }
    details { grid-column: 1 / -1; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 10px; list-style: none; min-height: 44px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; flex: none; height: 9px; margin-top: -5px; transform: rotate(45deg); width: 9px; }
    details[open] > summary::after { margin-top: 5px; transform: rotate(225deg); }
    dl { margin: 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0 0 12px; overflow-wrap: anywhere; }
  `],
})
export class StampedBlocksComponent {
  readonly unknown = $localize`:@@mempool.nodes.unknown:Not known`;
  @Input() blocks: StampedBlock[] = [];
  @Input() more = false;
}

export const TIMESTAMP_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .quiet { color: var(--u-text-secondary); }
  .mid { margin: 24px 0 16px; text-align: center; }
  .big { font-size: clamp(1.7rem, 8vw, 2.6rem); font-weight: 700; line-height: 1.15; }
`;
