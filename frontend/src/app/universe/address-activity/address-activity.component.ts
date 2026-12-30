import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Transaction } from '@interfaces/electrs.interface';
import { agoText } from '@app/universe/time-ago';
import { tradeAt } from '@app/universe/sale-receipt/sale-receipt';

export type ActivityDirection = 'in' | 'out' | 'self';

export interface ActivityRow {
  readonly txid: string;
  readonly direction: ActivityDirection;
  /** Net change for the address, in satoshis. */
  readonly delta: number;
  readonly confirmed: boolean;
  /** Unix seconds; null while the transaction is waiting. */
  readonly time: number | null;
  readonly height: number | null;
  /** The price of what the address bought or sold here, on any marketplace. */
  readonly trade?: { readonly kind: 'bought' | 'sold'; readonly sats: number };
}

/** Net effect of one transaction on one address: what it received minus what it spent. */
export function toActivityRow(tx: Transaction, address: string): ActivityRow {
  let spent = 0;
  let received = 0;
  for (const vin of tx.vin || []) {
    if (vin.prevout?.scriptpubkey_address === address) {
      spent += vin.prevout.value || 0;
    }
  }
  for (const vout of tx.vout || []) {
    if (vout.scriptpubkey_address === address) {
      received += vout.value || 0;
    }
  }
  const delta = received - spent;
  const direction: ActivityDirection = delta > 0 ? 'in' : delta < 0 ? 'out' : 'self';
  return {
    txid: tx.txid,
    direction,
    delta,
    confirmed: !!tx.status?.confirmed,
    time: tx.status?.block_time ?? null,
    height: tx.status?.block_height ?? null,
    trade: tradeAt(tx, address) || undefined,
  };
}

/** "5 min ago", "3 h ago", "2 days ago", or a date for anything older than a month. */
export function relativeTime(unixSeconds: number | null, nowMs: number = Date.now()): string {
  if (!unixSeconds) {
    return $localize`:@@address.activity.waiting:Waiting`;
  }
  const mins = Math.max(0, Math.round((nowMs / 1000 - unixSeconds) / 60));
  if (mins < 1) {
    return $localize`:@@address.activity.now:Just now`;
  }
  if (mins < 60) {
    return agoText(mins, 'min');
  }
  const hours = Math.round(mins / 60);
  if (hours < 24) {
    return agoText(hours, 'h');
  }
  const days = Math.round(hours / 24);
  if (days < 31) {
    return agoText(days, 'days');
  }
  return new Date(unixSeconds * 1000).toLocaleDateString($localize.locale || 'en', { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Compact activity feed for an address: one row per transaction with direction,
 * net amount, time and status. The full inputs and outputs view stays one tap away.
 */
@Component({
  selector: 'app-universe-address-activity',
  standalone: true,
  imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="activity" *ngIf="rows.length; else emptyState" aria-label="Activity" i18n-aria-label="@@address.activity.title">
      <li *ngFor="let row of rows; trackBy: trackByTxid">
        <a class="activity-row" [routerLink]="[txBase, row.txid]">
          <span class="activity-icon" [attr.data-dir]="row.trade?.kind || row.direction" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <ng-container [ngSwitch]="row.trade ? 'trade' : row.direction">
                <path *ngSwitchCase="'in'" d="M12 5v14M6 13l6 6 6-6"/>
                <path *ngSwitchCase="'out'" d="M12 19V5M6 11l6-6 6 6"/>
                <ng-container *ngSwitchCase="'trade'"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="8" cy="8" r="1.4"/></ng-container>
                <path *ngSwitchDefault d="M4 9h14l-4-4M20 15H6l4 4"/>
              </ng-container>
            </svg>
          </span>
          <span class="activity-main">
            <span class="activity-label">{{ label(row) }}</span>
            <span class="activity-time">{{ when(row) }}</span>
          </span>
          <span class="activity-side">
            <span class="activity-amount" [attr.data-dir]="row.trade?.kind || row.direction">{{ amount(row) }} <small>BTC</small></span>
            <span class="activity-status" *ngIf="!row.confirmed" i18n="@@address.activity.pending">Pending</span>
          </span>
        </a>
      </li>
    </ol>
    <ng-template #emptyState>
      <p class="activity-empty" *ngIf="!loading" i18n="@@address.activity.none">No activity yet.</p>
    </ng-template>
    <div class="activity-more" *ngIf="rows.length && canLoadMore">
      <button type="button" class="activity-more-btn" (click)="more.emit()" [disabled]="loading">
        {{ loading ? loadingText : moreText }}
      </button>
    </div>
  `,
  styleUrls: ['./address-activity.component.scss'],
})
export class AddressActivityComponent {
  @Input() set transactions(txs: Transaction[] | null | undefined) {
    this.txs = txs || [];
    this.recompute();
  }
  @Input() set address(addr: string | null | undefined) {
    this.addr = addr || '';
    this.recompute();
  }
  @Input() txBase = '/tx';
  @Input() loading = false;
  @Input() canLoadMore = true;
  @Output() more = new EventEmitter<void>();

  readonly loadingText = $localize`:@@address.activity.loading:Loading…`;
  readonly moreText = $localize`:@@address.activity.more:Show more`;

  rows: ActivityRow[] = [];
  private txs: Transaction[] = [];
  private addr = '';

  private recompute(): void {
    this.rows = this.addr ? this.txs.map((tx) => toActivityRow(tx, this.addr)) : [];
  }

  label(row: ActivityRow): string {
    if (row.trade) {
      return row.trade.kind === 'sold' ? $localize`:@@address.activity.sold:Sold` : $localize`:@@address.activity.bought:Bought`;
    }
    return row.direction === 'in' ? $localize`:@@address.activity.received:Received` : row.direction === 'out' ? $localize`:@@address.activity.sent:Sent` : $localize`:@@address.activity.moved:Moved`;
  }

  when(row: ActivityRow): string {
    return row.confirmed ? relativeTime(row.time) : $localize`:@@address.activity.waiting-block:Waiting for a block`;
  }

  /** A trade shows its price without a sign: the balance also changes by fees and the coin itself. */
  amount(row: ActivityRow): string {
    if (row.trade) {
      return (row.trade.sats / 1e8).toLocaleString('en', { maximumFractionDigits: 8 });
    }
    const btc = Math.abs(row.delta) / 1e8;
    const text = btc.toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 8 });
    return row.delta > 0 ? `+${text}` : row.delta < 0 ? `−${text}` : text;
  }

  trackByTxid(_: number, row: ActivityRow): string {
    return row.txid;
  }
}
