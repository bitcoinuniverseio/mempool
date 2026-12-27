import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Params, RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

export type UpgradeTab = 'proposals' | 'compare' | 'vaults' | 'designer' | 'check';

/** The heading and tabs shared by the upgrade and vault pages. */
@Component({
  selector: 'app-upgrade-head', standalone: true, imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1><ng-container *ngFor="let part of parts">{{ part }}<wbr></ng-container></h1>
    <p *ngIf="says">{{ says }}</p>
    <nav class="nav nav-pills" aria-label="Upgrade pages" i18n-aria-label="@@mempool.upg-head.upgrade-pages">
      <a *ngFor="let tab of tabs" class="nav-link" [class.active]="tab.id === on" [attr.aria-current]="tab.id === on ? (inside ? 'true' : 'page') : null" [routerLink]="tab.path | relativeUrl" [queryParams]="tab.id === 'check' ? checkWith : null">{{ tab.name }}</a>
    </nav>
  `,
  styles: [`
    :host { display: block; text-align: center; }
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    p { color: var(--u-text-secondary); margin: 8px 0 0; }
    nav { gap: 2px; justify-content: center; margin: 16px 0 24px; }
    .nav-link { align-items: center; display: inline-flex; min-height: 44px; padding-inline: 10px; }
  `],
})
export class UpgradeHeadComponent {
  @Input() heading = '';
  @Input() says = '';
  @Input() on: UpgradeTab = 'proposals';
  /** True on a page that a tab leads to, such as one proposal. */
  @Input() inside = false;
  /** What the check page should start with. */
  @Input() checkWith: Params | null = null;
  readonly tabs: readonly { id: UpgradeTab; name: string; path: string }[] = [
    { id: 'proposals', name: $localize`:@@mempool.vaults.proposals:Proposals`, path: '/labs/consensus' },
    { id: 'compare', name: $localize`:@@mempool.vaults.compare:Compare`, path: '/labs/consensus/compare' },
    { id: 'vaults', name: $localize`:@@mempool.vaults.vaults:Vaults`, path: '/labs/vaults' },
    { id: 'designer', name: $localize`:@@mempool.vaults.designer:Designer`, path: '/labs/vaults/designer' },
    { id: 'check', name: $localize`:@@mempool.common.check:Check`, path: '/labs/vaults/simulate' },
  ];
  /** Long names such as CheckTemplateVerify may only break between their words. */
  get parts(): string[] { return this.heading.replace(/([a-z])([A-Z])/g, '$1\n$2').split('\n'); }
}
