import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import type { SimplicityProgram } from './simplicity.service';

/** The heading and tabs of the Simplicity pages. */
@Component({
  selector: 'app-simplicity-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Simplicity pages" i18n-aria-label="@@mempool.simp-tab.simplicity-pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class SimplicityHeadComponent {
  @Input() heading = '';
  readonly tabs = [{ name: $localize`:@@mempool.simp-word.build:Build`, path: '/tools/simplicity' }, { name: $localize`:@@mempool.simp-word.on-liquid:On Liquid`, path: '/liquid/simplicity' }, { name: $localize`:@@mempool.simp-word.check-a-proof:Check a proof`, path: '/tools/simplicity/verify' }];
}

export type LockKind = 'time' | 'number' | 'key';

/** Coins behind a lock that opens on one condition. */
@Component({
  selector: 'app-simplicity-picture', standalone: true, imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 340 112" role="img" [attr.aria-label]="label">
      <g class="hot" *ngIf="kind === 'time'"><circle cx="50" cy="56" r="28" /><path d="M50 38v18l12 9" /></g>
      <g class="hot" *ngIf="kind === 'number'"><rect x="16" y="34" width="68" height="44" rx="10" /><path d="M32 50v12M27 53l10 6M37 53l-10 6M50 50v12M45 53l10 6M55 53l-10 6M68 50v12M63 53l10 6M73 53l-10 6" /></g>
      <g class="hot" *ngIf="kind === 'key'"><circle cx="34" cy="56" r="15" /><path d="M49 56h38v14M72 56v11" /></g>
      <path d="M106 56h30M127 47l10 9-10 9" />
      <rect x="150" y="48" width="48" height="38" rx="8" /><path d="M160 48V36a14 14 0 0 1 28 0v12M174 62v10" />
      <path d="M212 56h30M233 47l10 9-10 9" />
      <image href="/resources/liquid-bitcoin.png" x="258" y="26" width="60" height="60" />
    </svg>
  `,
  styles: [`
    :host { display: block; width: 100%; }
    svg { color: var(--u-text-secondary); display: block; fill: none; margin: 0 auto; max-width: clamp(420px, 40vw, 588px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 3; width: 100%; }
    .hot { stroke: var(--u-brand); }
  `],
})
export class SimplicityPictureComponent {
  @Input() kind: LockKind = 'time';
  get label(): string {
    const opener = { time: $localize`:@@mempool.simp-word.time:Time`, number: $localize`:@@mempool.simp-word.a-secret-number:A secret number`, key: $localize`:@@mempool.simp-word.a-key:A key` }[this.kind];
    return opener + ' opens the lock on the coins.';
  }
}

/** Programs as cards. */
@Component({
  selector: 'app-simplicity-programs', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      <li *ngFor="let p of programs">
        <a [routerLink]="['/liquid/simplicity/program' | relativeUrl, p.program_id]">
          <img src="/resources/liquid-bitcoin.png" width="44" height="44" alt="">
          <span><strong>{{ p.program_name || p.program_id }}</strong><span *ngIf="p.occurrences_count != null">{{ used(p.occurrences_count) }}</span></span>
          <span class="proof" *ngIf="p.formal_verification_state === 'proof_checked'"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m7.500 12.500 3 3 6-7" /></svg><ng-container i18n="@@mempool.stamp.checked">Checked</ng-container></span>
        </a>
      </li>
    </ul>
  `,
  styles: [`
    ul { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
    a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; gap: 12px; min-height: 80px; padding: 16px; text-decoration: none; }
    a:hover { border-color: var(--u-brand); }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    a > span:not(.proof) { display: grid; flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .proof { align-items: center; color: var(--u-state-proven); display: inline-flex; font-weight: 600; gap: 4px; }
    svg { fill: none; height: 24px; stroke: currentColor; stroke-linecap: round; stroke-width: 2; width: 24px; }
  `],
})
export class SimplicityProgramsComponent {
  used(count: number): string { return count === 1 ? $localize`:@@mempool.simp-word.used-once:Used once` : $localize`:@@mempool.simp-word.used:Used ${count.toLocaleString('en-US')}:n: times`; }
  @Input() programs: SimplicityProgram[] = []; }

export const SIMPLICITY_STYLES = `
  .page { padding-bottom: 4rem; padding-top: 1.5rem; }
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  .u-sample-badge { align-self: center; }
  .code { background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); color: var(--u-text-primary); font-family: var(--u-font-mono, monospace); font-size: 1rem; line-height: 1.6; padding: 12px; text-align: left; width: 100%; }
  .code:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
  label { display: block; font-weight: 600; margin: 0 0 4px; text-align: left; width: 100%; }
  .verdict { height: 72px; width: 72px; }
  .verdict svg { fill: none; height: 100%; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.7; width: 100%; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  .quiet { color: var(--u-text-secondary); }
  details { width: 100%; }
  details > * + label, details .code + label { margin-top: 12px; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; text-decoration: underline; }
  dl { margin: 8px 0 0; text-align: left; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { font-weight: 600; margin: 0 0 12px; overflow-wrap: anywhere; }
  .facts { display: flex; flex-wrap: wrap; gap: 12px 40px; justify-content: center; list-style: none; margin: 0; padding: 0; }
  .facts li { display: grid; }
  .facts strong { font-size: 1.5rem; }
`;
