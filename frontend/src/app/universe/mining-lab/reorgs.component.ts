import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SharedModule } from '@app/shared/shared.module';

/**
 * The reorg module, over what one node actually saw.
 *
 * A reorg is only ever a fact relative to a witness, and it is the same fact
 * the orphaned blocks page draws, so this page draws it the same way: the
 * shared parent, the block that stayed and the block that did not.
 */
@Component({
  selector: 'app-universe-mining-reorgs',
  standalone: true,
  imports: [SharedModule],
  template: '<app-stale-list></app-stale-list>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReorgsComponent {}
