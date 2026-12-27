import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { TabLightDirective } from '@app/universe/tab-light/tab-light.directive';

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
export const count = (n: unknown): string => whole(n) ? n.toLocaleString('en-US') : $localize`:@@mempool.absp.not-known:Not known`;

/** What kind of answer a question wants. */
export function kindOf(event: { event_descriptor?: unknown } | null | undefined): string {
  const type = (event?.event_descriptor as { type?: unknown } | null | undefined)?.type;
  return type === 'enumerated' ? $localize`:@@mempool.dlc-word.one-of-a-few-answers:One of a few answers` : type === 'numeric' ? $localize`:@@mempool.dlc-word.a-number:A number` : $localize`:@@mempool.absp.not-known:Not known`;
}
/**
 * A question in the words we were given: its possible answers, or the number it wants. A judge names a question with a
 * code; that code stays beside this and nothing is guessed from it.
 */
export function questionOf(event: { event_descriptor?: unknown } | null | undefined): string {
  const asked = event?.event_descriptor as { type?: unknown; outcomes?: unknown; unit?: unknown } | null | undefined;
  const text = (value: unknown): string => typeof value === 'string' && value.trim().length <= 24 ? value.trim() : '';
  if (asked?.type === 'enumerated' && Array.isArray(asked.outcomes)) {
    const answers = asked.outcomes.map(text);
    if ((answers.length === 2 || answers.length === 3) && answers.every(Boolean)) {
      return $localize`:@@mempool.dlc-word.either:${answers.slice(0, -1).join(', ')}:some: or ${answers[answers.length - 1]}:last:?`;
    }
    if (answers.length > 3) { return $localize`:@@mempool.dlc-word.one-of:One of ${answers.length}:n: answers`; }
  }
  if (asked?.type === 'numeric' && text(asked.unit)) { return $localize`:@@mempool.dlc-word.number-in:A number in ${text(asked.unit)}:unit:`; }
  return asked?.type === 'enumerated' || asked?.type === 'numeric' ? kindOf(event) : $localize`:@@mempool.dlc-word.a-question-for-the-judge:A question for the judge`;
}
export const signedSays = (verified: unknown): string => verified === true ? $localize`:@@mempool.dlc-word.signature-fits:Signature fits` : verified === false ? $localize`:@@mempool.dlc-word.signature-not-confirmed:Signature not confirmed` : $localize`:@@mempool.dlc-word.signature-not-checked:Signature not checked`;
export const healthSays = (health: unknown): string => ({ healthy: $localize`:@@mempool.dlc-word.answers-now:Answers now`, degraded: $localize`:@@mempool.dlc-word.answers-slowly:Answers slowly`, inactive: $localize`:@@mempool.dlc-word.does-not-answer:Does not answer` } as Record<string, string>)[String(health)] ?? $localize`:@@mempool.absp.not-known:Not known`;

export interface Payout { name: string; first: number; second: number; share: number; }
/** Who gets what in each result, from the contract itself. A row with a strange amount is left out, not guessed. */
export function payouts(contract: any): Payout[] {
  const row = (r: any, name: string): Payout | null => whole(r?.local_payout_sats) && whole(r?.remote_payout_sats)
    ? { name, first: r.local_payout_sats, second: r.remote_payout_sats, share: r.local_payout_sats + r.remote_payout_sats ? r.local_payout_sats / (r.local_payout_sats + r.remote_payout_sats) * 100 : 0 } : null;
  const list = Array.isArray(contract?.cets) ? contract.cets : [];
  return [...list.map((c: any, i: number) => row(c, typeof c?.outcome === 'string' && c.outcome.trim() ? c.outcome.slice(0, 80) : $localize`:@@mempool.dlc-word.result:Result ${i + 1}:n:`)), row(contract?.refund, $localize`:@@mempool.dlc-word.no-answer-from-the-judge:No answer from the judge`)]
    .filter((r): r is Payout => !!r);
}

