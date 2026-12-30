import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, map, switchMap } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';
import { StateService } from '@app/services/state.service';
import { atomicToDisplay } from '../portfolio/shared/exact';
import { HistoryParquetService } from './history-parquet.service';

function sortedHistoryState(value: unknown): unknown {
  if (Array.isArray(value)) { return value.map(sortedHistoryState); }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortedHistoryState((value as Record<string, unknown>)[key])]));
  }
  return value;
}

function validHistoryUtc(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);
}

export function validHistorySummary(value: any, network: string): boolean {
  const integer = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  return !!value && typeof value.state_hash === 'string' && /^[0-9a-f]{64}$/.test(value.state_hash)
    && typeof value.checkpoint_block_hash === 'string' && /^[0-9a-f]{64}$/.test(value.checkpoint_block_hash)
    && typeof value.nearest_checkpoint_id === 'string' && value.nearest_checkpoint_id.startsWith('chk-' + network + '-') && value.nearest_checkpoint_id.length <= 128
    && validHistoryUtc(value.target_timestamp_utc)
    && ['target_block_height', 'applied_events_count', 'total_transactions', 'total_vsize', 'total_weight', 'total_fees_sats', 'projected_blocks_count'].every(key => integer(value[key]))
    && typeof value.median_feerate_sats_vb === 'number' && Number.isFinite(value.median_feerate_sats_vb) && value.median_feerate_sats_vb >= 0
    && ['complete', 'partial', 'gap_detected'].includes(value.coverage_status)
    && Array.isArray(value.fee_distribution) && value.fee_distribution.length <= 5 && value.fee_distribution.every((row: any) => row && typeof row.feerate_bucket === 'string' && row.feerate_bucket.length > 0 && row.feerate_bucket.length <= 128 && integer(row.count) && integer(row.total_vsize))
    && Array.isArray(value.gap_intervals) && value.gap_intervals.length <= 50000 && value.gap_intervals.every((gap: any) => gap && validHistoryUtc(gap.start_utc) && validHistoryUtc(gap.end_utc) && Date.parse(gap.end_utc) >= Date.parse(gap.start_utc) && typeof gap.reason === 'string' && gap.reason.length > 0 && gap.reason.length <= 256);
}

export function validHistoryCoverage(value: any, network: string): boolean {
  const integer = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  const nullableUtc = (s: unknown): boolean => s === null || validHistoryUtc(s);
  return !!value && value.network === network && typeof value.observer_id === 'string' && value.observer_id.length > 0 && value.observer_id.length <= 128
    && validHistoryUtc(value.observing_since_utc) && nullableUtc(value.earliest_recorded_event_utc) && nullableUtc(value.latest_recorded_event_utc) && nullableUtc(value.observed_through_utc)
    && integer(value.total_events) && value.total_events <= 50000 && integer(value.total_checkpoints) && value.total_checkpoints <= 288
    && (value.total_checkpoints === 0 ? value.earliest_checkpoint_height === null && value.latest_checkpoint_height === null : integer(value.earliest_checkpoint_height) && integer(value.latest_checkpoint_height) && value.latest_checkpoint_height >= value.earliest_checkpoint_height)
    && typeof value.persistence?.enabled === 'boolean' && typeof value.persistence.pending === 'boolean' && (value.persistence.error === null || typeof value.persistence.error === 'string')
    && Array.isArray(value.coverage_gaps) && value.coverage_gaps.length <= 50001 && value.coverage_gaps.every((gap: any) => gap && validHistoryUtc(gap.start_utc) && validHistoryUtc(gap.end_utc) && Date.parse(gap.end_utc) >= Date.parse(gap.start_utc) && typeof gap.reason === 'string' && gap.reason.length > 0 && gap.reason.length <= 256);
}

/** The service sorts fees from 0, 5, 10, 20 and 50, but its names start at 1, 6, 11 and 21. */
const FEE_RANGES: Record<string, string> = {
  '1-5 sat/vB': $localize`:@@mempool.time.under:Under 5`, '6-10 sat/vB': $localize`:@@mempool.time.range-5:5 to 10`, '11-20 sat/vB': $localize`:@@mempool.time.range-10:10 to 20`, '21-50 sat/vB': $localize`:@@mempool.time.range-20:20 to 50`, '50+ sat/vB': $localize`:@@mempool.time.over:50 and up`,
};

