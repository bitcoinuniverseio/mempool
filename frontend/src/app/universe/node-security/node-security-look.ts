import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';

const pick = (words: Record<string, string>, key: unknown): string => new Map(Object.entries(words)).get(String(key)) ?? $localize`:@@mempool.node-safe.unknown:Not known`;
export const seriousSays = (severity: unknown): string => pick({ low: $localize`:@@mempool.node-safe.small:Small problem`, medium: $localize`:@@mempool.node-safe.problem:Problem`, high: $localize`:@@mempool.node-safe.serious:Serious problem`, critical: $localize`:@@mempool.node-safe.very:Very serious problem` }, severity);
export const exposureSays = (state: unknown): string => pick({
  affected: $localize`:@@mempool.node-safe.has:Has a known problem`, affected_but_mitigated: $localize`:@@mempool.node-safe.in-check:Has a known problem, kept in check`, fixed: $localize`:@@mempool.node-safe.fixed:Problem fixed`, not_affected: $localize`:@@mempool.node-safe.none:No known problem`, configuration_not_exposed: $localize`:@@mempool.node-safe.not-reach:The problem does not reach it`,
}, state);
export const supportSays = (state: unknown): string => pick({ supported: $localize`:@@mempool.node-safe.updates:Gets updates`, maintenance: $localize`:@@mempool.node-safe.important:Gets only important fixes`, end_of_life: $localize`:@@mempool.node-safe.no-updates:No more updates` }, state);
export const ordersFrom = (state: unknown): string => pick({ localhost_only: $localize`:@@mempool.node-safe.this-computer:This computer only`, private_subnet: $localize`:@@mempool.node-safe.own-network:Its own network only`, public_authenticated: $localize`:@@mempool.node-safe.internet:The internet, with a password` }, state);
/** Only a real web link may become a link. */
export const webLink = (url: unknown): string | null => typeof url === 'string' && /^https:\/\/[^\s]+$/.test(url) ? url : null;

export interface ListedFile { hash: string; name: string; }
/** Reads the list Bitcoin Core publishes next to its downloads: one fingerprint and one file name on each line. */
export function readList(text: string): ListedFile[] {
  return text.split(/\r?\n/).map(line => /^([0-9a-f]{64}) [ *](\S.*)$/i.exec(line)).filter((m): m is RegExpExecArray => !!m).map(m => ({ hash: m[1].toLowerCase(), name: m[2].trim() }));
}
export type FileAnswer = { state: 'same'; name: string } | { state: 'different' | 'missing' };
/** The fingerprint decides. A name can be copied, and browsers add "(1)" to it. */
export function compareFile(hash: string, name: string, list: ListedFile[]): FileAnswer {
  const same = list.find(f => f.hash === hash.toLowerCase());
  if (same) { return { state: 'same', name: same.name }; }
  const plain = name.replace(/ ?\(\d+\)(?=\.)/, '');
  return { state: list.some(f => f.name === plain) ? 'different' : 'missing' };
}

/** The heading and tabs of the node safety pages. */
@Component({
  selector: 'app-node-safe-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Node safety pages" i18n-aria-label="@@mempool.node-safe.pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/node/security' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class NodeSafeHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.node-safe.t-start:Start`, path: '', also: ['/node/security/fleet', '/node/security/node'] }, { name: $localize`:@@mempool.node-safe.t-download:My download`, path: '/artifacts' }, { name: $localize`:@@mempool.node-safe.t-problems:Problems`, path: '/advisories', also: ['/node/security/advisory'] }, { name: $localize`:@@mempool.node-safe.t-versions:Versions`, path: '/releases', also: ['/node/security/upgrade'] }, { name: $localize`:@@mempool.node-safe.t-lock:Lock it`, path: '/configuration' }];
}

/** Where to look while we keep no list ourselves. */
@Component({
  selector: 'app-node-safe-off', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel">
      <img *ngIf="place.url" src="/resources/universe/brands/bitcoin-core.png" alt="" width="64" height="64">
      <div role="status"><h2>{{ place.title }}</h2></div>
      <a *ngIf="place.url" class="btn btn-primary" [href]="place.url" target="_blank" rel="noopener noreferrer">{{ place.action }}<span class="visually-hidden" i18n="@@mempool.node-safe.tab"> (opens a new tab)</span></a>
      <a class="btn" [class.btn-primary]="!place.url" [class.btn-outline-primary]="place.url" [routerLink]="'/node/security/artifacts' | relativeUrl" i18n="@@mempool.node-safe.check-download">Check my download</a>
    </section>
  `,
  styles: [`
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 32px 16px; text-align: center; }
    img { background: var(--u-logo-plate); border-radius: 14px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; text-decoration: none; }
  `],
})
export class NodeSafeOffComponent {
  @Input() view = '';
  get place(): { title: string; url?: string; action?: string } {
    if (this.view === 'advisories' || this.view === 'advisory') { return { title: $localize`:@@mempool.node-safe.core-problems:Bitcoin Core lists every known problem`, url: 'https://bitcoincore.org/en/security-advisories/', action: $localize`:@@mempool.node-safe.see-problems:See known problems` }; }
    if (this.view === 'releases') { return { title: $localize`:@@mempool.node-safe.core-versions:Bitcoin Core lists every version`, url: 'https://bitcoincore.org/en/lifecycle/', action: $localize`:@@mempool.node-safe.supported:Is my version still supported?` }; }
    return { title: $localize`:@@mempool.node-safe.no-nodes:We do not show our own nodes yet` };
  }
}

export const NODE_SAFE_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .quiet { color: var(--u-text-secondary); }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .field { display: grid; gap: 8px; text-align: left; width: 100%; }
  .field label { font-size: 1.1rem; font-weight: 700; margin: 0; }
  .field input { min-height: 52px; }
  .wide { width: 100%; }
  .big { font-size: clamp(1.7rem, 8vw, 2.6rem); font-weight: 700; line-height: 1.15; }
  .note { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 16px; width: 100%; }
  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); list-style: none; margin: 0 0 16px; padding: 0; width: 100%; }
  .cards > li { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; padding: 16px; position: relative; text-align: left; }
  .cards .go { align-items: center; color: inherit; display: flex; font-size: 1.1rem; font-weight: 700; gap: 8px; justify-content: space-between; min-height: 44px; text-decoration: none; }
  .cards .go span { min-width: 0; }
  .cards .go::before { border-radius: var(--u-radius-lg); content: ''; inset: 0; position: absolute; }
  .cards .go::after { border: solid var(--u-brand); border-width: 2.5px 2.5px 0 0; content: ''; flex: none; height: 11px; transform: rotate(45deg); width: 11px; }
  .mid { margin: 24px 0 16px; text-align: center; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 10px; justify-content: center; list-style: none; min-height: 44px; }
  summary::-webkit-details-marker { display: none; }
  summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; flex: none; height: 9px; margin-top: -5px; transform: rotate(45deg); width: 9px; }
  details[open] > summary::after { margin-top: 5px; transform: rotate(225deg); }
  .more { margin: 8px 0 0; text-align: left; width: 100%; }
  .more dt { color: var(--u-text-secondary); font-weight: 400; }
  .more dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
