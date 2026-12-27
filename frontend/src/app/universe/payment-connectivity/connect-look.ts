import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** The heading and tabs of the Lightning payment pages. */
@Component({
  selector: 'app-connect-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ heading }}</h1>
    <nav class="nav nav-pills" aria-label="Lightning payment pages" i18n-aria-label="@@mempool.connect.pages">
      <a *ngFor="let tab of tabs" class="nav-link" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ paths: tab.path ? 'subset' : 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }" [routerLink]="'/payments' + tab.path | relativeUrl">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; }
    nav { gap: 2px; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 12px; }
  `],
})
export class ConnectHeadComponent {
  @Input() heading = '';
  readonly tabs = [{ name: $localize`:@@mempool.connect.t-all:All`, path: '' }, { name: $localize`:@@mempool.connect.t-address:My address`, path: '/lightning-address' }, { name: $localize`:@@mempool.connect.t-app:Connect an app`, path: '/nwc' }, { name: $localize`:@@mempool.connect.t-code:One code`, path: '/lnurl' }, { name: $localize`:@@mempool.connect.t-zaps:Zaps`, path: '/zaps' }];
}

export const CONNECT_STYLES = `
  .u-sample-badge { align-self: center; }
  h2 { font-size: 1.35rem; font-weight: 700; margin: 0; }
  p { margin: 0; }
  .panel { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); flex-direction: column; gap: 16px; margin: 0 auto; max-width: clamp(720px, 63.0857vw, 972px); padding: 24px 16px; text-align: center; }
  .tiles { display: flex; flex-wrap: wrap; gap: 12px; list-style: none; margin: 0; padding: 0; width: 100%; }
  .tiles li { align-items: center; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: flex; flex: 1 1 calc(33% - 12px); flex-direction: column; font-weight: 600; gap: 10px; min-width: 128px; padding: 18px 8px; }
  svg { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; }
  .tiles svg { color: var(--u-brand); height: 40px; width: 40px; }
  .btn { align-items: center; display: inline-flex; justify-content: center; margin: 0; min-height: 52px; padding-inline: 24px; }
  .btn + .btn { margin-left: 0; }
  form { display: grid; gap: 12px; text-align: left; width: 100%; }
  label { font-weight: 700; margin: 0 0 -6px; }
  .form-control { min-height: 48px; }
  .good { color: var(--u-state-proven); }
  .bad { color: var(--u-state-unavailable); }
  summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; justify-content: center; min-height: 44px; }
  dl { margin: 0; }
  dt { color: var(--u-text-secondary); font-weight: 400; }
  dd { overflow-wrap: anywhere; }
  .seen { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); list-style: none; margin: 16px auto 0; max-width: clamp(720px, 63.0857vw, 972px); padding: 0; }
  .seen li { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); padding: 16px; }
  .seen b { display: block; overflow-wrap: anywhere; }
`;
