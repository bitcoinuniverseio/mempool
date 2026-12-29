import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** Title and tabs shared by the Block space pages. */
@Component({
  selector: 'app-blockspace-nav',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <div><h1>{{ heading }}</h1><p>{{ lede }}</p></div>
      <nav aria-label="Block space" i18n-aria-label="@@mempool.room.title">
        <a *ngFor="let tab of tabs" [routerLink]="tab.path | relativeUrl" [class.here]="tab.id === active" [attr.aria-current]="tab.id === active ? 'page' : null">{{ tab.name }}</a>
      </nav>
    </header>
  `,
  styles: [`
    header { align-items: end; display: flex; flex-wrap: wrap; gap: var(--u-space-3) var(--u-space-5); justify-content: space-between; margin-bottom: var(--u-space-5); }
    h1 { margin: 0; }
    p { color: var(--u-text-secondary); font-size: var(--u-text-lg); margin: var(--u-space-1) 0 0; }
    nav { display: flex; gap: var(--u-space-5); }
    a { align-items: center; border-bottom: 2px solid transparent; color: var(--u-text-secondary); display: flex; font-weight: var(--u-weight-semibold); min-height: 44px; text-decoration: none; }
    a:hover { color: var(--u-text-primary); }
    a:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .here { border-bottom-color: var(--u-brand); color: var(--u-text-primary); }
  `],
})
export class BlockspaceNavComponent {
  @Input() heading = '';
  @Input() lede = '';
  @Input() active: 'now' | 'blocks' | 'fees' = 'now';
  readonly tabs = [
    { id: 'now', name: $localize`:@@mempool.room.t-now:Now`, path: '/intelligence/blockspace' },
    { id: 'blocks', name: $localize`:@@mempool.room.t-blocks:Blocks`, path: '/intelligence/blockspace/composition' },
    { id: 'fees', name: $localize`:@@mempool.room.fees:Fees`, path: '/intelligence/blockspace/regimes' },
  ];
}
