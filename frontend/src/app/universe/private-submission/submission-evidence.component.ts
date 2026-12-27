import { FactListComponent } from '@app/universe/fact-list/fact-list.component';
import {
  Component,
  Input,
  Inject,
  ChangeDetectorRef,
  OnInit,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { combineLatest, Observable, of, Subscription } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import {
  OrderingEvidenceState,
  OrderingFindings,
  PrivateSubmissionApiService,
} from './private-submission.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { OrderingFindingsComponent } from './ordering-findings.component';
import { SUBMISSION_STYLES, SubmissionHeadComponent } from './submission-look';
import { rawTransactionId, validProvider } from './submission-validation';
const failure = (e: any) =>
  e?.error?.error || e?.message || 'Owned submission evidence unavailable.';
const stageOf = (e: any): string | null =>
  typeof e?.error?.stage === 'string' ? e.error.stage : null;
const statusOf = (e: any): number | null =>
  typeof e?.status === 'number' ? e.status : null;

/** Plain-language labels for the typed ordering states the backend emits. */
export const ORDERING_STATE_LABELS: Record<OrderingEvidenceState, string> = {
  publicly_observed_before_inclusion: $localize`:@@mempool.stuck.s-seen:We saw it waiting before it was mined.`,
  not_observed_by_our_sensors: $localize`:@@mempool.stuck.s-unseen:We never saw it waiting.`,
  observed_only_in_template: $localize`:@@mempool.stuck.s-preview:Our block preview had it, but our waiting list check missed it.`,
  provider_receipt_precedes_inclusion: $localize`:@@mempool.stuck.s-receipt:A service gave a receipt before it was mined.`,
  included_without_public_observation: $localize`:@@mempool.stuck.s-first:We first saw it inside the block.`,
  ordering_changed_between_template_and_block: $localize`:@@mempool.stuck.s-moved:It landed in a different place than we expected.`,
  dependency_required_order: $localize`:@@mempool.stuck.s-linked:It comes after a payment it depends on.`,
  fee_consistent_order: $localize`:@@mempool.stuck.s-fits:Its place fits its fee.`,
  protocol_sensitive_order: $localize`:@@mempool.stuck.s-matters:Its place matters to a token or app.`,
  insufficient_coverage: $localize`:@@mempool.stuck.s-little:We saw too little of this block to say.`,
  unknown: $localize`:@@mempool.stuck.s-unknown:Not known.`,
};

const asFindings = (block: any): OrderingFindings => ({
  network: block.network, state: 'observed', findings: block.transactions, retention: { blocks: 1, retained_blocks: 1 }, scope: block.scope,
  coverage: [{ block_hash: block.block_hash, height: block.height, template_coverage: block.template_coverage, transactions: block.transactions.length, findings: block.transactions.length }],
});

@Component({
  selector: 'app-submission-evidence',
  standalone: true,
  imports: [SubmissionHeadComponent, CommonModule, FormsModule, RouterModule, RelativeUrlPipe, FactListComponent, OrderingFindingsComponent],
  templateUrl: './submission-evidence.component.html',
  styles: [SUBMISSION_STYLES, `
    .line { color: var(--u-text-muted); max-width: 440px; width: 100%; }
    .line rect { fill: var(--u-surface-inset); }
    .here rect { fill: var(--u-brand-subtle); stroke: var(--u-brand); }
    .pin { fill: var(--u-brand); stroke: var(--u-brand); }
    .next { fill: var(--u-text-primary); font-size: 15px; font-weight: 700; stroke: none; text-anchor: middle; }
    .mid { text-align: center; }
    .places { display: flex; flex-wrap: wrap; gap: 12px 40px; justify-content: center; list-style: none; margin: 0; padding: 0; }
    .places li { display: grid; }
    .places strong { font-size: 1.5rem; }
    .go { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; }
  `],
})
export class SubmissionEvidenceComponent implements OnInit, OnDestroy {
  @Input() view = 'overview';
  @Input() title = $localize`:@@mempool.stuck.title:Is my payment stuck?`;
  /** Words the template chooses between. */
  readonly say = {
    line: $localize`:@@mempool.stuck.line:Payments wait in line for the next block.`,
    notHere: $localize`:@@mempool.stuck.not-here:It is not waiting here`,
    cantCheck: $localize`:@@mempool.stuck.cant-check:Could not check it right now`,
    notId: $localize`:@@mempool.stuck.not-id:That is not a payment ID`,
    slow: $localize`:@@mempool.stuck.slow:Still loading. This can take a minute.`,
    noRecord: $localize`:@@mempool.stuck.no-record:We have no record of this one.`,
    hidden: $localize`:@@mempool.stuck.hidden-path:Send it through a hidden path.`,
    notOpen: $localize`:@@mempool.stuck.not-open:Not open yet. You can send it the normal way.`,
    sendPrivately: $localize`:@@mempool.stuck.send-privately:Send privately`,
    send: $localize`:@@mempool.stuck.send:Send a payment`,
    notProbed: $localize`:@@mempool.stuck.not-probed:not probed yet`,
    reached: $localize`:@@mempool.stuck.reached:reached`,
    notReached: $localize`:@@mempool.stuck.not-reached:not reached`,
    yes: $localize`:@@mempool.stuck.yes:Yes`,
    no: $localize`:@@mempool.stuck.no:No`,
    never: $localize`:@@mempool.stuck.never:Never`,
    notSaid: $localize`:@@mempool.stuck.not-said:Not said`,
    none: $localize`:@@mempool.stuck.none:None`,
    payment: $localize`:@@mempool.stuck.payment:payment`,
    payments: $localize`:@@mempool.stuck.payments:payments`,
    noPreview: $localize`:@@mempool.stuck.no-preview:None for this block`,
    recorded: $localize`:@@mempool.stuck.recorded:Recorded`,
    notKnown: $localize`:@@mempool.stuck.not-known:Not known`,
    loading: $localize`:@@mempool.common.loading:Loading…`,
    off: $localize`:@@mempool.common.off:Not available right now.`,
  };
  /**
   * loading; data; or error with the backend's typed stage and HTTP status,
   * so a 404 (transaction-not-observed, block-not-observed,
   * provider-not-in-directory) reads as "not observed here", never as an
   * empty success, and a 503 reads as an absent source.
   */
  vm: any = { loading: true };
  /** One block, in the shape the findings picture reads. */
  block: OrderingFindings | null = null;
  raw = '';
  diagnosis: any = null;
  diagnosisError = '';
  diagnosisStage: string | null = null;
  diagnosisStatus: number | null = null;
  diagnosing = false;
  slow = false;
  private waiting?: ReturnType<typeof setTimeout>;
  private sub?: Subscription;
  private request?: Subscription;
  /** The payment ID last asked about, so it can still be looked up. */
  asked: string | null = null;
  readonly orderingLabels = ORDERING_STATE_LABELS;
  constructor(
    @Inject(PrivateSubmissionApiService)
    private api: PrivateSubmissionApiService,
    @Inject(ActivatedRoute) private route: ActivatedRoute,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef
  ) {}
  ngOnInit(): void {
    this.load();
  }
  load(): void {
    this.sub?.unsubscribe();
    this.sub = combineLatest([this.api.network$, this.route.paramMap])
      .pipe(
        switchMap(([, p]) => {
          this.clear();
          let req: Observable<any>;
          const id =
            this.view === 'provider'
              ? p.get('providerId')
              : this.view === 'tx'
                ? p.get('txid')
                : p.get('blockHash');
          if (['provider', 'tx', 'block'].includes(this.view) && !id)
            return of({
              error: 'A record identity is required.',
              loading: false,
            });
          req =
            this.view === 'provider'
              ? this.api.getAccelerator$(id!)
              : this.view === 'tx'
                ? this.api.getTxOrdering$(id!)
                : this.view === 'block'
                  ? this.api.getBlockOrdering$(id!)
                  : this.view === 'ordering'
                    ? this.api.listOrderingFindings$()
                    : this.api.getOverview$();
          return req.pipe(
            map((data) => {
              if (!data || typeof data !== 'object')
                throw Error('Malformed evidence response.');
              if (
                this.view === 'provider' &&
                (!validProvider(data) || data.provider_id !== id)
              )
                throw Error('Malformed or mismatched provider record.');
              if (this.view === 'tx' && data.txid !== id)
                throw Error('Transaction identity mismatch.');
              if (
                this.view === 'block' &&
                (data.block_hash !== id || !Array.isArray(data.transactions))
              )
                throw Error('Block identity or transactions mismatch.');
              if (this.view === 'overview' && (!data.relay || !data.queue || !data.worker))
                throw Error('Overview response carries no relay, queue or worker facts.');
              return { data, loading: false };
            }),
            catchError((e) => of({ error: failure(e), stage: stageOf(e), status: statusOf(e), loading: false })),
            startWith({ loading: true })
          );
        })
      )
      .subscribe((v) => {
        this.vm = v;
        this.block = this.view === 'block' && this.vm.data ? asFindings(this.vm.data) : null;
        this.wait(v.loading);
        this.cdr.markForCheck();
      });
  }
  /** A 404 names a record this observer does not hold; a 5xx names an absent source. */
  errorKind(vm: any): 'not-observed' | 'unavailable' | 'other' {
    if (vm?.status === 404) return 'not-observed';
    if (typeof vm?.status === 'number' && vm.status >= 500) return 'unavailable';
    return 'other';
  }
  orderingLabel(state: unknown): string {
    return (typeof state === 'string' && (this.orderingLabels as Record<string, string>)[state]) || ORDERING_STATE_LABELS.unknown;
  }
  /** A long wait says so, so it does not look stuck. */
  private wait(loading: boolean): void {
    clearTimeout(this.waiting);
    this.slow = false;
    if (loading) {
      this.waiting = setTimeout(() => { this.slow = true; this.cdr.markForCheck(); }, 8000);
    }
  }
  isPlace(value: unknown): value is number { return Number.isInteger(value) && (value as number) >= 0; }
  /** Where it stands in line: 0 is the next block, 3 is anything further back. */
  get spot(): number {
    const at = this.diagnosis?.package?.projected_block_index;
    return Number.isInteger(at) && at >= 0 ? Math.min(3, at) : 3;
  }
  get place(): string {
    const at = this.diagnosis?.package?.projected_block_index;
    if (!Number.isInteger(at) || at < 0) return $localize`:@@mempool.stuck.waiting:It is waiting`;
    return at === 0 ? $localize`:@@mempool.stuck.in-line:In line for the next block` : $localize`:@@mempool.stuck.away:About ${at + 1}:blocks: blocks away`;
  }
  /** What miners see, with the fee of related payments, when we know it. */
  get paying(): string {
    const rate = this.diagnosis?.package?.effective_feerate_sats_vb ?? this.diagnosis?.feerate_sats_vb;
    return typeof rate === 'number' && Number.isFinite(rate) ? rate.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '';
  }
  clear(): void {
    this.asked = null;
    this.request?.unsubscribe();
    this.diagnosis = null;
    this.diagnosisError = '';
    this.diagnosisStage = null;
    this.diagnosisStatus = null;
    this.diagnosing = false;
    this.cdr.markForCheck();
  }
  diagnose(): void {
    this.clear();
    const raw = this.raw.trim();
    let txid: string;
    try {
      txid = /^[0-9a-f]{64}$/i.test(raw)
        ? raw.toLowerCase()
        : rawTransactionId(raw);
    } catch {
      this.diagnosisError =
        'Provide a transaction ID or complete raw transaction.';
      return;
    }
    this.asked = txid;
    this.diagnosing = true;
    this.request = this.api.diagnose$(raw).subscribe({
      next: (r) => {
        this.diagnosing = false;
        if (!r || r.txid?.toLowerCase() !== txid) {
          this.diagnosisError = 'Diagnosis transaction identity mismatch.';
        } else this.diagnosis = r;
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.diagnosing = false;
        this.diagnosisStage = stageOf(e);
        this.diagnosisStatus = statusOf(e);
        this.diagnosisError =
          this.diagnosisStage === 'transaction-not-in-mempool'
            ? 'This transaction is not in the owned mempool, so it has no mempool facts to report: ' + failure(e)
            : failure(e);
        this.cdr.markForCheck();
      },
    });
  }
  display(v: any): string {
    return v === null || v === undefined
      ? 'Unknown'
      : typeof v === 'object'
        ? JSON.stringify(v, null, 2)
        : String(v);
  }
  ngOnDestroy(): void {
    clearTimeout(this.waiting);
    this.clear();
    this.sub?.unsubscribe();
  }
}
