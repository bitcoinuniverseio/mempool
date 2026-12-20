import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { Transaction } from '@interfaces/electrs.interface';
import { detectProtocols } from '@app/universe/pulse-detect';
import { PROTOCOL_LOGOS } from '@app/universe/protocol-badge/protocol-badge.component';

const PROTOCOL_NAMES: Readonly<Record<string, string>> = {
  runes: 'Runes',
  alkanes: 'Alkanes',
  ordinals: 'Ordinals',
  brc20: 'BRC-20',
  tap: 'TAP',
  bitmap: 'Bitmap',
};

export interface TxSummaryRow {
  readonly txid: string;
  readonly short: string;
  readonly coinbase: boolean;
  readonly inputs: number;
  readonly outputs: number;
  readonly amount: number;
  readonly fee: number | undefined;
  readonly weight: number;
  readonly protocols: ReadonlyArray<{ readonly id: string; readonly name: string; readonly logo: { readonly src: string; readonly tile: string } | null }>;
}

export function summarizeTransaction(tx: Transaction): TxSummaryRow {
  const coinbase = !!tx.vin?.[0]?.is_coinbase;
  const detected = coinbase ? [] : detectProtocols(tx).protocolIds;
  return {
    txid: tx.txid,
    short: tx.txid.slice(0, 8) + '…' + tx.txid.slice(-8),
    coinbase,
    inputs: tx.vin?.length ?? 0,
    outputs: tx.vout?.length ?? 0,
    amount: (tx.vout ?? []).reduce((sum, out) => sum + (out.value || 0), 0),
    fee: coinbase ? undefined : tx.fee,
    weight: tx.weight,
    protocols: detected.map((id) => ({ id, name: PROTOCOL_NAMES[id] ?? id, logo: PROTOCOL_LOGOS[id] ?? null })),
  };
}

/**
 * One quiet row per transaction: what it carries, how many coins in and out,
 * how much moved and the fee rate. The full input and output list stays one
 * tap away on the transaction page and in the block's full detail view.
 */
@Component({
  selector: 'app-block-tx-summary',
  templateUrl: './block-tx-summary.component.html',
  styleUrl: './block-tx-summary.component.scss',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockTxSummaryComponent {
  rows: TxSummaryRow[] = [];

  @Input() set transactions(transactions: Transaction[] | null | undefined) {
    this.rows = (transactions ?? []).filter((tx) => !!tx?.txid).map(summarizeTransaction);
  }

  trackByTxid(_: number, row: TxSummaryRow): string {
    return row.txid;
  }
}
