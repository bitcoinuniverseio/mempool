import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Observable, combineLatest, map, startWith } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { Recommendedfees } from '@interfaces/websocket.interface';
import { UniverseHubService } from '@app/universe/hub/universe-hub.service';

export interface FeeStep {
  readonly key: 'next' | 'soon' | 'hour' | 'later';
  readonly label: string;
  readonly rate: number;
  readonly cost: string;
}

/** One input, two outputs, native segwit: the everyday payment. */
const PAYMENT_VBYTES = 141;

/** Fee for an everyday payment, in dollars when a price is known, else in sats. */
export function paymentCost(rate: number, btcUsd: number | null): string {
  const sats = Math.ceil(rate * PAYMENT_VBYTES);
  if (!btcUsd) { return sats.toLocaleString('en-US') + ' sats'; }
  const usd = sats / 1e8 * btcUsd;
  return usd < 0.01 ? '<$0.01' : '$' + usd.toFixed(2);
}

/** The distinct speeds on offer, fastest first. Two speeds at one price show once, as the faster. */
export function feeSteps(fees: Recommendedfees, btcUsd: number | null): FeeStep[] {
  const all: Array<[FeeStep['key'], string, number]> = [
    ['next', '~10 min', fees.fastestFee],
    ['soon', '~30 min', fees.halfHourFee],
    ['hour', '~1 hour', fees.hourFee],
    ['later', 'No rush', fees.economyFee],
  ];
  return all
    .filter(([, , rate], i) => Number.isFinite(rate) && (i === 0 || rate < all[i - 1][2]))
    .map(([key, label, rate]) => ({ key, label, rate, cost: paymentCost(rate, btcUsd) }));
}

/** What sending costs right now, as a price a person recognises. */
@Component({
  selector: 'app-fee-strip',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="fee-strip" aria-labelledby="fee-strip-title" *ngIf="view$ | async as view">
      <h2 id="fee-strip-title" i18n="fee-strip.title">Cost to send</h2>
      <ul *ngIf="view.steps; else pending">
        <li *ngFor="let step of view.steps; trackBy: trackStep" [class]="'step ' + step.key">
          <span class="when">{{ step.label }}</span>
          <strong>{{ step.cost }}</strong>
          <small>{{ step.rate | number:'1.0-1' }} sat/vB</small>
        </li>
      </ul>
      <ng-template #pending>
        <ul *ngIf="view.status !== 'unavailable'; else failed" aria-hidden="true">
          <li class="step" *ngFor="let s of [1, 2, 3]"><span class="skel"></span></li>
        </ul>
        <ng-template #failed>
          <p class="fail" role="status"><ng-container i18n="fee-strip.unavailable">Fees are not loading.</ng-container>
            <button type="button" (click)="retry()" i18n="fee-strip.retry">Try again</button></p>
        </ng-template>
      </ng-template>
      <span class="old" *ngIf="view.steps && view.status === 'stale'" role="status" i18n="fee-strip.stale">Last known</span>
    </section>
  `,
  styleUrls: ['./fee-strip.component.scss'],
})
export class FeeStripComponent {
  readonly view$: Observable<{ status: string; steps: FeeStep[] | null }> = combineLatest([
    this.stateService.feeEstimate$,
    this.hub.btcUsd$().pipe(startWith(null)),
  ]).pipe(map(([estimate, usd]) => ({
    status: estimate.status,
    steps: estimate.values ? feeSteps(estimate.values, usd) : null,
  })));

  constructor(
    private stateService: StateService,
    private websocketService: WebsocketService,
    private hub: UniverseHubService,
  ) {}

  retry(): void { this.websocketService.reconnectWebsocket(); }
  trackStep(_: number, step: FeeStep): string { return step.key; }
}
