import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

export const WILDKIN_STYLES = `
  .page { padding-block: 2rem 4rem; }
  .card-box { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); margin: 0 auto 16px; max-width: clamp(760px, 66.5905vw, 1026px); padding: 24px 16px; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); }
  .mid { align-items: center; display: flex; flex-direction: column; gap: 14px; text-align: center; }
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; text-align: center; }
  p { margin: 0; overflow-wrap: anywhere; }
  .quiet { color: var(--u-text-secondary); }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; }
  .btn, .btn:hover { text-decoration: none; }
  .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; width: 100%; }
  .go .btn { flex: 1 1 200px; max-width: 300px; }
  .tiles { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); list-style: none; margin: 0; padding: 0; text-align: center; width: 100%; }
  .tiles li { background: var(--u-surface-inset); border-radius: var(--u-radius-md); overflow-wrap: anywhere; padding: 14px 4px; }
  .tiles b { display: block; font-size: 1.25rem; }
  .cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); list-style: none; margin: 16px 0 0; padding: 0; }
  .cards:first-child { margin-top: 0; }
  .item { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; gap: 12px; min-height: 72px; padding: 12px; text-decoration: none; }
  .item > span:last-child { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .face { align-items: center; background: var(--u-brand-subtle); border-radius: 50%; display: inline-flex; flex: none; font-size: 1.2rem; font-weight: 700; height: 48px; justify-content: center; width: 48px; }
  details { width: 100%; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  dl { margin: 8px 0 0; text-align: left; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { margin: 0 0 12px; overflow-wrap: anywhere; }
`;
const STATES: Record<string, string> = { active: $localize`:@@mempool.wildkin-word.at-home:At home`, transferred: $localize`:@@mempool.wildkin-word.moved-to-a-new-owner:Moved to a new owner`, braided: $localize`:@@mempool.wildkin-word.has-a-child:Has a child` };
export const creatureSays = (status: unknown): string => STATES[String(status)] ?? $localize`:@@mempool.absp.not-known:Not known`;
export const generationSays = (generation: number): string => generation === 0 ? $localize`:@@mempool.wildkin-word.first-family:First family` : $localize`:@@mempool.wildkin-word.generation:Generation ${generation}:n:`;

@Component({
  selector: 'app-wildkin-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Wildkin pages" i18n-aria-label="@@mempool.wildkin-tab.wildkin-pages">
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/wildkin' | relativeUrl" i18n="@@mempool.stamp.t-start">Start</a>
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLink]="'/wildkin/creatures' | relativeUrl" i18n="@@mempool.wildkin-tab.creatures">Creatures</a>
      <a class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLink]="'/wildkin/bloodlines' | relativeUrl" i18n="@@mempool.wildkin-tab.families">Families</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class WildkinHeadComponent { @Input() heading = ''; }

/** Two parents and their child. A drawing of the idea, not of real creatures. */
@Component({
  selector: 'app-wildkin-picture', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 300 170" aria-hidden="true">
      <g><path class="body" d="M42 30l8-16 12 12h22l12-12 8 16v26c0 34-62 34-62 0z" /><path d="M61 46v.1M85 46v.1M68 60c3 4 7 4 10 0" /></g>
      <g transform="translate(154)"><path class="body two" d="M42 30l8-16 12 12h22l12-12 8 16v26c0 34-62 34-62 0z" /><path d="M61 46v.1M85 46v.1M68 60c3 4 7 4 10 0" /></g>
      <path class="hot" d="M73 90c0 24 77 2 77 26M227 90c0 24-77 2-77 26" />
      <g transform="translate(101 104) scale(.68)"><path class="body kid" d="M42 30l8-16 12 12h22l12-12 8 16v26c0 34-62 34-62 0z" /><path d="M61 46v.1M85 46v.1M68 60c3 4 7 4 10 0" /></g>
    </svg>
    <h2 i18n="@@mempool.wildkin-tab.creatures-with-a-family-tree">Creatures with a family tree</h2>
    <ng-container *ngIf="quiet">
      <p i18n="@@mempool.wildkin-tab.this-is-still-an-idea-there-are-no">This is still an idea. There are none to show yet.</p>
      <div class="go"><a class="btn btn-primary" [routerLink]="'/collections' | relativeUrl" i18n="@@mempool.wildkin-tab.see-bitcoin-art">See Bitcoin art</a></div>
    </ng-container>
  `,
  styles: [WILDKIN_STYLES, `
    :host { align-items: center; display: flex; flex-direction: column; gap: 14px; text-align: center; width: 100%; }
    svg { color: var(--u-text-primary); fill: none; max-width: clamp(320px, 30.4762vw, 448px); stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 4; width: 100%; }
    .body { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    .two { stroke: var(--u-chart-2); }
    .kid { stroke: var(--u-chart-3); }
    .hot { stroke: var(--u-border-strong); }
  `],
})
export class WildkinPictureComponent { @Input() quiet = false; }
