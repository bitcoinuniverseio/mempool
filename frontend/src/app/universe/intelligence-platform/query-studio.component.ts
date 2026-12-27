import { StateService } from '@app/services/state.service';
import { OwnerKeyService } from './owner-key.service';
import { SavedQueryPanelComponent } from './saved-query-panel.component';
import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { PageStateComponent } from '@app/universe/page-state/page-state.component';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { Subscription } from 'rxjs';
import { IntelligenceApiService, QueryExecutionResult, QuerySchemaResult, TableSchemaInfo } from './intelligence-api.service';

/**
 * A typed failure of the schema read or an execution. grammar: 400
 * rejected-by-grammar; engine: 503 unavailable-query-engine (reason
 * unconfigured or invalid-dsn); deadline: 504; other: anything else.
 */
export interface QueryFailure {
  kind: 'grammar' | 'engine' | 'deadline' | 'other';
  stage: string | null;
  reason: string | null;
  position: number | null;
  message: string;
}

export function classifyQueryFailure(err: any, fallback: string): QueryFailure {
  const body = err?.error && typeof err.error === 'object' ? err.error : {};
  const stage = typeof body.stage === 'string' ? body.stage : null;
  const reason = typeof body.reason === 'string' ? body.reason : null;
  const position = typeof body.position === 'number' ? body.position : null;
  const message = typeof body.error === 'string' ? body.error : (err?.message || fallback);
  const status = typeof err?.status === 'number' ? err.status : null;
  const kind: QueryFailure['kind'] =
    stage === 'rejected-by-grammar' ? 'grammar'
      : status === 504 || reason === 'deadline' ? 'deadline'
        : stage === 'unavailable-query-engine' || status === 503 ? 'engine'
          : 'other';
  return { kind, stage, reason, position, message };
}

/** A ready question: the exact query it runs, and the live chart that answers it without one. */
export interface ReadyQuestion { label: string; icon: string; table: string; sql: string; chart: string; }

