import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OrderingEvidenceState, OrderingFindings, TransactionOrderingEvidence } from './private-submission.service';

type Kind = 'moved' | 'new' | 'preview' | 'linked' | 'seen';

const KIND_OF: Partial<Record<OrderingEvidenceState, Kind>> = {
  ordering_changed_between_template_and_block: 'moved',
  included_without_public_observation: 'new',
  observed_only_in_template: 'preview',
  dependency_required_order: 'linked',
  publicly_observed_before_inclusion: 'seen',
};
const PAGE = 12;
const distance = (row: TransactionOrderingEvidence): number =>
  typeof row.template_position === 'number' ? Math.abs(row.block_position - row.template_position) : 0;

export interface OrderingRow {
  txid: string;
  hash: string;
  height: number;
  label: string;
  fee: number | null;
  /** Places in the block, counted from 1. Expected is null when our preview did not hold the payment. */
  mined: number;
  expected: number | null;
  total: number;
  minedAt: number;
  expectedAt: number | null;
}

/** Where payments landed in their block, against where our own preview of that block had them. */
@Component({
  selector: 'app-ordering-findings',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  templateUrl: './ordering-findings.component.html',
  styleUrls: ['./ordering-findings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderingFindingsComponent {
  readonly kinds: { id: Kind; label: string; hint: string }[] = [
    { id: 'moved', label: $localize`:@@mempool.stuck.k-moved:Moved`, hint: $localize`:@@mempool.stuck.h-moved:Mined in a different place than we expected.` },
    { id: 'new', label: $localize`:@@mempool.stuck.k-new:Surprise`, hint: $localize`:@@mempool.stuck.h-new:We first saw these inside the block.` },
    { id: 'preview', label: $localize`:@@mempool.stuck.k-preview:Preview only`, hint: $localize`:@@mempool.stuck.h-preview:In our block preview, but missed by our waiting list check.` },
    { id: 'linked', label: $localize`:@@mempool.stuck.k-linked:Linked`, hint: $localize`:@@mempool.stuck.h-linked:Placed after the payment they depend on.` },
    { id: 'seen', label: $localize`:@@mempool.stuck.k-seen:Seen waiting`, hint: $localize`:@@mempool.stuck.h-seen:We saw these waiting before they were mined.` },
  ];
  kind: Kind = 'moved';
  shown: OrderingRow[] = [];
  left = 0;
  found: OrderingFindings | null = null;
  private byKind = new Map<Kind, TransactionOrderingEvidence[]>();
  private totals = new Map<string, number>();
  private count = PAGE;

  /** One block on its own page: no block links, no list of blocks. */
  @Input() single = false;
  @Input({ required: true }) set data(value: OrderingFindings) {
    this.found = value;
    this.byKind = new Map(this.kinds.map(k => [k.id, []]));
    this.totals = new Map((value.coverage ?? []).map(c => [c.block_hash, c.transactions]));
    for (const row of value.findings) {
      const kind = KIND_OF[row.evidence_state];
      if (kind) { this.byKind.get(kind)?.push(row); }
    }
    // The biggest moves say the most, so they come first.
    this.byKind.get('moved')?.sort((a, b) => distance(b) - distance(a));
    this.pick(this.has(this.kind) ? this.kind : this.kinds.find(k => this.has(k.id))?.id ?? 'moved');
  }

  get hint(): string { return this.kinds.find(k => k.id === this.kind)?.hint ?? ''; }
  many(kind: Kind): number { return this.byKind.get(kind)?.length ?? 0; }
  has(kind: Kind): boolean { return !!this.byKind.get(kind)?.length; }
  pick(kind: Kind): void { this.kind = kind; this.count = PAGE; this.show(); }
  more(): void { this.count += PAGE; this.show(); }
  trackRow(_: number, row: OrderingRow): string { return row.hash + row.txid; }

  /** The picture in words, for a reader who cannot see it. */
  paymentLabel(id: string): string { return $localize`:@@mempool.stuck.payment-id:Payment ${id}:id:`; }

  spoken(row: OrderingRow): string {
    const total = row.total.toLocaleString();
    return row.expected === null
      ? $localize`:@@mempool.stuck.a-mined:Mined at place ${row.mined.toLocaleString()}:place: of ${total}:total:`
      : $localize`:@@mempool.stuck.a-moved:Expected at place ${row.expected.toLocaleString()}:expected:, mined at place ${row.mined.toLocaleString()}:place: of ${total}:total:`;
  }

  private show(): void {
    const all = this.byKind.get(this.kind) ?? [];
    this.shown = all.slice(0, this.count).map(row => this.row(row));
    this.left = all.length - this.shown.length;
  }

  private row(row: TransactionOrderingEvidence): OrderingRow {
    const mined = row.block_position + 1;
    const expected = typeof row.template_position === 'number' ? row.template_position + 1 : null;
    const total = Math.max(this.totals.get(row.block_hash) ?? 0, mined);
    const at = (place: number): number => total > 1 ? Math.min(100, (place - 1) / (total - 1) * 100) : 0;
    return {
      txid: row.txid, hash: row.block_hash, height: row.block_height, total, mined, expected,
      fee: Number.isFinite(row.fee_sats_vb) ? row.fee_sats_vb : null,
      minedAt: at(mined), expectedAt: expected === null ? null : at(expected),
      label: this.label(mined, expected, total),
    };
  }

  private label(mined: number, expected: number | null, total: number): string {
    if (this.kind !== 'moved' || expected === null || expected === mined) {
      return $localize`:@@mempool.stuck.a-place:Place ${mined.toLocaleString()}:place: of ${total.toLocaleString()}:total:`;
    }
    const places = Math.abs(mined - expected);
    const by = places.toLocaleString();
    return mined < expected ? $localize`:@@mempool.stuck.a-up:Moved up ${by}:places:` : $localize`:@@mempool.stuck.a-back:Moved back ${by}:places:`;
  }
}
