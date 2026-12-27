import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';
import { StateService } from '@app/services/state.service';

export const btc = (sats: number | null | undefined): string =>
  Number.isSafeInteger(sats) ? (sats! / 1e8).toLocaleString('en-US', { maximumFractionDigits: 8 }) + ' BTC' : $localize`:@@mempool.absp.not-known:Not known`;

/** Blocks as time, at ten minutes each. */
export function lasts(blocks: number | null | undefined): string {
  if (!Number.isSafeInteger(blocks) || blocks! < 0) { return $localize`:@@mempool.absp.not-known:Not known`; }
  const hours = blocks! / 6, days = hours / 24;
  if (hours < 48) {
    const n = Math.max(1, Math.round(hours));
    return n === 1 ? $localize`:@@mempool.lasts.hours-one:about 1 hour` : $localize`:@@mempool.lasts.hours:about ${n}:n: hours`;
  }
  if (days < 60) { const n = Math.round(days); return $localize`:@@mempool.lasts.days:about ${n}:n: days`; }
  const n = Math.round(days / 30.44);
  return $localize`:@@mempool.lasts.months:about ${n}:n: months`;
}

export type StakePhase = 'locked' | 'starting' | 'leaving' | 'free' | 'taken' | 'lost' | 'bad';
const PHASES: Record<StakePhase, string> = { locked: $localize`:@@mempool.vault-path.locked:Locked`, starting: $localize`:@@mempool.stake-say.starting:Starting`, leaving: $localize`:@@mempool.stake-say.coming-back:Coming back`, free: $localize`:@@mempool.stake-say.ready-to-take-back:Ready to take back`, taken: $localize`:@@mempool.stake-say.taken-back:Taken back`, lost: $localize`:@@mempool.stake-say.penalised:Penalised`, bad: $localize`:@@mempool.stake-say.not-accepted:Not accepted` };
const PHASE_OF: Record<string, StakePhase> = {
  active: 'locked', registered: 'starting', submitted: 'starting', unbonding_requested: 'leaving', unbonding_active: 'leaving',
  unbonded: 'free', expired: 'free', withdrawn: 'taken', slashed: 'lost', slashed_pending: 'lost',
};
export const phaseOf = (state: string): StakePhase => PHASE_OF[state] ?? 'bad';
export const phaseSays = (state: string): string => PHASES[phaseOf(state)];

/** Stakes by what happened to the bitcoin. A count the source left out stays out. */
export function phases(summary: Record<string, number> | null | undefined): { phase: StakePhase; name: string; count: number }[] {
  const sums = new Map<StakePhase, number>();
  for (const [state, count] of Object.entries(summary ?? {})) {
    if (Number.isSafeInteger(count) && count > 0) { sums.set(phaseOf(state), (sums.get(phaseOf(state)) ?? 0) + count); }
  }
  return (Object.keys(PHASES) as StakePhase[]).filter(p => sums.has(p)).map(p => ({ phase: p, name: PHASES[p], count: sums.get(p)! }));
}

/** The heading and tabs of the staking pages. */
@Component({
  selector: 'app-staking-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Staking pages" i18n-aria-label="@@mempool.stake-tab.staking-pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/protocols/bitcoin-staking' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class StakingHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.stake-say.staking:Staking`, path: '', also: ['/protocols/bitcoin-staking/reconciliation'] }, { name: $localize`:@@mempool.stake-say.stakes:Stakes`, path: '/delegations', also: ['/protocols/bitcoin-staking/delegation'] }, { name: $localize`:@@mempool.stake-one.providers:Providers`, path: '/finality-providers', also: ['/protocols/bitcoin-staking/finality-provider'] }, { name: $localize`:@@mempool.liquid.rules:Rules`, path: '/parameters' }, { name: $localize`:@@mempool.stake-say.penalties:Penalties`, path: '/evidence' }];
}

/** Your bitcoin stays on Bitcoin, locked, while it helps another chain. */
@Component({
  selector: 'app-staking-picture', standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 340 128" role="img" aria-label="You lock bitcoin. It stays on Bitcoin and helps secure another chain. Later you take it back." i18n-aria-label="@@mempool.stake-tab.you-lock-bitcoin-it-stays-on-bitco">
      <circle cx="36" cy="40" r="15" /><path d="M10 86c0-32 52-32 52 0" />
      <path class="hot" d="M76 50h40M107 42l9 8-9 8" /><path class="dash" d="M116 78H84" /><path d="M85 70l-9 8 9 8" />
      <rect class="hot tint" x="130" y="50" width="72" height="62" rx="12" /><path class="hot" d="M146 50V36a20 20 0 0 1 40 0v14" /><image href="/resources/universe/chains/bitcoin.svg" x="149" y="64" width="34" height="34" />
      <path class="dash" d="M212 80h40" />
      <path d="M292 40l30 12v20c0 20-14 32-30 40-16-8-30-20-30-40V52z" /><path class="hot" d="m280 74 9 10 16-19" />
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: clamp(440px, 41.9048vw, 616px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
    .tint { fill: var(--u-brand-subtle); }
    .dash { stroke-dasharray: 1 7; }
  `],
})
export class StakingPictureComponent {}

