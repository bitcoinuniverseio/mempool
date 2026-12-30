import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BlockspaceRegimesComponent } from './blockspace-regimes.component';

/** Fee trends now compares every period at once, so this address shows that page. */
@Component({
  selector: 'app-blockspace-compare',
  standalone: true,
  imports: [BlockspaceRegimesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-blockspace-regimes></app-blockspace-regimes>',
})
export class BlockspaceCompareComponent {}