export const READY_QUESTIONS: readonly ReadyQuestion[] = [
  { label: 'Which blocks paid most?', table: 'blocks', chart: '/graphs/mining/block-fees', icon: 'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10', sql: 'SELECT height, blockTimestamp, fees, tx_count FROM blocks ORDER BY fees DESC LIMIT 10' },
  { label: 'How many payments wait?', table: 'statistics', chart: '/graphs/mempool', icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M12 7v5l3 3', sql: 'SELECT added, unconfirmed_transactions, vbytes_per_second FROM statistics ORDER BY added DESC LIMIT 10' },
  { label: 'What is Bitcoin worth?', table: 'prices', chart: '/graphs/price', icon: 'M4 18l5-6 4 3 7-9M15 6h5v5', sql: 'SELECT time, USD, EUR, GBP FROM prices ORDER BY time DESC LIMIT 10' },
  { label: 'How hard is mining?', table: 'difficulty_adjustments', chart: '/graphs/mining/hashrate-difficulty', icon: 'M4 18a9 9 0 1 1 16 0M12 15l4-5', sql: 'SELECT time, height, difficulty, adjustment FROM difficulty_adjustments ORDER BY height DESC LIMIT 10' },
  { label: 'Which blocks were fullest?', table: 'blocks', chart: '/graphs/mining/block-sizes-weights', icon: 'M5 20V11M12 20V4M19 20v-6', sql: 'SELECT height, blockTimestamp, weight, tx_count FROM blocks ORDER BY weight DESC LIMIT 10' },
];

const COLUMN: Record<string, string> = {
  height: 'Block', blockTimestamp: 'When', time: 'When', added: 'When', fees: 'Fees (sats)', tx_count: 'Payments', unconfirmed_transactions: 'Waiting',
  vbytes_per_second: 'Arriving (vB/s)', difficulty: 'Difficulty', adjustment: 'Change', weight: 'Weight',
};

@Component({
  selector: 'app-query-studio',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe, PageStateComponent, SavedQueryPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl py-4">
      <h1 i18n="@@mempool.ask.ask-the-bitcoin-data">Ask the Bitcoin data</h1>
      <ul class="asks">
        <li *ngFor="let q of questions">
          <button *ngIf="schemaInfo; else chart" type="button" class="ask" [class.on]="sqlQuery === q.sql" [attr.aria-pressed]="sqlQuery === q.sql" [disabled]="loading" (click)="ask(q)"><ng-container *ngTemplateOutlet="face"></ng-container></button>
          <ng-template #chart><a class="ask" [routerLink]="q.chart | relativeUrl"><ng-container *ngTemplateOutlet="face"></ng-container></a></ng-template>
          <ng-template #face><svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="q.icon" /></svg><span>{{ q.label }}</span></ng-template>
        </li>
      </ul>

      <app-page-state [loading]="loading && !rows.length" [error]="queryError && queryError.kind !== 'grammar' ? failureTitle(queryError) : null" (retry)="executeQuery()"></app-page-state>
      <p *ngIf="queryError?.kind === 'grammar'" class="wrong" role="alert"><b>{{ failureTitle(queryError) }}</b> {{ queryError.message }}<ng-container *ngIf="queryError.position !== null" i18n="@@mempool.ask.at-character-n"> (at character {{ queryError.position }})</ng-container></p>

      <section *ngIf="queryResult" class="result" aria-live="polite">
        <p *ngIf="!rows.length" class="none" i18n="@@mempool.ask.nothing-found">Nothing found.</p>
        <div *ngIf="rows.length" class="table-responsive" tabindex="0" role="region" aria-label="Answer, scroll sideways" i18n-aria-label="@@mempool.ask.answer-scroll-sideways">
          <table class="table">
            <thead><tr><th *ngFor="let col of queryResult.columns" scope="col">{{ heading(col) }}</th></tr></thead>
            <tbody><tr *ngFor="let row of rows"><td *ngFor="let col of queryResult.columns" [attr.data-label]="heading(col)">
              <a *ngIf="col === 'height' && row[col] !== null; else plain" [routerLink]="['/block/' | relativeUrl, row[col]]">{{ show(row[col]) }}</a><ng-template #plain>{{ show(row[col]) }}</ng-template>
            </td></tr></tbody>
          </table>
        </div>
        <button *ngIf="queryResult.next_cursor" type="button" class="btn btn-outline-primary" [disabled]="loading" (click)="loadMore()">{{ loading ? 'Loading…' : txt.more }}</button>
      </section>

      <details *ngIf="schemaInfo"><summary i18n="@@mempool.ask.write-your-own-sql">Write your own (SQL)</summary>
        <form (ngSubmit)="executeQuery()">
          <label for="sqlQueryInput" i18n="@@mempool.ask.query">Query</label>
          <textarea id="sqlQueryInput" name="sql" class="form-control" rows="4" spellcheck="false" autocapitalize="off" [(ngModel)]="sqlQuery" (ngModelChange)="invalidate()" placeholder="SELECT height, fees FROM blocks LIMIT 10"></textarea>
          <button type="submit" class="btn btn-primary" [disabled]="loading || !sqlQuery.trim()" i18n="@@mempool.ask.run">Run</button>
        </form>
        <h2 i18n="@@mempool.ask.what-you-can-ask-about">What you can ask about</h2>
        <details *ngFor="let table of schema" class="topic"><summary>{{ table.table_name }}</summary><p>{{ table.description }}</p><code *ngFor="let col of table.columns">{{ col.name }}</code></details>
        <app-saved-query-panel [sql]="sqlQuery" (load)="useSaved($event)" />
      </details>
    </div>
  `,
  styles: [`
    h1 { font-size: clamp(1.6rem, 1rem + 2.3vw, 3rem); margin-bottom: 20px; }
    h2 { font-size: 1.2rem; font-weight: 700; margin: 24px 0 8px; }
    .asks { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); list-style: none; margin: 0 0 24px; padding: 0; }
    .ask { align-items: center; background: var(--u-surface-raised); border: 2px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: flex; font-size: 1.1rem; font-weight: 700; gap: 14px; height: 100%; min-height: 80px; padding: 14px 16px; text-align: left; text-decoration: none; width: 100%; }
    .ask:hover, .ask.on { border-color: var(--u-brand); }
    .ask.on { background: var(--u-brand-subtle); }
    .ask svg { background: var(--u-brand-subtle); border-radius: 14px; fill: none; flex: none; height: 52px; padding: 11px; stroke: var(--u-brand); stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; width: 52px; }
    @media (min-width: 768px) { .asks { grid-template-columns: repeat(5, 1fr); } .ask { flex-direction: column; justify-content: center; padding: 22px 12px; text-align: center; } .ask svg { height: 68px; padding: 15px; width: 68px; } }
    .wrong { border: 2px solid var(--u-state-unavailable); border-radius: var(--u-radius-md); padding: 14px 16px; }
    .wrong b { display: block; }
    .result { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); margin-bottom: 16px; padding: 12px; text-align: center; }
    .none { font-size: 1.1rem; margin: 0; padding: 32px 0; }
    table { font-variant-numeric: tabular-nums; margin: 0; }
    th, td { padding: 12px 10px; text-align: center; vertical-align: middle; white-space: nowrap; }
    td a { align-items: center; display: inline-flex; font-weight: 700; justify-content: center; min-height: 44px; min-width: 44px; }
    @media (max-width: 575px) {
      table, tbody, tr { display: block; }
      thead { height: 1px; overflow: hidden; position: absolute; width: 1px; clip-path: inset(50%); }
      tr { border-bottom: 1px solid var(--u-border); padding: 8px 0; }
      tr:last-child { border-bottom: 0; }
      td { align-items: center; border: 0; display: flex; gap: 16px; justify-content: space-between; min-height: 40px; overflow-wrap: anywhere; padding: 4px; text-align: right; white-space: normal; }
      td::before { color: var(--u-text-secondary); content: attr(data-label); flex: none; }
    }
    .btn { min-height: 48px; min-width: 140px; }
    .result .btn, form .btn { margin-top: 12px; }
    summary { align-items: center; cursor: pointer; display: flex; font-weight: 600; gap: 8px; list-style: none; min-height: 48px; }
    summary::-webkit-details-marker { display: none; }
    summary::after { border: solid var(--u-brand); border-width: 0 2.5px 2.5px 0; content: ''; height: 10px; transform: translateY(-3px) rotate(45deg); width: 10px; }
    details[open] > summary::after { transform: translateY(2px) rotate(-135deg); }
    label { font-weight: 600; }
    textarea { font-family: monospace; }
    .topic { border-top: 1px solid var(--u-border); }
    .topic:last-of-type { margin-bottom: 24px; }
    .topic p { margin-bottom: 8px; }
    .topic code { background: var(--u-surface-inset); border-radius: 8px; color: var(--u-text-primary); display: inline-block; font-size: 1rem; margin: 0 6px 6px 0; padding: 4px 10px; }
  `],
})
export class QueryStudioComponent implements OnInit, OnDestroy {
  /** Words the page switches between. */
  readonly txt = {
    more: $localize`:@@mempool.absp.more:Show more`,
  };
  schema: TableSchemaInfo[] = [];
  schemaInfo: QuerySchemaResult | null = null;
  schemaLoading = false;
  schemaError: QueryFailure | null = null;
  sqlQuery = '';
  loading = false;
  queryError: QueryFailure | null = null;
  /** The latest page; `rows` accumulates every page of the same statement. */
  queryResult: QueryExecutionResult | null = null;
  rows: Array<Record<string, unknown>> = [];

  private sub?: Subscription;
  private schemaSub?: Subscription;
  private context = new Subscription();
  private generation=0;
  private destroyed=false;

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    private state: StateService,
    private owner: OwnerKeyService
  ) {}

  ngOnInit(): void {
    this.loadSchema();this.context.add(this.state.networkChanged$?.subscribe(()=>this.reset()));this.context.add(this.owner.key$.subscribe(()=>this.reset()));
  }
  invalidate(): void {this.generation++;this.sub?.unsubscribe();this.queryResult=null;this.rows=[];this.queryError=null;this.loading=false;this.cdr.markForCheck();}
  private reset(): void {this.invalidate();this.loadSchema();}
  private loadSchema(): void {
    this.schemaSub?.unsubscribe();this.schema=[];this.schemaInfo=null;this.schemaError=null;this.schemaLoading=true;const generation=this.generation;
    this.schemaSub=this.api.getQuerySchema$().subscribe({
      next:res=>{if(this.destroyed||generation!==this.generation)return;this.schemaLoading=false;this.schema=Array.isArray(res?.tables)?res.tables:[];this.schemaInfo=res&&Array.isArray(res.tables)?res:null;this.cdr.markForCheck();},
      error:err=>{if(this.destroyed||generation!==this.generation)return;this.schemaLoading=false;this.schema=[];this.schemaInfo=null;this.schemaError=classifyQueryFailure(err,'Schema discovery failed.');this.cdr.markForCheck();}});
  }

  failureTitle(failure: QueryFailure): string {
    switch (failure.kind) {
      case 'grammar': return 'This query cannot run.';
      case 'engine': return $localize`:@@mempool.common.off:Not available right now.`;
      case 'deadline': return 'This took too long. Ask for less.';
      default: return 'That did not work.';
    }
  }

  /** Exact strings stay exact; null is shown as NULL rather than an empty cell. */
  cell(value: unknown): string {
    if (value === null || value === undefined) return 'NULL';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }

  useSaved(sql: string): void { this.invalidate(); this.sqlQuery=sql; this.cdr.markForCheck(); }

  /** Only questions this server has the table for; all of them while they lead to charts. */
  get questions(): readonly ReadyQuestion[] {
    return this.schemaInfo ? READY_QUESTIONS.filter(q => this.schema.some(table => table.table_name === q.table)) : READY_QUESTIONS;
  }

  ask(question: ReadyQuestion): void { this.sqlQuery = question.sql; this.executeQuery(); }

  heading(column: string): string { return COLUMN[column] ?? column; }

  /** Grouped digits and readable dates, never rounded. */
  show(value: unknown): string {
    const text = this.cell(value);
    if (/^-?\d{4,}$/.test(text)) { return BigInt(text).toLocaleString('en-US'); }
    if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(text)) {
      const date = new Date(text.replace(' ', 'T').replace(/(\d)$/, '$1Z'));
      if (!isNaN(+date)) { return date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }); }
    }
    return text;
  }

  loadSampleQuery(): void {
    this.sqlQuery = this.questions[0]?.sql ?? READY_QUESTIONS[0].sql;
    this.invalidate();
  }

  executeQuery(): void {
    this.invalidate();
    if (!this.sqlQuery.trim()) return;
    this.run(undefined);
  }

  loadMore(): void {
    const cursor = this.queryResult?.next_cursor;
    if (!cursor || this.loading) return;
    this.run(cursor);
  }

  private run(cursor: string | undefined): void {
    const query=this.sqlQuery.trim(),generation=this.generation;
    this.loading = true;
    this.queryError = null;
    this.cdr.markForCheck();

    this.sub?.unsubscribe();
    this.sub = this.api.executeDevQuery$(query, 100, cursor).subscribe({
      next: (res) => {
        if(this.destroyed||generation!==this.generation||query!==this.sqlQuery.trim())return;
        this.loading = false;
        if (!res || !Array.isArray(res.rows) || !Array.isArray(res.columns)) {
          this.queryResult = null; this.rows = [];
          this.queryError = { kind: 'other', stage: null, reason: null, position: null, message: 'The engine answered without rows or columns.' };
        } else {
          this.queryResult = res;
          this.rows = cursor ? this.rows.concat(res.rows) : res.rows;
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        if(this.destroyed||generation!==this.generation)return;
        if (!cursor) { this.queryResult=null; this.rows=[]; }
        this.queryError = classifyQueryFailure(err, 'Query execution failed');
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  ngOnDestroy(): void {
    this.destroyed=true;this.generation++;this.schemaSub?.unsubscribe();this.context.unsubscribe();
    this.sub?.unsubscribe();
  }
}
