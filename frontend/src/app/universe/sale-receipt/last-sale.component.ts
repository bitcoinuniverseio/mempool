import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Observable, ReplaySubject, catchError, combineLatest, distinctUntilChanged, from, map, of, startWith, switchMap } from 'rxjs';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

export interface LastSale {
  readonly txid: string;
  readonly priceSats: number;
  readonly price: string;
  /** Seconds, or null while the sale waits for a block. */
  readonly time: number | null;
}

/** An amount in the unit the reader has chosen, without trailing zeros. */
export function saleAmount(sats: number, mode: string | null | undefined): string {
  return mode === 'sats' ? `${sats.toLocaleString('en-US')} sats`
    : `${(sats / 100_000_000).toLocaleString('en-US', { maximumFractionDigits: 8 })} BTC`;
}

/** `txid:vout:offset`, the exact place of an inscription. */
export function parsePlace(satpoint: string | null | undefined): { txid: string; vout: number; offset: number } | null {
  const match = /^([0-9a-f]{64}):(\d{1,10}):(\d{1,16})$/.exec(satpoint || '');
  return match ? { txid: match[1], vout: Number(match[2]), offset: Number(match[3]) } : null;
}

/**
 * What the present owner paid, when a signed sale is what brought the
 * inscription to where it is now. Shows nothing for a gift, a transfer or a
 * purchase that has moved since.
 */
@Component({
  selector: 'app-universe-last-sale',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  template: `
    <a *ngIf="sale$ | async as sale" class="last-sale" [routerLink]="['/tx/' | relativeUrl, sale.txid]">
      <span class="ico" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="8" cy="8" r="1.4"/></svg>
      </span>
      <span class="text">
        <small><ng-container i18n="@@universe.sale.last">Last sale</ng-container><ng-container *ngIf="sale.time"> · {{ sale.time * 1000 | date:'mediumDate' }}</ng-container></small>
        <b>{{ sale.price }}</b>
      </span>
      <svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
    </a>
  `,
  styles: [`
    :host { display: contents; }
    .last-sale {
      align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 20px;
      color: var(--u-text-primary); display: flex; gap: 14px; min-width: 0; padding: 12px 16px 12px 12px;
      text-decoration: none; transition: border-color 160ms ease, transform 160ms ease;
    }
    .last-sale:hover { border-color: var(--u-brand); color: var(--u-text-primary); text-decoration: none; transform: translateY(-1px); }
    .last-sale:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .ico { background: var(--u-state-proven-surface); border-radius: 14px; color: var(--u-state-proven); display: grid; flex: none; height: 48px; place-items: center; width: 48px; }
    .text { flex: 1 1 auto; min-width: 0; }
    small { color: var(--u-text-muted); display: block; font-size: var(--u-text-xs); font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
    b { display: block; font-size: 1.05rem; font-variant-numeric: tabular-nums; }
    .chev { color: var(--u-text-muted); flex: none; }
    @media (prefers-reduced-motion: reduce) { .last-sale { transition: none; } .last-sale:hover { transform: none; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LastSaleComponent {
  private readonly place$ = new ReplaySubject<string | null>(1);

  @Input() set satpoint(value: string | null | undefined) { this.place$.next(value || null); }

  readonly sale$: Observable<LastSale | null> = this.place$.pipe(
    distinctUntilChanged(),
    switchMap(satpoint => {
      const place = parsePlace(satpoint);
      return place ? combineLatest([
        this.electrs.getTransaction$(place.txid),
        // Reading signatures is only needed once a place is known.
        from(import('./sale-receipt')),
        this.state.viewAmountMode$,
      ]).pipe(
        map(([tx, { saleThatMoved }, mode]) => {
          const sale = saleThatMoved(tx, place.vout, place.offset);
          return sale ? { txid: tx.txid, priceSats: sale.priceSats, price: saleAmount(sale.priceSats, mode), time: tx.status?.block_time || null } : null;
        }),
        catchError(() => of(null)),
        startWith(null),
      ) : of(null);
    }),
  );

  constructor(private electrs: ElectrsApiService, private state: StateService) {}
}