/** Finds the payment that locked the bitcoin. It works without any staking source. */
@Component({
  selector: 'app-staking-find', standalone: true, imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="open()">
      <label for="stake-payment" i18n="@@mempool.stake-tab.did-my-bitcoin-get-locked">Did my bitcoin get locked?</label>
      <input id="stake-payment" name="payment" class="form-control" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Payment ID" i18n-placeholder="@@mempool.stuck.id" [(ngModel)]="payment" [attr.aria-invalid]="wrong || null" aria-describedby="stake-hint">
      <p id="stake-hint" role="status">{{ wrong ? say.aPaymentIdHas64LettersAndNumb : say.yourWalletShowsItAfterYouStake }}</p>
      <button type="submit" class="btn btn-primary" [disabled]="!payment.trim()" i18n="@@mempool.stake-tab.see-my-payment">See my payment</button>
    </form>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    form { display: grid; gap: 10px; text-align: left; }
    label { font-size: 1.1rem; font-weight: 700; margin: 0; }
    input { min-height: 48px; }
    p { color: var(--u-text-secondary); margin: 0; }
    .btn { min-height: 52px; }
  `],
})
export class StakingFindComponent {
  /** Words the page switches between. */
  readonly say = {
    aPaymentIdHas64LettersAndNumb: $localize`:@@mempool.stake-say.a-payment-id-has-64-letters-and-numb:A payment ID has 64 letters and numbers.`,
    yourWalletShowsItAfterYouStake: $localize`:@@mempool.stake-say.your-wallet-shows-it-after-you-stake:Your wallet shows it after you stake.`,
  };
  payment = '';
  wrong = false;
  constructor(private router: Router, private state: StateService) {}
  open(): void {
    const id = this.payment.trim().replace(/^.*\/tx\//, '').replace(/[/?#:].*$/, '').toLowerCase();
    this.wrong = !/^[0-9a-f]{64}$/.test(id);
    if (!this.wrong) { this.router.navigate([new RelativeUrlPipe(this.state).transform('/tx'), id]); }
  }
}

/** What a page shows while no staking source is connected. */
@Component({
  selector: 'app-staking-off', standalone: true, imports: [CommonModule, StakingPictureComponent, StakingFindComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section><app-staking-picture></app-staking-picture><div role="status"><h2>{{ says }}</h2></div><p *ngIf="risk" i18n="@@mempool.stake-tab.if-your-provider-cheats-you-can-lo">If your provider cheats, you can lose part of it.</p><app-staking-find></app-staking-find></section>`,
  styles: [`
    section { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); gap: 20px; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; text-align: center; }
    p { margin: 0; text-align: center; }
  `],
})
export class StakingOffComponent { @Input() says = ''; @Input() risk = false; }

export const STAKING_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .big { font-size: clamp(1.8rem, 8vw, 2.6rem); font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
  .quiet { color: var(--u-text-secondary); }
  .lines { display: grid; gap: 10px 16px; grid-template-columns: auto 1fr; margin: 0; max-width: clamp(480px, 45.7143vw, 672px); width: 100%; }
  .lines dt { color: var(--u-text-secondary); font-weight: 400; text-align: left; }
  .lines dd { font-weight: 700; margin: 0; min-width: 0; overflow-wrap: anywhere; text-align: right; }
  .rows { display: grid; gap: 12px; list-style: none; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 0; text-align: left; width: 100%; }
  .rows > li > a, .rows > li > div { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 12px; min-height: 60px; padding: 12px 16px; text-decoration: none; }
  .rows > li > a:hover { border-color: var(--u-brand); }
  .rows small { color: var(--u-text-secondary); display: block; font-size: 1rem; }
  .rows b { overflow-wrap: anywhere; }
  .rows > li > * > :last-child { font-weight: 700; margin-left: auto; text-align: right; }
  .panel .rows > li > div { background: var(--u-surface-inset); border-color: transparent; }
  .split { display: flex; gap: 3px; height: 28px; width: 100%; }
  .split i { border-radius: 6px; flex-basis: 0; min-width: 6px; }
  .key { align-items: center; display: inline-flex; gap: 10px; }
  .key i { border-radius: 5px; flex: none; height: 18px; width: 18px; }
  i.locked { background: var(--u-brand); }
  i.starting, i.leaving { background: var(--u-state-pending); }
  i.free { background: var(--u-state-proven); }
  i.taken { background: var(--u-border-strong); }
  i.lost, i.bad { background: var(--u-state-unavailable); }
  .mid { margin: 24px 0 16px; text-align: center; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  .keys { margin: 8px 0 0; text-align: left; }
  .keys dt { color: var(--u-text-secondary); font-weight: 400; }
  .keys dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
