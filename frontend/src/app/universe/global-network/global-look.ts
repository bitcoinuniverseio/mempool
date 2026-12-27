import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';

export const plural = (n: number, one: string, many: string): string => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);

/** The program a node says it runs, in the name people know. A node can claim any name. */
export function softwareOf(agent: string | null | undefined): { name: string; core: boolean } {
  const raw = (agent ?? '').trim();
  const satoshi = /^\/Satoshi:(\d+(?:\.\d+)*)/.exec(raw);
  if (satoshi) {
    const parts = satoshi[1].split('.');
    if (parts.length === 3 && parts[0] !== '0' && parts[2] === '0') { parts.pop(); }
    const knots = /knots/i.test(raw);
    return { name: (knots ? 'Bitcoin Knots ' : 'Bitcoin Core ') + parts.join('.'), core: !knots };
  }
  return { name: raw.replace(/^\/+|\/+$/g, '') || $localize`:@@mempool.nodes.unknown:Not known`, core: false };
}

export interface PeerBar { name: string; count: number; core: boolean; }
/** One bar per program, the most used first. */
export function programs(rows: { agent: string; count: number }[]): PeerBar[] {
  const found = new Map<string, PeerBar>();
  for (const row of rows) {
    const { name, core } = softwareOf(row.agent), had = found.get(name);
    if (had) { had.count += row.count; } else { found.set(name, { name, core, count: row.count }); }
  }
  return [...found.values()].sort((a, b) => b.count - a.count);
}

export const lockSays = (v2: boolean | null | undefined): string => v2 === true ? $localize`:@@mempool.nodes.encrypted:Encrypted` : v2 === false ? $localize`:@@mempool.nodes.not-encrypted:Not encrypted` : $localize`:@@mempool.nodes.enc-unknown:Encryption not known`;

/** The port a node listens on when nobody changed it. */
export const usualPort = (network: string): number => (({ testnet: 18333, testnet4: 48333, signet: 38333 }) as Record<string, number>)[network] ?? 8333;

/** People paste "1.2.3.4:8333". Take the port out of it. */
export function splitAddress(input: string, port: number): { host: string; port: number } {
  const text = input.trim(), found = /^\[([0-9a-fA-F:.]+)\](?::(\d{1,5}))?$/.exec(text) ?? /^([^:\s]+):(\d{1,5})$/.exec(text);
  return found ? { host: found[1], port: found[2] ? Number(found[2]) : port } : { host: text, port };
}

/** The heading and tabs of the node pages. */
@Component({
  selector: 'app-global-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Node pages" i18n-aria-label="@@mempool.nodes.pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/network/global' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class GlobalHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.nodes.t-nodes:Nodes`, path: '' }, { name: $localize`:@@mempool.nodes.t-mine:Check mine`, path: '/self-check' }, { name: $localize`:@@mempool.nodes.t-connected:Connected`, path: '/nodes', also: ['/network/global/node'] }, { name: $localize`:@@mempool.nodes.t-first:First contact`, path: '/seeds' }, { name: $localize`:@@mempool.nodes.t-history:History`, path: '/snapshots' }];
}

/** The way from the internet to a node: not tried, open or closed. */
@Component({
  selector: 'app-reach-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 320 112" aria-hidden="true" [class.yes]="open === true" [class.no]="open === false">
      <circle cx="54" cy="52" r="34" /><path d="M20 52h68M54 18c-24 22-24 46 0 68M54 18c24 22 24 46 0 68" />
      <path class="way" d="M104 52h38M178 52h38" />
      <circle class="way seal" cx="160" cy="52" r="17" />
      <path *ngIf="open === true" class="way" d="M151 53l6 6 12-13" />
      <path *ngIf="open === false" class="way" d="M153 45l14 14M167 45l-14 14" />
      <path *ngIf="open === null" class="way" d="M154 47c0-9 13-9 13-1 0 5-7 5-7 9M160 60v1" />
      <rect x="232" y="20" width="76" height="52" rx="6" /><path d="M258 90h24M270 72v18" />
      <image href="/resources/universe/chains/bitcoin.svg" x="256" y="32" width="28" height="28" />
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: clamp(400px, 38.0952vw, 560px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .way { stroke: var(--u-brand); }
    .seal { fill: var(--u-brand-subtle); }
    .yes .way { stroke: var(--u-state-proven); }
    .no .way { stroke: var(--u-state-unavailable); }
    .yes .seal, .no .seal { fill: var(--u-surface-inset); }
  `],
})
export class ReachPictureComponent { @Input() open: boolean | null = null; }

