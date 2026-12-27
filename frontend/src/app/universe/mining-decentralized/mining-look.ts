import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';
import { DecentralizedMiningApiService, MiningShare } from './decentralized-mining.service';

export type WayKind = 'pool' | 'datum' | 'p2pool' | 'braidpool';
export interface Way { kind: WayKind; name: string; picks: string; pays: string; today: string; ready: boolean; says: string; site?: string; siteName?: string; }

/** Readiness is each project's own word, read on 25 December 2026. */
export const WAYS: Way[] = [
  { kind: 'pool', name: 'Usual pool', picks: 'The pool', pays: 'The pool', today: 'Yes', ready: true, says: 'One company picks the payments for everyone.' },
  { kind: 'datum', name: 'DATUM', picks: 'You', pays: 'OCEAN', today: 'Yes, in beta', ready: true, says: 'You build the block. OCEAN shares out the reward.', site: 'https://ocean.xyz/docs/datum-setup', siteName: 'Set up DATUM' },
  { kind: 'p2pool', name: 'P2Pool', picks: 'You', pays: 'The block itself', today: 'On a test network', ready: false, says: 'Miners check each other. There is no company.', site: 'https://p2poolv2.org/', siteName: 'Try the test network' },
  { kind: 'braidpool', name: 'Braidpool', picks: 'You', pays: 'All miners together', today: 'Still being built', ready: false, says: 'Many small blocks, woven together, so less work is lost.', site: 'https://github.com/braidpool/braidpool', siteName: 'Follow the project' },
];
const SERVER_NAME: Record<string, string> = { datum: 'datum_gateway', p2pool: 'p2pool_v2', braidpool: 'braidpool' };
export const wayOf = (protocol: string | undefined): Way | undefined => protocol ? WAYS.find(w => SERVER_NAME[w.kind] === protocol) : undefined;

/** What happened to one piece of work, strongest true statement first. */
export function shareSays(s: Pick<MiningShare, 'is_valid' | 'states'>): { text: string; look: 'good' | 'bad' | '' } {
  const has = (state: string): boolean => (s.states ?? []).includes(state);
  if (has('paid_on_chain')) { return { text: 'Paid on Bitcoin', look: 'good' }; }
  if (s.is_valid === false || has('rejected_by_coordinator')) { return { text: 'Not counted', look: 'bad' }; }
  if (has('orphaned') || has('stale')) { return { text: 'Came too late', look: 'bad' }; }
  return s.is_valid === true ? { text: 'Counted', look: 'good' } : { text: 'Not checked yet', look: '' };
}

/** The heading and tabs of the mining pages. */
@Component({
  selector: 'app-mining-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Mining pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/mining/decentralized' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 5vw, 2.2rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class MiningHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: 'Who decides?', path: '' }, { name: 'DATUM', path: '/datum' }, { name: 'P2Pool', path: '/p2pool', also: ['/mining/decentralized/share'] }, { name: 'Braidpool', path: '/braidpool' }, { name: 'Compare', path: '/compare' }];
}

interface Scene { miners: number[][]; blocks: number[][]; links: string[]; pool?: number[]; alt: string; }
const SCENES: Record<WayKind, Scene> = {
  pool: { miners: [[8, 10], [8, 60], [8, 110]], pool: [136, 50], blocks: [[272, 58]], links: ['M52 23C100 23 90 75 132 75', 'M52 75H132', 'M52 123C100 123 90 75 132 75', 'M190 75H268'], alt: 'Three miners work for one pool. The pool fills the block.' },
  datum: { miners: [[8, 10], [8, 60], [8, 110]], pool: [252, 50], blocks: [[92, 6], [92, 56], [92, 106]], links: ['M52 23H88', 'M52 73H88', 'M52 123H88', 'M130 23C200 23 190 75 248 75', 'M130 75H248', 'M130 123C200 123 190 75 248 75'], alt: 'Each miner fills their own block. The pool only shares out the reward.' },
  p2pool: { miners: [[31, 112], [141, 112], [251, 112]], blocks: [[34, 34], [144, 34], [254, 34]], links: ['M51 108V72', 'M161 108V72', 'M271 108V72', 'M72 51H140', 'M182 51H250'], alt: 'Each miner fills their own block, and the blocks form one chain. There is no pool.' },
  braidpool: { miners: [[31, 120], [141, 120], [251, 120]], blocks: [[34, 64], [144, 64], [254, 64], [89, 4], [199, 4]], links: ['M51 116V102', 'M161 116V102', 'M271 116V102', 'M72 81H140', 'M182 81H250', 'M62 60 88 34', 'M127 34 150 60', 'M172 60 198 34', 'M237 34 262 60', 'M127 21H195'], alt: 'Many small blocks linked to several others at once, like a braid. There is no pool.' },
};

