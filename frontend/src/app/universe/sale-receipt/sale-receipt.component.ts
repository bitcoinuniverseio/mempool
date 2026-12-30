import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Transaction } from '@interfaces/electrs.interface';
import { SharedModule } from '@app/shared/shared.module';
import { shortenIdentifier } from '@app/universe/universe-evidence';
import { SaleReceipt, saleReceiptOf } from './sale-receipt';

const FIRST_ROWS = 4;

/** Coins one seller sold at one price. */
export interface SaleRow {
  readonly seller: string;
  readonly priceSats: number;
  readonly count: number;
}

/** One row for each seller and price. Empty when a single row would only repeat the total. */
export function saleRows(receipt: SaleReceipt | null): readonly SaleRow[] {
  const rows = new Map<string, SaleRow>();
  for (const { seller, priceSats } of receipt?.sales || []) {
    const key = `${seller}:${priceSats}`;
    rows.set(key, { seller, priceSats, count: (rows.get(key)?.count || 0) + 1 });
  }
  return rows.size > 1 ? [...rows.values()] : [];
}

/**
 * What was sold in this transaction and for how much, on any marketplace. The
 * price comes from the seller's own signature, so it needs no market's word.
 */
@Component({
  selector: 'app-universe-sale-receipt',
  standalone: true,
  imports: [CommonModule, RouterModule, SharedModule],
  templateUrl: './sale-receipt.component.html',
  styleUrls: ['./sale-receipt.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaleReceiptComponent {
  receipt: SaleReceipt | null = null;
  confirmed = false;
  /** The bitcoin price when the sale confirmed, once the page has it. */
  @Input() price: Transaction['price'];
  all = false;
  groups: readonly SaleRow[] = [];
  private readKey = '';

  @Input() set tx(tx: Transaction | null | undefined) {
    this.confirmed = !!tx?.status?.confirmed;
    // The page hands over a fresh object on every update; the sale itself never changes.
    const key = tx ? `${tx.txid}:${tx.vin?.length}:${tx.vin?.every(vin => vin.prevout)}` : '';
    if (key === this.readKey) {return;}
    this.readKey = key;
    this.all = false;
    this.receipt = saleReceiptOf(tx);
    this.groups = saleRows(this.receipt);
  }

  /** Everyone who sold a coin here, each once. */
  get sellers(): readonly string[] {
    return [...new Set(this.receipt?.sales.map(sale => sale.seller))];
  }

  get rows(): readonly SaleRow[] {
    return this.all ? this.groups : this.groups.slice(0, FIRST_ROWS);
  }

  readonly shorten = (address: string): string => shortenIdentifier(address, 4);
}
