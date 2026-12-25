import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BITCOIN, BOLTZ, LIQUID, SwapWayComponent, Way } from './swap-look';

@Component({
  selector: 'app-swaps-chain', standalone: true, imports: [SwapWayComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-swap-way [way]="way"></app-swap-way>',
})
export class SwapsChainComponent {
  readonly way: Way = { heading: 'Bitcoin to Liquid', from: BITCOIN, to: LIQUID, steps: ['You send bitcoin', 'Both sides are locked', 'You collect on Liquid'], fails: 'If it fails, you can take your bitcoin back.', services: [BOLTZ] };
}