/** The heading and tabs of the contract pages. */
@Component({
  selector: 'app-dlc-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe, TabLightDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Contract pages" i18n-aria-label="@@mempool.dlc-tab.contract-pages">
      <a *ngFor="let tab of tabs" class="nav-link" [appTabLight]="tab.also" [routerLink]="'/contracts/dlc' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class DlcHeadComponent {
  @Input() heading = '';
  readonly tabs: readonly { name: string; path: string; also?: readonly string[] }[] = [{ name: $localize`:@@mempool.sc-home.contracts:Contracts`, path: '' }, { name: $localize`:@@mempool.nodes.t-mine:Check mine`, path: '/inspect' }, { name: $localize`:@@mempool.dlc-word.judges:Judges`, path: '/oracles', also: ['/contracts/dlc/oracle'] }, { name: $localize`:@@mempool.dlc-judge.questions:Questions`, path: '/events', also: ['/contracts/dlc/event'] }, { name: $localize`:@@mempool.dlc-word.test:Test`, path: '/simulate' }];
}

type Ending = 'open' | 'up' | 'down' | 'silent';
/** Two people, one judge, two coins. Pick what happens and watch who is paid. */
@Component({
  selector: 'app-dlc-try', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="u-sample-badge" i18n="@@mempool.dlc-check.example">Example</span>
    <svg viewBox="0 -34 340 210" aria-hidden="true" [attr.class]="ending">
      <circle class="judge" cx="170" cy="-12" r="14" /><path class="judge" d="M144 26c0-26 52-26 52 0" /><text x="132" y="8" text-anchor="end">{{ judge }}</text><path class="talk" d="M170 38v28" />
      <path *ngIf="ending === 'up' || ending === 'down'" class="sign" d="M206 0l8 8 15-17" /><path *ngIf="ending === 'silent'" class="mute" d="M208 4h2M219 4h2M230 4h2" />
      <circle [class.wins]="ending === 'up'" cx="46" cy="84" r="17" /><path [class.wins]="ending === 'up'" d="M14 134c0-38 64-38 64 0" />
      <circle [class.wins]="ending === 'down'" cx="294" cy="84" r="17" /><path [class.wins]="ending === 'down'" d="M262 134c0-38 64-38 64 0" />
      <rect x="126" y="98" width="88" height="52" rx="10" /><path d="M148 98v-8a22 16 0 0 1 44 0v8" />
      <image class="coin one" href="/resources/universe/chains/bitcoin.svg" x="134" y="108" width="32" height="32" /><image class="coin two" href="/resources/universe/chains/bitcoin.svg" x="174" y="108" width="32" height="32" />
    </svg>
    <div class="who" aria-hidden="true"><b i18n="@@mempool.pj-home.you">You</b><b>{{ ending === 'open' ? say.locked : say.paidOut }}</b><b i18n="@@mempool.dlc-tab.friend">Friend</b></div>
    <p aria-live="polite"><b>{{ says[ending] }}</b></p>
    <div class="picks" role="group" aria-label="What the judge says" i18n-aria-label="@@mempool.dlc-tab.what-the-judge-says"><button *ngFor="let c of choices" type="button" class="btn" [class.btn-primary]="ending === c.id" [class.btn-outline-primary]="ending !== c.id" [attr.aria-pressed]="ending === c.id" (click)="ending = c.id">{{ c.name }}</button></div>
  `,
  styles: [`
    :host { display: grid; gap: 12px; justify-items: center; text-align: center; width: 100%; }
    svg { color: var(--u-text-secondary); fill: none; max-width: clamp(460px, 43.8095vw, 644px); overflow: visible; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .judge { stroke: var(--u-brand); }
    .talk { stroke-dasharray: 1 8; }
    text { fill: var(--u-text-primary); font-size: 19px; font-weight: 700; stroke: none; }
    .sign, .wins { stroke: var(--u-state-proven); stroke-width: 4; }
    .mute { stroke-width: 6; }
    .coin { transition: transform 0.6s ease; }
    .up .one { transform: translate(-122px, 28px); } .up .two { transform: translate(-128px, 28px); }
    .down .one { transform: translate(126px, 28px); } .down .two { transform: translate(122px, 28px); }
    .silent .one { transform: translate(-104px, 28px); } .silent .two { transform: translate(104px, 28px); }
    @media (prefers-reduced-motion: reduce) { .coin { transition: none; } }
    .who { display: grid; grid-template-columns: 27% 46% 27%; margin-top: -8px; max-width: clamp(460px, 43.8095vw, 644px); width: 100%; }
    p { font-size: 1.1rem; margin: 0; min-height: 1.6em; }
    .picks { display: grid; gap: 8px; grid-template-columns: 1fr 1fr 1.5fr; width: 100%; }
    .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 4px; white-space: nowrap; }
    .btn + .btn { margin-left: 0; }
  `],
})
export class DlcTryComponent {
  readonly judge = $localize`:@@mempool.dlc-event.judge:Judge`;
  /** Words the page switches between. */
  readonly say = {
    locked: $localize`:@@mempool.vault-path.locked:Locked`,
    paidOut: $localize`:@@mempool.dlc-word.paid-out:Paid out`,
  };
  ending: Ending = 'open';
  readonly choices: { id: Ending; name: string }[] = [{ id: 'up', name: $localize`:@@mempool.dlc-word.up:Up` }, { id: 'down', name: $localize`:@@mempool.dlc-word.down:Down` }, { id: 'silent', name: $localize`:@@mempool.dlc-word.no-answer:No answer` }];
  readonly says: Record<Ending, string> = { open: $localize`:@@mempool.dlc-word.you-bet-the-price-goes-up-your-frien:You bet the price goes up. Your friend bets down.`, up: $localize`:@@mempool.dlc-word.it-went-up-you-get-both:It went up. You get both.`, down: $localize`:@@mempool.dlc-word.it-went-down-your-friend-gets-both:It went down. Your friend gets both.`, silent: $localize`:@@mempool.dlc-word.the-judge-is-silent-you-both-get-you:The judge is silent. You both get your coin back.` };
}

/** What a list shows while nobody watches the judges. */
@Component({
  selector: 'app-dlc-off', standalone: true, imports: [RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="panel"><div role="status"><h2 i18n="@@mempool.dlc-tab.we-do-not-watch-any-judge-yet">We do not watch any judge yet</h2></div><p i18n="@@mempool.dlc-tab.you-can-still-check-your-own-contr">You can still check your own contract.</p><a class="btn btn-primary" [routerLink]="'/contracts/dlc/inspect' | relativeUrl" i18n="@@mempool.dlc-tab.check-my-contract">Check my contract</a></section>`,
  styles: [`
    .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 32px 16px; text-align: center; }
    h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
    p { margin: 0; }
    .btn { align-items: center; display: inline-flex; min-height: 52px; padding-inline: 24px; }
  `],
})
export class DlcOffComponent {}

export const DLC_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn, .btn:hover { text-decoration: none; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .u-sample-badge { align-self: center; }
  .quiet { color: var(--u-text-secondary); }
  .code { color: var(--u-text-secondary); font-family: var(--u-font-data); font-size: 0.85rem; overflow-wrap: anywhere; }
  .good { color: var(--u-state-proven); font-weight: 700; }
  .bad { color: var(--u-state-unavailable); font-weight: 700; }
  .field { display: grid; gap: 8px; text-align: left; width: 100%; }
  .field label { font-size: 1.1rem; font-weight: 700; margin: 0; }
  .field input, .field select { min-height: 52px; }
  .wide { width: 100%; }
  .go { display: flex; flex-wrap: wrap; gap: 12px; width: 100%; }
  .go .btn { flex: 1 1 9rem; }
  .big { font-size: clamp(1.7rem, 8vw, 2.6rem); font-weight: 700; line-height: 1.15; }
  .note { background: var(--u-surface-inset); border-radius: var(--u-radius-md); padding: 16px; width: 100%; }
  .alarm { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); padding: 14px 16px; width: 100%; }
  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); list-style: none; margin: 0 0 16px; padding: 0; width: 100%; }
  .cards > li { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; padding: 16px; position: relative; text-align: left; }
  .cards > li:hover { border-color: var(--u-brand); }
  .cards a { align-items: center; color: inherit; display: flex; font-size: 1.1rem; font-weight: 700; gap: 8px; justify-content: space-between; min-height: 44px; text-decoration: none; }
  .cards a span { min-width: 0; }
  .cards a::before { border-radius: var(--u-radius-lg); content: ''; inset: 0; position: absolute; }
  .cards a::after { border: solid var(--u-brand); border-width: 2.5px 2.5px 0 0; content: ''; flex: none; height: 11px; transform: rotate(45deg); width: 11px; }
  .mid { margin: 16px 0; text-align: center; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  summary { gap: 10px; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; flex: none; height: 9px; margin-top: -5px; transform: rotate(45deg); width: 9px; }
  details[open] > summary::after { margin-top: 5px; transform: rotate(225deg); }
  .more { margin: 8px 0 0; text-align: left; }
  .more dt { color: var(--u-text-secondary); font-weight: 400; }
  .more dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
