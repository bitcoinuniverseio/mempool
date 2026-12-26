import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BlockspaceOverviewComponent } from './blockspace-overview.component';

/** The map names and explains every type, so this address shows that page. */
@Component({
  selector: 'app-blockspace-taxonomy',
  standalone: true,
  imports: [BlockspaceOverviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-blockspace-overview></app-blockspace-overview>',
})
export class BlockspaceTaxonomyComponent {}