/** Who fills the block. The colour is always on whoever picks the payments. */
@Component({
  selector: 'app-mining-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 320 150" role="img" [attr.aria-label]="scene.alt">
      <path *ngFor="let d of scene.links" class="link" [attr.d]="d" />
      <g *ngFor="let m of scene.miners" [attr.transform]="'translate(' + m[0] + ' ' + m[1] + ')'"><rect width="40" height="27" rx="6" /><circle cx="14" cy="13.500" r="7.500" /><path d="M14 9v9M9.500 13.500h9M28 9h6M28 14h6M28 19h6" /></g>
      <g *ngFor="let b of scene.blocks" [class.hot]="kind !== 'pool'" [attr.transform]="'translate(' + b[0] + ' ' + b[1] + ')'"><rect width="34" height="34" rx="6" /><path class="fill" d="M7 7h9v9H7zM19 7h8v5h-8zM19 15h8v12h-8zM7 19h9v8H7z" /></g>
      <g *ngIf="scene.pool as p" [class.hot]="kind === 'pool'" [attr.transform]="'translate(' + p[0] + ' ' + p[1] + ')'"><rect width="54" height="50" rx="8" /><path d="M12 14h8M34 14h8M12 25h8M34 25h8M21 50V36h12v14" /></g>
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: 400px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.500; width: 100%; }
    rect { fill: var(--u-surface-raised); }
    .link { stroke-dasharray: 1 6; }
    .hot { color: var(--u-brand); }
    .hot rect { fill: var(--u-brand-subtle); }
    .fill { fill: currentColor; stroke: none; }
  `],
})
export class MiningPictureComponent {
  @Input() kind: WayKind = 'pool';
  get scene(): Scene { return SCENES[this.kind]; }
}

export const MINING_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: 720px; padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .lines { display: grid; gap: 10px 16px; grid-template-columns: auto 1fr; margin: 0; max-width: 440px; width: 100%; }
  .lines dt { color: var(--u-text-secondary); font-weight: 400; text-align: left; }
  .lines dd { font-weight: 700; margin: 0; text-align: right; }
  .rows { display: grid; gap: 12px; list-style: none; margin: 0 auto; max-width: 720px; padding: 0; text-align: left; width: 100%; }
  .rows a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 12px; min-height: 60px; padding: 12px 16px; text-decoration: none; }
  .rows a:hover { border-color: var(--u-brand); }
  .rows a > :last-child { font-weight: 700; margin-left: auto; text-align: right; }
  .rows small { color: var(--u-text-secondary); display: block; font-size: 1rem; }
  .panel .rows a { background: var(--u-surface-inset); border-color: transparent; }
  .mid { margin: 24px 0 16px; text-align: center; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
`;

/** One way to mine without a boss: picture, three facts, and its latest work when we can read it. */
@Component({
  selector: 'app-mining-way', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, MiningHeadComponent, MiningPictureComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <app-mining-head [heading]="way.name"></app-mining-head>
      <section class="panel">
        <app-mining-picture [kind]="kind"></app-mining-picture>
        <h2>{{ way.says }}</h2>
        <dl class="lines"><dt>Picks the payments</dt><dd class="good">{{ way.picks }}</dd><dt>Pays you</dt><dd>{{ way.pays }}</dd><dt>Use it today?</dt><dd>{{ way.today }}</dd></dl>
        <a class="btn btn-primary" [href]="way.site" target="_blank" rel="noopener noreferrer">{{ way.siteName }}<span class="visually-hidden"> (opens a new tab)</span></a>
        <a *ngIf="kind === 'datum'" class="btn btn-outline-primary" [routerLink]="'/mining/pool/ocean' | relativeUrl">Blocks OCEAN found</a>
      </section>
      <ng-container *ngIf="shares.length">
        <h2 class="mid">Latest work</h2>
        <ul class="rows"><li *ngFor="let s of shares"><a [routerLink]="['/mining/decentralized/share' | relativeUrl, s.share_id]"><span><b>{{ s.height | number }}</b><small>{{ s.mined_at | date:'MMM d, h:mm a' }}</small></span><span [ngClass]="says(s).look">{{ says(s).text }}</span></a></li></ul>
      </ng-container>
    </div>
  `,
  styles: [MINING_STYLES],
})
export class MiningWayComponent implements OnInit, OnDestroy {
  @Input() kind: WayKind = 'datum';
  loading = true;
  error: string | null = null;
  shares: MiningShare[] = [];
  readonly says = shareSays;
  private sub?: Subscription;
  constructor(private api: DecentralizedMiningApiService, private cdr: ChangeDetectorRef) {}
  get way(): Way { return WAYS.find(w => w.kind === this.kind)!; }

  ngOnInit(): void {
    this.sub = this.api.getShares$().subscribe({
      next: rows => { this.shares = (Array.isArray(rows) ? rows : []).filter(s => s.protocol_id === SERVER_NAME[this.kind]).slice(0, 10); this.loading = false; this.cdr.markForCheck(); },
      error: err => { this.error = loadFailureMessage(classifyLoadFailure(err)); this.loading = false; this.cdr.markForCheck(); },
    });
  }
  ngOnDestroy(): void { this.sub?.unsubscribe(); }
}
