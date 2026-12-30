import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import type { ReserveProvider } from './reserves.service';

export const btc = (sats: number): string => (sats / 100_000_000).toLocaleString('en-US', { maximumFractionDigits: 4 }) + ' BTC';

export interface Cover { state: 'covered' | 'claimed' | 'short' | 'unknown'; says: string; held: number; owed: number; }

/**
 * What two amounts say together. One missing amount proves nothing, so it is never drawn as covered or short.
 * Enough on paper is only the company's word until its coins and its signature are both confirmed.
 */
export function coverOf(held: number | null | undefined, owed: number | null | undefined, proven = false): Cover {
  const known = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!known(held) || !known(owed)) { return { state: 'unknown', says: $localize`:@@mempool.reserves.unproven:Not proven yet`, held: 0, owed: 0 }; }
  const most = Math.max(held, owed, 1);
  return { state: held < owed ? 'short' : proven ? 'covered' : 'claimed', says: held < owed ? $localize`:@@mempool.reserves.short:Short by ${btc(owed - held)}:INTERPOLATION:` : proven ? $localize`:@@mempool.reserves.covers:Covers what it owes` : $localize`:@@mempool.reserves.claims:Says it has enough`, held: held / most * 100, owed: owed / most * 100 };
}

const KINDS: Record<string, string> = { exchange: $localize`:@@mempool.reserves.k-ex:Exchange`, custodian: $localize`:@@mempool.reserves.k-cu:Keeps bitcoin for others`, lending: $localize`:@@mempool.reserves.k-le:Lender`, wrapped_token_custody: $localize`:@@mempool.reserves.k-to:Backs a token` };
export const kindOf = (p: Pick<ReserveProvider, 'category'>): string => KINDS[p.category] ?? $localize`:@@mempool.reserves.k-co:Company`;

/** The heading and tabs of the reserves pages. */
@Component({
  selector: 'app-reserves-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Reserves pages" i18n-aria-label="@@mempool.reserves.pages">
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/intelligence/reserves' | relativeUrl" i18n="@@mempool.reserves.companies">Companies</a>
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/intelligence/reserves/verify' | relativeUrl" i18n="@@mempool.reserves.check">Check a proof</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class ReservesHeadComponent { @Input() heading = ''; }

/** What a company holds, over what it owes. */
@Component({
  selector: 'app-reserve-bars', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl>
      <div>
        <dt><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="15" rx="3" /><circle cx="12" cy="11.500" r="3.500" /><path d="M6 19v2M18 19v2" /></svg><span i18n="@@mempool.reserves.holds">Holds</span></dt><dd>{{ held == null ? unproven : amount(held) }}</dd>
        <span class="track" [class.none]="cover.state === 'unknown'" aria-hidden="true"><i class="held" [style.width.%]="cover.held"></i></span>
      </div>
      <div>
        <dt><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.500" /><path d="M2.500 20c0-8 13-8 13 0M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2.500.800 3.500 3 3.500 5.500" /></svg><span i18n="@@mempool.reserves.owes">Owes</span></dt><dd>{{ owed == null ? unproven : amount(owed) }}</dd>
        <span class="track" [class.none]="cover.state === 'unknown'" aria-hidden="true"><i [style.width.%]="cover.owed"></i></span>
      </div>
    </dl>
    <p [class.good]="cover.state === 'covered'" [class.bad]="cover.state === 'short'"><span aria-hidden="true">{{ cover.state === 'covered' ? '✓' : cover.state === 'short' ? '!' : '?' }}</span>{{ cover.says }}</p>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    dl { display: grid; gap: 14px; margin: 0; }
    dl div { display: grid; gap: 6px; grid-template-columns: auto 1fr; }
    dt { align-items: center; color: var(--u-text-secondary); display: flex; font-weight: 400; gap: 8px; }
    svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.800; width: 24px; }
    dd { font-size: 1.15rem; font-variant-numeric: tabular-nums; font-weight: 700; margin: 0; text-align: right; }
    .track { background: var(--u-surface-inset); border-radius: 8px; display: block; grid-column: 1 / -1; height: 22px; overflow: hidden; }
    .track.none { background: none; border: 2px dashed var(--u-border-strong); }
    i { background: var(--u-border-strong); border-radius: 8px; display: block; height: 100%; }
    .held { background: var(--u-brand); }
    p { align-items: center; display: flex; font-size: 1.1rem; font-weight: 700; gap: 10px; margin: 16px 0 0; }
    p span { border: 2px solid currentColor; border-radius: 50%; display: grid; flex: none; height: 28px; line-height: 1; place-items: center; width: 28px; }
    .good { color: var(--u-state-proven); }
    .bad { color: var(--u-state-unavailable); }
  `],
})
export class ReserveBarsComponent {
  readonly unproven = $localize`:@@mempool.reserves.not-proven:Not proven`;
  @Input() held: number | null | undefined = null;
  @Input() owed: number | null | undefined = null;
  /** Both the coins and the company's signature were confirmed. */
  @Input() proven = false;
  readonly amount = btc;
  get cover(): Cover { return coverOf(this.held, this.owed, this.proven); }
}

/** Companies side by side. */
@Component({
  selector: 'app-reserve-companies', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, ReserveBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      <li *ngFor="let p of companies">
        <div class="who"><span class="face" aria-hidden="true">{{ p.name.slice(0, 1) }}</span><span><b>{{ p.name }}</b><small>{{ kind(p) }}</small></span></div>
        <app-reserve-bars [held]="p.total_reserve_sats" [owed]="p.total_liability_sats"></app-reserve-bars>
        <a [routerLink]="['/intelligence/reserves/provider' | relativeUrl, p.provider_id]"><span i18n="@@mempool.reserves.see">See the proofs</span><span class="visually-hidden">: {{ p.name }}</span></a>
      </li>
    </ul>
  `,
  styles: [`
    ul { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(960px, 84.1143vw, 1296px); padding: 0; }
    li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 18px; max-width: 520px; padding: 20px 16px 12px; width: 100%; justify-self: center; }
    .who { align-items: center; display: flex; gap: 12px; min-width: 0; }
    .who > span:last-child { display: grid; min-width: 0; overflow-wrap: anywhere; }
    .face { background: var(--u-brand-subtle); border-radius: 14px; color: var(--u-brand); display: grid; flex: none; font-size: 1.4rem; font-weight: 700; height: 48px; place-items: center; width: 48px; }
    b { font-size: 1.2rem; }
    small { color: var(--u-text-secondary); font-size: 1rem; }
    a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
  `],
})
export class ReserveCompaniesComponent {
  @Input() companies: ReserveProvider[] = [];
  readonly kind = kindOf;
}

export const RESERVES_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .none { color: var(--u-text-secondary); margin: 8px 0 24px; text-align: center; }
  .u-sample-badge { align-self: center; }
  .checks { display: grid; gap: 12px; list-style: none; margin: 0; padding: 0; text-align: left; width: 100%; }
  .checks li { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: flex; font-weight: 600; gap: 12px; min-height: 56px; padding: 12px 14px; }
  .checks li::before { border: 2px solid currentColor; border-radius: 50%; content: '?'; display: grid; flex: none; height: 28px; line-height: 1; place-items: center; width: 28px; }
  .checks li.good::before { content: '\\2713'; }
  .checks li.bad::before { content: '!'; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  details { width: 100%; }
  details p, details code { display: block; overflow-wrap: anywhere; text-align: left; }
`;
