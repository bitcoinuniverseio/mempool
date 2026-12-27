import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BITCOIN, BOLTZ, LIQUID, SwapWayComponent, Way } from './swap-look';

@Component({
  selector: 'app-swaps-chain', standalone: true, imports: [SwapWayComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-swap-way [way]="way"></app-swap-way>',
})
export class SwapsChainComponent {
  readonly way: Way = { heading: $localize`:@@mempool.swap.w-liquid:Bitcoin to Liquid`, from: BITCOIN, to: LIQUID, steps: [$localize`:@@mempool.swap.w-send:You send bitcoin`, $localize`:@@mempool.swap.w-both:Both sides are locked`, $localize`:@@mempool.swap.w-collect-l:You collect on Liquid`], fails: $localize`:@@mempool.swap.w-back:If it fails, you can take your bitcoin back.`, services: [BOLTZ] };
}
