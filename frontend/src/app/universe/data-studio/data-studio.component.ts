import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { DataStudioApiService } from './data-studio-api.service';
/** People-facing names for the datasets the backend publishes. */
const DATASET_LABELS: Record<string, { name: string; unit: string }> = {
  'bitcoin.blocks': { name: $localize`:@@mempool.data.blocks-name:Latest blocks`, unit: $localize`:@@mempool.data.blocks-unit:blocks` },
  'bitcoin.mempool': { name: $localize`:@@mempool.data.mempool-name:Mempool`, unit: $localize`:@@mempool.data.tx-unit:transactions` },
};
/** Columns worth seeing first; the rest are one tap away. */
const DEFAULT_COLUMNS: Record<string, string[]> = {
  'bitcoin.blocks': ['height', 'hash', 'time', 'nonce'],
  'bitcoin.mempool': ['txid'],
};
@Component({
  selector: 'app-data-studio',
  templateUrl: './data-studio.component.html',
  styleUrls: ['../product-page.scss', './data-studio.component.scss'],
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, FormsModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DataStudioComponent implements OnInit, OnDestroy {
  selectedDatasetId = 'bitcoin.blocks';
  queryLimit = 20;
  queryOffset = 0;
  orderBy = 'height';
  orderDirection = 'desc';
  filterField = 'height';
  filterOperator = 'gte';
  filterValue = '';
  selectedFields = '';
  /** Columns shown and queried. Empty means every field. */
  visibleColumns: string[] = [];
  readonly pageSizes = [20, 50, 100];
  readonly words = {
    newest: $localize`:@@mempool.data.newest:Newest first`, oldest: $localize`:@@mempool.data.oldest:Oldest first`,
    toAscending: $localize`:@@mempool.data.to-asc:Descending, switch to ascending`, toDescending: $localize`:@@mempool.data.to-desc:Ascending, switch to descending`,
    run: $localize`:@@mempool.data.run:Run`, running: $localize`:@@mempool.data.running:Running…`,
  };
  readonly operators = [
    { value: 'eq', label: '=' },
    { value: 'neq', label: '≠' },
    { value: 'gt', label: '>' },
    { value: 'gte', label: '≥' },
    { value: 'lt', label: '<' },
    { value: 'lte', label: '≤' },
  ];
  private debounce?: ReturnType<typeof setTimeout>;
  private read?: Subscription;
  private query?: Subscription;
  private mcpSub?: Subscription;
  private generation = 0;
  private state = new BehaviorSubject<any>({ kind: 'loading' });
  readonly vm$: Observable<any> = this.state.asObservable();
  mcpResults: Record<string, { running: boolean; response?: string; error?: string; durationMs?: number; copied?: string }> = {};
  mcpDrafts: Record<string, string> = {};
  constructor(
    @Inject(DataStudioApiService) public api: DataStudioApiService,
    @Inject(SeoService) private seo: SeoService
  ) {
    seo.setTitle('Data');
  }
  ngOnInit() {
    this.loadCatalog();
  }
  loadCatalog() {
    this.read?.unsubscribe();
    this.state.next({ kind: 'loading' });
    this.read = this.api.watchCatalog$().subscribe((catalog) => {
      this.invalidateQuery();
      if (catalog.kind === 'ready') {
        const selected = catalog.datasets.find((d) => d.id === this.selectedDatasetId) ?? catalog.datasets[0];
        this.selectedDatasetId = selected?.id ?? '';
        this.resetControls(selected);
        for (const tool of catalog.mcpTools ?? []) {
          if (tool?.name && !(tool.name in this.mcpDrafts)) {
            this.mcpDrafts[tool.name] = this.formatSampleCall(tool.sampleCall);
          }
        }
        this.state.next({ ...catalog, selectedDataset: selected, executing: false });
        if (selected) this.runQuery();
      } else this.state.next(catalog);
    });
  }
  datasetFieldPlaceholder(dataset: any): string {
    const names = (dataset?.fields ?? []).slice(0, 3).map((f: any) => f.name).filter(Boolean);
    return names.length ? names.join(', ') : 'height, hash, time';
  }
  exportFiltered(format: 'csv' | 'json'): void {
    const result = this.state.value?.queryResult;
    if (!result || !Array.isArray(result.columns) || !Array.isArray(result.rows)) return;
    let body: string;
    let mime: string;
    if (format === 'json') {
      const records = result.rows.map((row: unknown[]) => {
        const obj: Record<string, unknown> = {};
        result.columns.forEach((col: string, idx: number) => {
          obj[col] = row[idx];
        });
        return obj;
      });
      body = JSON.stringify(records, null, 2);
      mime = 'application/json;charset=utf-8';
    } else {
      const esc = (v: unknown) => {
        const s = v === null || v === undefined ? '' : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      body = [result.columns.map(esc).join(','), ...result.rows.map((r: unknown[]) => r.map(esc).join(','))].join('\n') + '\n';
      mime = 'text/csv;charset=utf-8';
    }
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.selectedDatasetId || 'query'}-filtered.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  resetMcpDraft(tool: any): void {
    if (!tool?.name) return;
    this.mcpDrafts = { ...this.mcpDrafts, [tool.name]: this.formatSampleCall(tool.sampleCall) };
    this.state.next({ ...this.state.value });
  }
  private resetControls(dataset: any) {
    this.queryOffset = 0;
    this.orderBy = dataset?.fields[0]?.name ?? '';
    this.filterField = this.orderBy;
    this.filterValue = '';
    this.selectedFields = '';
    const names: string[] = (dataset?.fields ?? []).map((f: any) => f.name);
    const preferred = DEFAULT_COLUMNS[dataset?.id] ?? [];
    const picked = preferred.filter((n) => names.includes(n));
    this.visibleColumns = picked.length ? picked : names.slice(0, 4);
  }
  invalidateQuery() {
    this.generation++;
    this.query?.unsubscribe();
    const current = this.state.value;
    this.state.next({ ...current, queryResult: undefined, queryError: undefined, executing: false });
  }
  onDatasetChange(id: string) {
    this.invalidateQuery();
    this.selectedDatasetId = id;
    const current = this.state.value,
      selected = current.datasets?.find((d) => d.id === id);
    this.resetControls(selected);
    this.state.next({ ...current, selectedDataset: selected, queryResult: undefined });
    if (selected) this.runQuery();
  }
  runQuery() {
    this.invalidateQuery();
    const current = this.state.value;
    if (!current.selectedDataset) return;
    const body: any = {
      datasetId: this.selectedDatasetId,
      snapshotId: current.selectedDataset.snapshotId,
      limit: this.queryLimit,
      offset: this.queryOffset,
      orderBy: this.orderBy,
      orderDirection: this.orderDirection,
    };
    if (this.selectedFields.trim()) body.fields = this.selectedFields.split(',').map((x) => x.trim());
    else {
      const all: string[] = (current.selectedDataset.fields ?? []).map((f: any) => f.name);
      const shown = all.filter((n) => this.visibleColumns.includes(n));
      if (shown.length && shown.length < all.length) body.fields = shown;
    }
    if (this.filterValue !== '') {
      const type = current.selectedDataset.fields.find((f) => f.name === this.filterField)?.type;
      body.filters = [
        {
          field: this.filterField,
          operator: this.filterOperator,
          value: type === 'integer' ? Number(this.filterValue) : this.filterValue,
        },
      ];
    }
    const generation = this.generation;
    this.state.next({ ...current, queryResult: undefined, executing: true });
    this.query = this.api.query$(body).subscribe({
      next: (queryResult) => {
        if (generation !== this.generation) return;
        this.state.next({ ...this.state.value, queryResult, executing: false });
      },
      error: (e) => {
        if (generation !== this.generation) return;
        this.state.next({
          ...this.state.value,
          executing: false,
          queryResult: undefined,
          queryError: $localize`:@@mempool.data.rows-off:Could not load rows. Try again.`,
        });
      },
    });
  }
  /** Re-runs shortly after the last change, so typing a filter value does not fire per keystroke. */
  scheduleQuery(delayMs = 350) {
    this.queryOffset = 0;
    this.invalidateQuery();
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.runQuery(), delayMs);
  }
  toggleDirection() {
    this.orderDirection = this.orderDirection === 'desc' ? 'asc' : 'desc';
    this.scheduleQuery(0);
  }
  setLimit(n: number) {
    this.queryLimit = n;
    this.scheduleQuery(0);
  }
  isColumnOn(name: string): boolean {
    return !this.visibleColumns.length || this.visibleColumns.includes(name);
  }
  toggleColumn(name: string) {
    const fields: string[] = (this.state.value?.selectedDataset?.fields ?? []).map((f: any) => f.name);
    const on = this.visibleColumns.length ? [...this.visibleColumns] : [...fields];
    const next = on.includes(name) ? on.filter((n) => n !== name) : [...on, name];
    if (!next.length) return;
    this.visibleColumns = fields.filter((n) => next.includes(n));
    this.scheduleQuery(0);
  }
  prevPage() {
    if (this.queryOffset <= 0) return;
    this.queryOffset = Math.max(0, this.queryOffset - this.queryLimit);
    this.runQuery();
  }
  datasetIcon(dataset: any): 'blocks' | 'mempool' | 'other' {
    const id = String(dataset?.id ?? '');
    if (id.includes('block')) return 'blocks';
    if (id.includes('mempool')) return 'mempool';
    return 'other';
  }
  datasetLabel(dataset: any): string {
    return DATASET_LABELS[dataset?.id]?.name ?? String(dataset?.name ?? dataset?.id ?? '').replace(/^Owned\s+/i, '');
  }
  datasetUnit(dataset: any): string {
    return DATASET_LABELS[dataset?.id]?.unit ?? $localize`:@@mempool.data.rows:rows`;
  }
  fieldLabel(name: string): string {
    const known: Record<string, string> = {
      txid: 'TXID', merkle_root: $localize`:@@mempool.data.f-merkle:Merkle root`, header_hex: $localize`:@@mempool.data.f-header:Header`, previous_hash: $localize`:@@mempool.data.f-previous:Previous`,
      height: $localize`:@@mempool.data.f-height:Height`, hash: $localize`:@@mempool.data.f-hash:Hash`, time: $localize`:@@mempool.data.f-time:Time`, version: $localize`:@@mempool.data.f-version:Version`, bits: $localize`:@@mempool.data.f-bits:Bits`, nonce: $localize`:@@mempool.data.f-nonce:Nonce`,
    };
    if (known[name]) return known[name];
    const words = String(name ?? '').replace(/_/g, ' ');
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  filterPlaceholder(dataset: any): string {
    const type = dataset?.fields?.find((f: any) => f.name === this.filterField)?.type;
    if (this.filterField === 'height') return $localize`:@@mempool.data.example:e.g. ${dataset?.coverage?.fromHeight ?? 900000}:height:`;
    return type === 'integer' ? $localize`:@@mempool.data.number:Number` : $localize`:@@mempool.data.any:Any value`;
  }
  isHashLike(cell: unknown): boolean {
    return typeof cell === 'string' && /^[0-9a-f]{40,}$/i.test(cell);
  }
  isNumber(cell: unknown): boolean {
    return typeof cell === 'number';
  }
  cellLink(column: string, cell: unknown): string | null {
    if (cell === null || cell === undefined || cell === '') return null;
    if (column === 'height' && typeof cell === 'number') return '/block/' + cell;
    if ((column === 'hash' || column === 'previous_hash') && this.isHashLike(cell)) return '/block/' + cell;
    if (column === 'txid' && this.isHashLike(cell)) return '/tx/' + cell;
    return null;
  }
  display(column: string, cell: unknown): string {
    if (cell === null || cell === undefined) return '';
    if (column === 'time' && typeof cell === 'number' && cell > 1e9) {
      // Rows from this year drop the year so the column fits a phone card.
      const iso = new Date(cell * 1000).toISOString().slice(0, 16).replace('T', ' ');
      return iso.slice(0, 4) === String(new Date().getUTCFullYear()) ? iso.slice(5) : iso;
    }
    if (typeof cell === 'string' && cell.length > 24 && this.isHashLike(cell)) {
      // Block hashes open with a run of zeros, so a long head shows nothing
      // that tells two rows apart; the tail is what differs.
      return cell.slice(0, 6) + '…' + cell.slice(-8);
    }
    return String(cell);
  }
  formatBytes(bytes: number | null | undefined): string {
    if (typeof bytes !== 'number' || !isFinite(bytes)) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }
  nextPage() {
    const next = this.state.value.queryResult?.nextOffset;
    if (next !== null && next !== undefined) {
      this.queryOffset = next;
      this.runQuery();
    }
  }
  private normalizeMcpPayload(raw: unknown, id = 1): Record<string, unknown> | null {
    let parsed: unknown = raw;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch {
        return null;
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    return {
      jsonrpc: '2.0',
      id: typeof obj['id'] === 'string' || typeof obj['id'] === 'number' ? obj['id'] : id,
      ...obj,
    };
  }
  formatSampleCall(raw: unknown): string {
    const normalized = this.normalizeMcpPayload(raw);
    if (normalized) {
      return JSON.stringify(normalized, null, 2);
    }
    return typeof raw === 'string' ? raw : String(raw ?? '');
  }
  copyMcpPayload(tool: any, mode: 'json' | 'curl', endpoint: string): void {
    const draft = tool?.name && this.mcpDrafts[tool.name] ? this.mcpDrafts[tool.name] : tool?.sampleCall;
    const formatted = this.formatSampleCall(draft);
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://explorer.bitcoinuniverse.io';
    const text = mode === 'curl'
      ? `curl -sS -X POST "${origin}${endpoint || '/api/v1/data/mcp/rpc'}" -H "Content-Type: application/json" -H "Accept: application/json" -d '${formatted.replace(/\s+/g, ' ').trim()}'`
      : formatted;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    this.mcpResults = {
      ...this.mcpResults,
      [tool.name]: { ...(this.mcpResults[tool.name] || { running: false }), copied: mode === 'curl' ? 'Copied curl' : 'Copied JSON' },
    };
    this.state.next({ ...this.state.value });
  }
  runMcpTool(tool: any): void {
    const name = tool?.name;
    if (!name) return;
    const draft = this.mcpDrafts[name] ?? tool.sampleCall;
    const payload = this.normalizeMcpPayload(draft, Date.now());
    if (!payload) {
      this.mcpResults = {
        ...this.mcpResults,
        [name]: { running: false, error: 'Request payload is not valid JSON.' },
      };
      this.state.next({ ...this.state.value });
      return;
    }
    const started = performance.now();
    this.mcpSub?.unsubscribe();
    this.mcpResults = { ...this.mcpResults, [name]: { running: true } };
    this.state.next({ ...this.state.value });
    this.mcpSub = this.api.mcpRpc$(payload).subscribe({
      next: (res) => {
        this.mcpResults = {
          ...this.mcpResults,
          [name]: {
            running: false,
            durationMs: Math.round(performance.now() - started),
            response: JSON.stringify(res, null, 2),
          },
        };
        this.state.next({ ...this.state.value });
      },
      error: (err) => {
        this.mcpResults = {
          ...this.mcpResults,
          [name]: {
            running: false,
            durationMs: Math.round(performance.now() - started),
            error: 'Not available right now.',
          },
        };
        this.state.next({ ...this.state.value });
      },
    });
  }
  ngOnDestroy() {
    if (this.debounce) clearTimeout(this.debounce);
    this.invalidateQuery();
    this.mcpSub?.unsubscribe();
    this.read?.unsubscribe();
  }
}
