import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MiningWayComponent } from './mining-look';

@Component({
  selector: 'app-decentralized-mining-datum',
  standalone: true,
  imports: [MiningWayComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-mining-way kind="datum"></app-mining-way>`,
})
export class DecentralizedMiningDatumComponent {}
