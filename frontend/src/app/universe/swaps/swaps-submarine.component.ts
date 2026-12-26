import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BITCOIN, BOLTZ, LIGHTNING, SwapWayComponent, Way } from './swap-look';

@Component({
  selector: 'app-swaps-submarine', standalone: true, imports: [SwapWayComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-swap-way [way]="way"></app-swap-way>',
})
export class SwapsSubmarineComponent {
  readonly way: Way = { heading: 'Pay Lightning with bitcoin', from: BITCOIN, to: LIGHTNING, steps: ['You send bitcoin', 'It stays locked', 'The bill is paid'], fails: 'If it fails, you can take your bitcoin back.', services: [BOLTZ] };
}
