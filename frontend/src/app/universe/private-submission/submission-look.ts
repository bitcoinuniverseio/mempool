import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** The heading and tabs of the pages about sending and waiting. */
@Component({
  selector: 'app-submission-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Sending pages" i18n-aria-label="@@mempool.stuck.pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: tab.path ? 'subset' : 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class SubmissionHeadComponent {
  @Input() heading = '';
  readonly tabs = [
    { name: $localize`:@@mempool.stuck.tab-mine:My payment`, path: '/mempool/submission' }, { name: $localize`:@@mempool.stuck.tab-speed:Speed up`, path: '/mempool/accelerators' }, { name: $localize`:@@mempool.stuck.tab-receipts:Receipts`, path: '/mempool/receipts' },
    { name: $localize`:@@mempool.stuck.send-privately:Send privately`, path: '/mempool/private-broadcast' }, { name: $localize`:@@mempool.stuck.t-order:Block order`, path: '/intelligence/ordering' },
  ];
}

export const SUBMISSION_STYLES = `
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto 16px; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  form { display: grid; gap: 12px; text-align: left; width: 100%; }
  label { font-weight: 700; margin: 0 0 -6px; }
  .form-control { min-height: 48px; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  .say { align-items: center; display: flex; flex-direction: column; gap: 12px; width: 100%; }
  .picture { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.500; }
  .stamp { height: 88px; width: 88px; }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  details { width: 100%; }
  dl { display: grid; gap: 4px 16px; grid-template-columns: auto 1fr; margin: 0; text-align: left; width: 100%; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { margin: 0; overflow-wrap: anywhere; text-align: right; }
  .cards { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); list-style: none; margin: 0 auto 16px; max-width: 960px; padding: 0; }
  .cards li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); padding: 20px 16px; }
  .cards dl { margin-top: 12px; }
  .cards a { align-items: center; color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 44px; text-decoration: underline; }
`;
