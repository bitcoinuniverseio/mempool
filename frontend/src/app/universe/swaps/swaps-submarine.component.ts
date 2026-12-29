import { ChangeDetectionStrategy, Component } from '@angular/core';
import { BITCOIN, BOLTZ, LIGHTNING, SwapWayComponent, Way } from './swap-look';

@Component({
  selector: 'app-swaps-submarine', standalone: true, imports: [SwapWayComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-swap-way [way]="way"></app-swap-way>',
})
export class SwapsSubmarineComponent {
  readonly way: Way = { heading: $localize`:@@mempool.swap.w-pay:Pay Lightning with bitcoin`, from: BITCOIN, to: LIGHTNING, steps: [$localize`:@@mempool.swap.w-send:You send bitcoin`, $localize`:@@mempool.swap.w-stays:It stays locked`, $localize`:@@mempool.swap.w-bill:The bill is paid`], fails: $localize`:@@mempool.swap.w-back:If it fails, you can take your bitcoin back.`, services: [BOLTZ] };
}