/** Our node in the middle, one dot for each node it talks to. */
@Component({
  selector: 'app-peer-ring', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 240 240" aria-hidden="true">
      <g *ngFor="let d of dots" [class.locked]="d.locked"><line x1="120" y1="120" [attr.x2]="d.x" [attr.y2]="d.y" /><circle [attr.cx]="d.x" [attr.cy]="d.y" [attr.r]="size" /></g>
      <circle class="us" cx="120" cy="120" r="30" /><image href="/resources/universe/chains/bitcoin.svg" x="98" y="98" width="44" height="44" />
    </svg>
    <p><b>{{ says }}</b></p>
    <p class="key" *ngIf="locked !== null && total"><span aria-hidden="true"></span><span i18n="@@mempool.nodes.of-encrypted">{{ locked | number }} of {{ total | number }} encrypted</span></p>
    <p class="quiet" *ngIf="locked === null && total" i18n="@@mempool.nodes.enc-unknown">Encryption not known</p>
  `,
  styles: [`
    :host { display: grid; gap: 8px; justify-items: center; text-align: center; width: 100%; }
    svg { max-width: clamp(260px, 24.7619vw, 364px); stroke: var(--u-border-strong); stroke-width: 2; width: 100%; }
    circle { fill: var(--u-surface-raised); stroke-width: 3; }
    .locked { stroke: var(--u-brand); }
    .locked circle { fill: var(--u-brand); }
    .us { fill: var(--u-surface-inset); }
    p { margin: 0; }
    b { font-size: 1.2rem; }
    .key { align-items: center; display: flex; gap: 8px; }
    .key > span[aria-hidden="true"] { flex: 0 0 14px; background: var(--u-brand); border-radius: 50%; height: 14px; width: 14px; }
    .quiet { color: var(--u-text-secondary); }
  `],
})
export class PeerRingComponent {
  @Input() total = 0;
  /** Null when nobody measured it. */
  @Input() locked: number | null = null;
  get says(): string { return this.total ? this.total === 1 ? $localize`:@@mempool.nodes.talk-one:Talking to 1 other node` : $localize`:@@mempool.nodes.talk:Talking to ${this.total.toLocaleString('en-US')}:INTERPOLATION: other nodes` : $localize`:@@mempool.nodes.talk-none:Talking to no one right now`; }
  get size(): number { return this.total > 60 ? 3.5 : this.total > 24 ? 5.5 : 9; }
  /** Every node gets its own dot up to 150, so the picture never rounds. */
  get dots(): { x: number; y: number; locked: boolean }[] {
    const n = this.total;
    if (n < 1 || n > 150) { return []; }
    return Array.from({ length: n }, (_, i) => {
      const angle = i / n * 2 * Math.PI - Math.PI / 2, far = n > 24 ? 104 - i % 3 * 20 : 100;
      return { x: Math.round(120 + far * Math.cos(angle)), y: Math.round(120 + far * Math.sin(angle)), locked: i < (this.locked ?? 0) };
    });
  }
}

export const GLOBAL_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr)); list-style: none; margin: 0 0 16px; padding: 0; }
  .core { background: var(--u-logo-plate); border-radius: 50%; flex: none; }
  .cards > li { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; padding: 16px; }
  .cards > li:only-child { grid-column: 1 / -1; justify-self: center; width: min(100%, 480px); }
  .cards b { font-size: 1.1rem; }
  .quiet { color: var(--u-text-secondary); }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .mid { margin: 16px 0; text-align: center; }
  .facts { list-style: none; margin: 0; padding: 0; width: 100%; }
  .facts li { border-top: 1px solid var(--u-border); display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: space-between; padding: 12px 0; text-align: left; }
  .facts li > :last-child { font-weight: 700; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  .more { margin: 8px 0 0; text-align: left; }
  .more dt { color: var(--u-text-secondary); font-weight: 400; }
  .more dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
