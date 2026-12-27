import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** The heading and tabs every shared wallet page starts with. */
@Component({
  selector: 'app-shared-wallet-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Shared wallet pages" i18n-aria-label="@@mempool.sw-tab.shared-wallet-pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: tab.path ? 'subset' : 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/tools/multiparty' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class SharedWalletHeadComponent {
  @Input() heading = '';
  /** No tab for devices: nobody has tested one yet, so it only led to an empty page. */
  readonly tabs = [
    { name: $localize`:@@mempool.vault-plan.keys:Keys`, path: '' }, { name: $localize`:@@mempool.sw-word.set-up:Set up`, path: '/bsms' }, { name: $localize`:@@mempool.sw-word.time-lock:Time lock`, path: '/policies' },
    { name: $localize`:@@mempool.silent.labels:Labels`, path: '/labels' }, { name: $localize`:@@mempool.common.check:Check`, path: '/musig2' },
  ];
}

export type KeyState = 'used' | 'spare' | 'lost' | 'stolen';

/** A row of keys and the vault they do or do not open. */
@Component({
  selector: 'app-key-row', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span *ngFor="let state of keys" [class]="'key ' + state"><svg viewBox="0 0 48 48"><circle cx="16" cy="24" r="9" /><path d="M25 24h18M36 24v7M42 24v5" /><path *ngIf="state === 'lost' || state === 'stolen'" class="off" d="M8 40 40 8" /></svg></span>
    <svg class="vault" [class.open]="open" viewBox="0 0 48 48"><path [attr.d]="open ? 'M14 21v-6a10 10 0 0 1 19-4' : 'M14 21v-6a10 10 0 0 1 20 0v6'" /><rect x="8" y="21" width="32" height="22" rx="5" /><path d="M24 29v6" /></svg>
  `,
  styles: [`
    :host { align-items: center; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
    svg { display: block; fill: none; height: 40px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 40px; }
    .key { border: 2px solid var(--u-border); border-radius: 50%; color: var(--u-text-muted); padding: 5px; }
    .used { background: var(--u-brand-subtle); border-color: var(--u-brand); color: var(--u-brand); }
    .stolen { border-color: var(--u-state-unavailable); color: var(--u-state-unavailable); }
    .lost { border-style: dashed; }
    .stolen .off { display: none; }
    .vault { color: var(--u-text-muted); height: 56px; margin-left: 8px; width: 56px; }
    .vault.open { color: var(--u-state-proven); }
  `],
})
export class KeyRowComponent {
  @Input() keys: readonly KeyState[] = [];
  @Input() open = false;
}

export const SHARED_WALLET_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
  p { margin: 0; }
  .grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); margin: 0; padding: 0; }
  .panel { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; flex-direction: column; gap: 16px; padding: 24px 16px; text-align: center; }
  .picks { border: 0; display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(46%, 150px), 1fr)); margin: 0 0 16px; padding: 0; }
  .pick { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; flex-direction: column; font-weight: 700; justify-content: center; min-height: 64px; padding: 8px; }
  .pick small { font-size: 1rem; font-weight: 400; }
  .pick[aria-pressed=true] { background: var(--u-brand-subtle); border-color: var(--u-brand); }
  .pick:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  .btn { align-items: center; display: inline-flex; justify-content: center; min-height: 48px; padding-inline: 24px; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
`;
