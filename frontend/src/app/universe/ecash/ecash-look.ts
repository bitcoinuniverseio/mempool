import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import type { CashuMint } from './ecash.service';

/** Digits after the point, per currency. Cashu counts every currency in its smallest unit (NUT-01). */
const DIGITS: Record<string, number> = { usd: 2, eur: 2, gbp: 2, chf: 2, cad: 2, aud: 2, usdt: 2, usdc: 2, eurc: 2, jpy: 0, gyen: 0, bhd: 3 };

/** What a token says it is worth. An unknown currency keeps its raw number, because guessing its cents could be 100 times wrong. */
export function worth(amount: string, unit: string): string {
  if (!/^\d+$/.test(amount)) { return $localize`:@@mempool.absp.not-known:Not known`; }
  const group = (n: string): string => n.replace(/\B(?=(\d{3})+$)/g, ',');
  const u = unit.toLowerCase();
  if (u === 'sat' || u === 'btc') { return group(amount) + (amount === '1' ? ' sat' : ' sats'); }
  if (u === 'msat') { const s = amount.padStart(4, '0'), rest = s.slice(-3).replace(/0+$/, ''); const n = group(s.slice(0, -3)) + (rest ? '.' + rest : ''); return n + (n === '1' ? ' sat' : ' sats'); }
  const digits = DIGITS[u];
  if (digits === undefined) { return group(amount) + ' ' + (u === 'unit not declared' ? '(currency not stated)' : unit); }
  if (digits === 0) { return group(amount) + ' ' + u.toUpperCase(); }
  const s = amount.padStart(digits + 1, '0');
  return group(s.slice(0, -digits)) + '.' + s.slice(-digits) + ' ' + u.toUpperCase();
}

/** The part of an address a person can recognise. */
export function hostOf(url: string): string { try { return new URL(url).host || url; } catch { return url; } }

const CAN: [number, string][] = [[4, $localize`:@@mempool.ecash-word.fill-it-over-lightning:Fill it over Lightning`], [5, $localize`:@@mempool.ecash-word.pay-lightning-bills:Pay Lightning bills`], [9, $localize`:@@mempool.ecash-word.restore-a-lost-wallet:Restore a lost wallet`], [11, $localize`:@@mempool.ecash-word.lock-it-to-one-person:Lock it to one person`]];
export const canOf = (nuts: number[] | null | undefined): { name: string; yes: boolean }[] | null =>
  Array.isArray(nuts) ? CAN.map(([n, name]) => ({ name, yes: nuts.includes(n) })) : null;

/** The heading and tabs of the ecash pages. */
@Component({
  selector: 'app-ecash-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Ecash pages" i18n-aria-label="@@mempool.ecash-tab.ecash-pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: tab.path ? 'subset' : 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/ecash' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class EcashHeadComponent {
  @Input() heading = '';
  readonly tabs = [{ name: $localize`:@@mempool.ecash-word.ecash:Ecash`, path: '' }, { name: $localize`:@@mempool.nodes.t-mine:Check mine`, path: '/inspect' }, { name: 'Cashu', path: '/cashu' }, { name: 'Fedimint', path: '/fedimint' }];
}

/** Who must agree before the group's bitcoin moves. */
@Component({
  selector: 'app-guardians', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="people" *ngIf="shown.length" aria-hidden="true"><svg *ngFor="let hot of shown" [class.hot]="hot" viewBox="0 0 24 28"><circle cx="12" cy="8" r="5" /><path d="M2 26c0-13 20-13 20 0" /></svg></div>
    <p><b>{{ known ? share(need, of) : say.notKnown }}</b>&ngsp;<ng-container i18n="@@mempool.ecash-tab.must-agree-to-move-the-bitcoin">must agree to move the bitcoin</ng-container></p>
  `,
  styles: [`
    :host { display: grid; gap: 12px; justify-items: center; text-align: center; width: 100%; }
    .people { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
    svg { fill: none; height: 44px; stroke: var(--u-border-strong); stroke-linecap: round; stroke-width: 2.500; width: 38px; }
    .hot { stroke: var(--u-brand); }
    .hot circle, .hot path { fill: var(--u-brand-subtle); }
    p { margin: 0; }
    b { font-size: 1.2rem; }
  `],
})
export class GuardiansComponent {
  share(need: number | string, of: number | string): string { return $localize`:@@mempool.ecash-word.share:${need}:need: of ${of}:of:`; }
  /** Words the page switches between. */
  readonly say = {
    notKnown: $localize`:@@mempool.absp.not-known:Not known`,
  };
  @Input() need: number | null = null;
  @Input() of: number | null = null;
  get known(): boolean { return Number.isInteger(this.need) && Number.isInteger(this.of) && this.need! > 0 && this.of! >= this.need!; }
  get shown(): boolean[] { return this.known && this.of! <= 20 ? Array.from({ length: this.of! }, (_, i) => i < this.need!) : []; }
}

/** What a mint lets you do. */
@Component({
  selector: 'app-mint-can', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul *ngIf="can as list; else none"><li *ngFor="let c of list" [class.no]="!c.yes"><span aria-hidden="true">{{ c.yes ? '✓' : '×' }}</span>{{ c.name }}<span class="visually-hidden">{{ c.yes ? spoken.yes : spoken.no }}</span></li></ul>
    <ng-template #none><p i18n="@@mempool.ecash-tab.what-it-can-do-not-known">What it can do: Not known</p></ng-template>
  `,
  styles: [`
    ul { display: grid; gap: 8px; list-style: none; margin: 0; padding: 0; text-align: left; }
    li { align-items: center; display: flex; gap: 10px; }
    li > span:first-child { color: var(--u-state-proven); font-size: 1.2rem; font-weight: 700; text-align: center; width: 24px; }
    .no, .no > span:first-child { color: var(--u-text-secondary); }
    p { color: var(--u-text-secondary); margin: 0; }
  `],
})
export class MintCanComponent {
  /** Read aloud after each name. */
  readonly spoken = { yes: $localize`:@@mempool.common.said-yes:, yes`, no: $localize`:@@mempool.common.said-no:, no` };
@Input() nuts: CashuMint['nuts_supported'] = null;
  get can(): { name: string; yes: boolean }[] | null { return canOf(this.nuts); }
}

/** What a list shows while no source is connected. */
@Component({
  selector: 'app-ecash-off', standalone: true, imports: [RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="panel"><div role="status"><h2>{{ says }}</h2></div><p i18n="@@mempool.ecash-tab.you-can-still-check-ecash-you-have">You can still check ecash you have.</p><a class="btn btn-primary" [routerLink]="'/ecash/inspect' | relativeUrl" i18n="@@mempool.ecash-tab.check-my-ecash">Check my ecash</a></section>`,
  styles: [`
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 32px 16px; text-align: center; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; }
  `],
})
export class EcashOffComponent { @Input() says = ''; }

export const ECASH_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .u-sample-badge { align-self: center; }
  .cards { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto 16px; max-width: 960px; padding: 0; }
  .cards > * { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 14px; max-width: clamp(520px, 49.5238vw, 728px); justify-self: center; padding: 20px 16px; width: 100%; }
  .who { align-items: center; display: flex; gap: 12px; min-width: 0; }
  .who > span { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .who b { font-size: 1.15rem; }
  .who img { border-radius: 14px; flex: none; }
  small, .quiet { color: var(--u-text-secondary); font-size: 1rem; }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .mid { margin: 24px 0 16px; text-align: center; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  .keys { margin: 8px 0 0; text-align: left; }
  .keys dt { color: var(--u-text-secondary); font-weight: 400; }
  .keys dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
