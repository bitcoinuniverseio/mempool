import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BITCOIN, BOLTZ, LIGHTNING, LOOP, SwapWayComponent, Way } from './swap-look';

@Component({
  selector: 'app-swaps-reverse', standalone: true, imports: [SwapWayComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-swap-way [way]="way"></app-swap-way>',
})
export class SwapsReverseComponent {
  readonly way: Way = { heading: 'Lightning to bitcoin', from: LIGHTNING, to: BITCOIN, steps: ['You pay on Lightning', 'Bitcoin is locked for you', 'You collect it'], fails: 'If it fails, your payment comes back by itself.', services: [BOLTZ, LOOP] };
}
