import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MiningWayComponent } from './mining-look';

@Component({
  selector: 'app-decentralized-mining-p2pool',
  standalone: true,
  imports: [MiningWayComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-mining-way kind="p2pool"></app-mining-way>`,
})
export class DecentralizedMiningP2poolComponent {}