@Component({
  selector: 'app-time-machine',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl machine">
      <h1 i18n="@@mempool.time.title">Time machine</h1>

      <div class="card notice" *ngIf="coverageError" role="alert"><p>{{ coverageError }}</p><button type="button" class="btn btn-outline-secondary" (click)="reload()" i18n="@@mempool.common.retry">Retry</button></div>
      <p *ngIf="!coverage && !coverageError" role="status" i18n="@@mempool.common.loading">Loading…</p>
      <p *ngIf="coverage?.total_checkpoints === 0" i18n="@@mempool.time.nothing">Nothing saved yet. The first moment comes with the next block.</p>

      <section class="card" *ngIf="coverage?.total_checkpoints > 0">
        <div class="moment">
          <button type="button" class="step" aria-label="One block earlier" i18n-aria-label="@@mempool.time.earlier" [disabled]="position <= coverage.earliest_checkpoint_height" (click)="step(-1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></button>
          <div aria-live="polite">
            <p class="when">{{ moment }}</p>
            <p class="soft">{{ currentState ? (currentState.target_timestamp_utc | date:'d MMM y, HH:mm':'UTC') + ' UTC' : loading ? say.going : say.what }}</p>
          </div>
          <button type="button" class="step" aria-label="One block later" i18n-aria-label="@@mempool.time.later" [disabled]="position >= coverage.latest_checkpoint_height" (click)="step(1)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button>
        </div>
        <input class="line" type="range" aria-label="Block" i18n-aria-label="@@mempool.time.block" step="1" [min]="coverage.earliest_checkpoint_height" [max]="coverage.latest_checkpoint_height" [value]="position" [style.--done]="progress" (input)="drag($event)" />
        <div class="ends"><span>{{ coverage.earliest_checkpoint_height | number }}</span><span>{{ coverage.latest_checkpoint_height | number }}</span></div>
        <div class="jumps">
          <button type="button" class="btn btn-primary" *ngIf="!currentState && !loading && !replayError" (click)="goTo(position)" i18n="@@mempool.time.show">Show</button>
          <button type="button" class="btn btn-outline-secondary" *ngFor="let jump of jumps" (click)="goTo(jump.height)">{{ jump.name }}</button>
        </div>

        <details>
          <summary i18n="@@mempool.time.exact">Exact block or time</summary>
          <form class="exact" (ngSubmit)="runReplay()">
            <label for="targetHeight"><span i18n="@@mempool.time.block">Block</span><input id="targetHeight" name="targetHeight" type="number" min="0" [ngModel]="targetHeight" (ngModelChange)="targetHeight = $event; targetTimestamp = ''; invalidate()" /></label>
            <label for="targetTimestamp"><span i18n="@@mempool.time.or-time">Or time (UTC)</span><input id="targetTimestamp" name="targetTimestamp" type="datetime-local" step="1" [ngModel]="targetTimestamp.slice(0, 19)" (ngModelChange)="pickTime($event)" /></label>
            <button type="submit" class="btn btn-outline-secondary" [disabled]="loading || (targetHeight == null && !targetTimestamp.trim())" i18n="@@mempool.time.go">Go</button>
          </form>
        </details>
        <p class="soft" *ngIf="!coverage.persistence.enabled || coverage.persistence.error" role="status" i18n="@@mempool.time.not-saving">History is not being saved right now.</p>
      </section>

      <div class="card notice" *ngIf="replayError" role="alert"><p>{{ replayError }}</p></div>

      <ng-container *ngIf="currentState as was">
        <section class="card">
          <h2>{{ was.projected_blocks_count | number }} {{ was.projected_blocks_count === 1 ? say.one : say.many }}</h2>
          <div class="blocks" aria-hidden="true"><i *ngFor="let b of waiting(was.projected_blocks_count); let first = first" [class.next]="first"></i><b *ngIf="was.projected_blocks_count > 40">+{{ was.projected_blocks_count - 40 | number }}</b></div>
          <p class="soft" *ngIf="was.coverage_status !== 'complete'" i18n="@@mempool.time.partial">Some of this moment was not recorded.</p>
          <dl class="facts">
            <div><dt i18n="@@mempool.time.transactions">Transactions</dt><dd>{{ was.total_transactions | number }}</dd></div>
            <div><dt i18n="@@mempool.time.typical">Typical fee</dt><dd>{{ was.median_feerate_sats_vb | number:'1.0-2' }} <small>sat/vB</small></dd></div>
            <div><dt i18n="@@mempool.time.waiting">Fees waiting</dt><dd>{{ formatFees(was.total_fees_sats) }}</dd></div>
          </dl>
        </section>

        <section class="card" *ngIf="was.fee_distribution?.length && was.total_transactions">
          <h2><span i18n="@@mempool.time.offered">Fees offered</span>&ngsp;<small class="soft">sat/vB</small></h2>
          <ul class="fees">
            <li *ngFor="let h of was.fee_distribution"><span>{{ range(h.feerate_bucket) }}</span><span class="track" aria-hidden="true"><i *ngIf="h.count" [style.width.%]="h.count * 100 / was.total_transactions"></i></span><strong>{{ h.count | number }}</strong></li>
          </ul>
        </section>

        <details class="card">
          <summary i18n="@@mempool.common.details">Details</summary>
          <dl class="more">
            <dt i18n="@@mempool.time.size">Size</dt><dd>{{ formatWeight(was.total_weight) }}</dd>
            <dt i18n="@@mempool.time.hash">Block hash</dt><dd>{{ was.checkpoint_block_hash }}</dd>
            <dt i18n="@@mempool.time.print">Fingerprint</dt><dd>{{ was.state_hash }}</dd>
          </dl>
          <div class="jumps">
            <button type="button" class="btn btn-outline-secondary" [disabled]="exporting" (click)="exportData('json')" i18n="@@mempool.time.json">Download JSON</button>
            <button type="button" class="btn btn-outline-secondary" [disabled]="exporting" (click)="exportData('parquet')" i18n="@@mempool.time.parquet">Download Parquet</button>
          </div>
          <p *ngIf="exportError" role="alert">{{ exportError }}</p>
        </details>
      </ng-container>

      <details class="card" *ngIf="gaps.length">
        <summary i18n="@@mempool.time.gaps">Times not recorded ({{ gaps.length | number }})</summary>
        <ul class="gaps"><li *ngFor="let gap of gaps.slice(0, 20)">{{ gap.start_utc | date:'d MMM, HH:mm':'UTC' }} to {{ gap.end_utc | date:'d MMM, HH:mm':'UTC' }}</li></ul>
        <p class="soft" *ngIf="gaps.length > 20" i18n="@@mempool.time.newest">Newest 20 shown. UTC.</p>
      </details>
    </div>
  `,
  styles: [`
    .machine { font-size: clamp(1rem, 0.55rem + 0.7vw, 1.2rem); max-width: clamp(820px, 71.8476vw, 1107px); padding-bottom: 4rem; padding-top: 2rem; }
    h1 { font-weight: 700; margin-bottom: 1.5rem; }
    h2 { font-size: 1.25rem; font-weight: 700; margin: 0 0 1rem; }
    p { margin: 0; }
    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-md); display: block; margin-bottom: 1rem; padding: 1.25rem; }
    .notice { align-items: center; display: flex; flex-wrap: wrap; gap: 1rem; justify-content: space-between; }
    .soft { color: var(--u-text-secondary); font-weight: 400; }
    .btn { min-height: 48px; }
    svg { fill: none; height: 28px; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.4; width: 28px; }
    .moment { align-items: center; display: flex; gap: 0.5rem; justify-content: space-between; text-align: center; }
    .when { font-size: clamp(1.3rem, 5.6vw, 1.75rem); font-variant-numeric: tabular-nums; font-weight: 700; line-height: 1.2; }
    .step { align-items: center; background: var(--u-brand-subtle); border: 0; border-radius: 50%; color: var(--u-brand); display: flex; flex: none; height: 52px; justify-content: center; width: 52px; }
    .step:disabled { opacity: 0.35; }
    .line { appearance: none; background: transparent; cursor: pointer; display: block; height: 52px; margin: 0.75rem 0 0; width: 100%; }
    .line::-webkit-slider-runnable-track { background: linear-gradient(to right, var(--u-brand) var(--done), var(--u-surface-inset) var(--done)); border: 1px solid var(--u-border-strong); border-radius: 999px; height: 14px; }
    .line::-moz-range-track { background: var(--u-surface-inset); border: 1px solid var(--u-border-strong); border-radius: 999px; height: 12px; }
    .line::-moz-range-progress { background: var(--u-brand); border-radius: 999px; height: 12px; }
    .line::-webkit-slider-thumb { appearance: none; background: var(--u-brand); border: 4px solid var(--u-surface-raised); border-radius: 50%; box-shadow: 0 0 0 2px var(--u-brand); height: 32px; margin-top: -10px; width: 32px; }
    .line::-moz-range-thumb { background: var(--u-brand); border: 4px solid var(--u-surface-raised); border-radius: 50%; box-shadow: 0 0 0 2px var(--u-brand); height: 26px; width: 26px; }
    .ends { color: var(--u-text-secondary); display: flex; font-variant-numeric: tabular-nums; justify-content: space-between; }
    .jumps { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; }
    .jumps .btn { flex: 1 1 auto; }
    summary { align-items: center; cursor: pointer; display: inline-flex; min-height: 44px; text-decoration: underline; }
    .exact { align-items: end; display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); }
    .exact label { display: flex; flex-direction: column; gap: 4px; margin: 0; min-width: 0; }
    .exact input { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-sm); color: var(--u-text-primary); font: inherit; min-height: 48px; min-width: 0; padding: 8px 12px; width: 100%; }
    .line:focus-visible, .step:focus-visible, .btn:focus-visible, .exact input:focus-visible, summary:focus-visible { outline: 2px solid var(--u-focus-ring); outline-offset: 2px; }
    .blocks { align-items: center; display: flex; flex-wrap: wrap; gap: 6px; }
    .blocks i { animation: drop 240ms ease-out both; background: var(--u-brand-subtle); border: 2px solid var(--u-brand); border-radius: 6px; height: 28px; width: 28px; }
    .blocks i.next { background: var(--u-brand); }
    @keyframes drop { from { opacity: 0; transform: translateY(-8px); } }
    @media (prefers-reduced-motion: reduce) { .blocks i { animation: none; } }
    .facts { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); margin: 1.25rem 0 0; }
    dt { color: var(--u-text-secondary); font-weight: 400; }
    dd { margin: 0; overflow-wrap: anywhere; }
    .facts dd { font-size: 1.375rem; font-weight: 700; }
    .facts small { font-size: 1rem; font-weight: 400; }
    .more dd { margin-bottom: 0.75rem; }
    ul { list-style: none; margin: 0; padding: 0; }
    .fees li { align-items: center; display: grid; gap: 12px; grid-template-columns: 5.5rem minmax(0, 1fr) 4.5rem; min-height: 40px; }
    .fees strong { font-variant-numeric: tabular-nums; text-align: right; }
    .track { background: var(--u-surface-inset); border-radius: 4px; height: 16px; overflow: hidden; }
    .track i { background: var(--u-brand); border-radius: 4px; display: block; height: 100%; min-width: 4px; }
    .gaps li { padding: 4px 0; }
  `],
})
export class TimeMachineComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    going: $localize`:@@mempool.time.going:Going there…`,
    what: $localize`:@@mempool.time.what:What was waiting then?`,
    one: $localize`:@@mempool.time.one:block waiting`,
    many: $localize`:@@mempool.time.many:blocks waiting`,
  };
  coverage: any = null;
  coverageError: string | null = null;
  currentState: any = null;
  targetHeight: number | null = null;
  targetTimestamp = '';
  loading = false;
  replayError: string | null = null;
  exporting = false; exportError: string | null = null;
  /** The recorded gaps after saving began, newest first. */
  gaps: { start_utc: string; end_utc: string }[] = [];
  jumps: { name: string; height: number }[] = [];
  private settle?: ReturnType<typeof setTimeout>;
  private revision = 0; private destroyed = false;
  private replay?: Subscription; private coverageRead?: Subscription; private networkRead?: Subscription; private exportRead?: Subscription;

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    @Optional() private state: StateService = null,
    @Optional() private parquet: HistoryParquetService = null,
  ) {}

  ngOnInit(): void {
    let selectedNetwork = this.network;
    this.loadCoverage();
    this.networkRead = this.state?.networkChanged$.subscribe(() => {
      if (selectedNetwork === this.network) { return; }
      selectedNetwork = this.network;
      this.invalidate(); this.coverage = null; this.loadCoverage();
    });
  }

  private get network(): string { return this.state?.network || this.state?.env?.ROOT_NETWORK || 'mainnet'; }
  private loadCoverage(): void {
    this.coverageRead?.unsubscribe(); const network = this.network;
    this.coverage = null; this.coverageError = null;
    this.coverageRead = this.api.getTimeMachineCoverage$().subscribe({
        next: (res) => {
          if (this.destroyed || this.network !== network) { return; }
          if (!validHistoryCoverage(res, network)) { this.coverageError = $localize`:@@mempool.common.off:Not available right now.`; this.cdr.markForCheck(); return; }
          this.coverage = res;
          this.gaps = res.coverage_gaps.filter((gap: any) => Date.parse(gap.end_utc) > Date.parse(res.observing_since_utc)).reverse();
          const latest = res.latest_checkpoint_height, first = res.earliest_checkpoint_height;
          this.jumps = [{ name: $localize`:@@mempool.time.latest:Latest`, back: 0 }, { name: $localize`:@@mempool.time.back-10:10 blocks back`, back: 10 }, { name: $localize`:@@mempool.time.back-100:100 blocks back`, back: 100 }]
            .filter(jump => latest !== null && latest - jump.back >= first).map(jump => ({ name: jump.name, height: latest - jump.back }));
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.destroyed || this.network !== network) { return; }
          this.coverage = null;
          this.coverageError = $localize`:@@mempool.common.off:Not available right now.`;
          this.cdr.markForCheck();
        },
      });
  }

  reload(): void { this.loadCoverage(); this.cdr.markForCheck(); }

  /** Where the line stands: the chosen block, or the newest one saved. */
  get position(): number {
    const { earliest_checkpoint_height: first, latest_checkpoint_height: last } = this.coverage;
    const at = this.targetHeight ?? this.currentState?.target_block_height ?? last;
    return Math.min(last, Math.max(first, at));
  }
  get progress(): string {
    const { earliest_checkpoint_height: first, latest_checkpoint_height: last } = this.coverage;
    return (last > first ? (this.position - first) * 100 / (last - first) : 100) + '%';
  }
  get moment(): string {
    if (this.targetTimestamp && !this.currentState) { return this.targetTimestamp.slice(0, 16).replace('T', ' '); }
    return $localize`:@@mempool.time.block:Block` + ' ' + (this.currentState?.target_block_height ?? this.targetHeight ?? this.position).toLocaleString('en-US');
  }
  waiting(count: number): number[] { return Array.from({ length: Math.min(40, count) }, (_, i) => i); }
  range(label: string): string { return FEE_RANGES[label] ?? label; }

  goTo(height: number): void { this.targetHeight = height; this.targetTimestamp = ''; this.runReplay(); }

  /** Dragging and quick taps wait for a pause, so one move asks once. */
  drag(event: Event): void { this.settleOn(Number((event.target as HTMLInputElement).value)); }
  step(by: number): void {
    this.settleOn(Math.min(this.coverage.latest_checkpoint_height, Math.max(this.coverage.earliest_checkpoint_height, this.position + by)));
  }
  private settleOn(height: number): void {
    this.targetHeight = height; this.targetTimestamp = '';
    this.invalidate(); this.loading = true;
    this.settle = setTimeout(() => this.runReplay(), 350);
  }

  pickTime(value: string): void {
    this.targetHeight = null;
    this.targetTimestamp = value ? (value.length === 16 ? value + ':00' : value.slice(0, 19)) + 'Z' : '';
    this.invalidate();
  }

  invalidate(): void {
    clearTimeout(this.settle);
    this.revision++; this.replay?.unsubscribe(); this.exportRead?.unsubscribe();
    this.currentState = null; this.loading = false; this.replayError = null; this.exporting = false; this.exportError = null;
    this.cdr.markForCheck();
  }

  formatFees(value: unknown): string {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) { return $localize`:@@mempool.time.not-reported:Not reported`; }
    return atomicToDisplay(String(value), 8) + ' BTC';
  }

  formatWeight(value: unknown): string {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) { return $localize`:@@mempool.time.not-reported:Not reported`; }
    return atomicToDisplay(String(value), 6) + ' MWU';
  }

  loadLatestCheckpoint(): void {
    if (!Number.isSafeInteger(this.coverage?.latest_checkpoint_height) || this.coverage.latest_checkpoint_height < 0) { return; }
    this.targetHeight = this.coverage.latest_checkpoint_height;
    this.targetTimestamp = '';
    this.runReplay();
  }

  runReplay(): void {
    this.invalidate(); const height = this.targetHeight, timestamp = this.targetTimestamp.trim(), revision = this.revision, network = this.network;
    if (height == null && !timestamp) { return; }
    if ((height != null && timestamp) || (height != null && (!Number.isSafeInteger(height) || height < 0)) || (timestamp && !validHistoryUtc(timestamp))) {
      this.replayError = $localize`:@@mempool.time.enter:Enter a block number or a UTC time.`; return;
    }
    this.loading = true;
    this.replayError = null;
    this.cdr.markForCheck();

    this.replay = this.api.replayHistory$(timestamp || undefined, height ?? undefined).subscribe({
        next: (res) => {
          if (this.destroyed || revision !== this.revision || network !== this.network || height !== this.targetHeight || timestamp !== this.targetTimestamp.trim()) { return; }
          if (!validHistorySummary(res, network) || (height != null && res.target_block_height !== height) || (timestamp && Date.parse(res.target_timestamp_utc) !== Date.parse(timestamp))) {
            this.replayError = $localize`:@@mempool.common.off:Not available right now.`; this.loading = false; this.cdr.markForCheck(); return;
          }
          this.currentState = res;
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (error: any) => {
          if (this.destroyed || revision !== this.revision || network !== this.network) { return; }
          this.replayError = error?.status === 404 ? $localize`:@@mempool.time.not-saved:This moment was not saved. Try one next to it.` : $localize`:@@mempool.common.off:Not available right now.`;
          this.loading = false;
          this.cdr.markForCheck();
        },
      });
  }

  exportData(format: string): void {
    if (!this.currentState || !['json', 'parquet'].includes(format) || this.exporting || !this.state?.isBrowser) { return; }
    if (format === 'parquet' && !this.parquet) { this.exportError = $localize`:@@mempool.time.no-download:Download not available right now.`; this.cdr.markForCheck(); return; }
    const hash = this.currentState.state_hash, revision = this.revision, network = this.network;
    // The producer may cache another replay summary under the same membership hash.
    const capturedSummary = JSON.stringify(sortedHistoryState(this.currentState));
    const checkpointHash = this.currentState.checkpoint_block_hash, transactionCount = this.currentState.total_transactions;
    this.exporting = true; this.exportError = null;
    const request = format === 'json' ? this.api.exportHistory$(hash) : this.api.exportHistoryParquet$(hash).pipe(
      switchMap(file => this.parquet.read(file, network).pipe(map(result => ({ ...result, parquetBytes: file })))),
    );
    this.exportRead = request.subscribe({next: async result => {
      if (this.destroyed || revision !== this.revision || network !== this.network || this.currentState?.state_hash !== hash) { return; }
      if (result?.format !== format || result?.state?.state_hash !== hash || JSON.stringify(sortedHistoryState(result.state)) !== capturedSummary || !Array.isArray(result.txids) || result.txids.length !== transactionCount || new Set(result.txids).size !== transactionCount || result.txids.some((id: unknown) => typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) || format === 'parquet' && !(result.parquetBytes instanceof ArrayBuffer)) { this.exporting = false; this.exportError = $localize`:@@mempool.time.no-download:Download not available right now.`; this.cdr.markForCheck(); return; }
      try {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(checkpointHash + ':' + [...result.txids].sort().join(','))));
        if (this.destroyed || revision !== this.revision || network !== this.network || this.currentState?.state_hash !== hash) { return; }
        this.exporting = false;
        if (Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') !== hash) { this.exportError = $localize`:@@mempool.time.no-download:Download not available right now.`; this.cdr.markForCheck(); return; }
        const blob = format === 'json' ? new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'}) : new Blob([result.parquetBytes], {type: 'application/vnd.apache.parquet'});
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a'); link.href = url; link.download = 'mempool-state-' + hash + '.' + format;
        try { link.click(); } finally { URL.revokeObjectURL(url); }
      } catch { if (this.destroyed || revision !== this.revision || network !== this.network) { return; } this.exporting = false; this.exportError = $localize`:@@mempool.time.no-download:Download not available right now.`; }
      this.cdr.markForCheck();
    }, error: () => { if (revision === this.revision && !this.destroyed && network === this.network) { this.exporting = false; this.exportError = $localize`:@@mempool.time.no-download:Download not available right now.`; this.cdr.markForCheck(); } }});
  }

  ngOnDestroy(): void {
    this.destroyed = true; this.invalidate(); this.coverageRead?.unsubscribe(); this.networkRead?.unsubscribe();
  }
}
