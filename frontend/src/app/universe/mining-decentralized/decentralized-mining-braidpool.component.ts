import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MiningWayComponent } from './mining-look';

@Component({
  selector: 'app-decentralized-mining-braidpool',
  standalone: true,
  imports: [MiningWayComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-mining-way kind="braidpool"></app-mining-way>`,
})
export class DecentralizedMiningBraidpoolComponent {}
