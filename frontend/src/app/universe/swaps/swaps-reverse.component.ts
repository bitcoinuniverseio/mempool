import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BITCOIN, BOLTZ, LIGHTNING, LOOP, SwapWayComponent, Way } from './swap-look';

@Component({
  selector: 'app-swaps-reverse', standalone: true, imports: [SwapWayComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-swap-way [way]="way"></app-swap-way>',
})
export class SwapsReverseComponent {
  readonly way: Way = { heading: $localize`:@@mempool.swap.w-lightning:Lightning to bitcoin`, from: LIGHTNING, to: BITCOIN, steps: [$localize`:@@mempool.swap.w-pay-l:You pay on Lightning`, $localize`:@@mempool.swap.w-locked:Bitcoin is locked for you`, $localize`:@@mempool.swap.w-collect:You collect it`], fails: $localize`:@@mempool.swap.w-self:If it fails, your payment comes back by itself.`, services: [BOLTZ, LOOP] };
}
