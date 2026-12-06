import { ChangeDetectionStrategy, Component, OnInit, OnDestroy, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BehaviorSubject, Observable, Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { DataStudioApiService } from './data-studio-api.service';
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
  private read?: Subscription;
  private query?: Subscription;
  private mcpSub?: Subscription;
  private generation = 0;
  private state = new BehaviorSubject<any>({ kind: 'loading' });
  readonly vm$: Observable<any> = this.state.asObservable();
  mcpResults: Record<string, { running: boolean; response?: string; error?: string; durationMs?: number; copied?: string }> = {};
  constructor(
    @Inject(DataStudioApiService) public api: DataStudioApiService,
    @Inject(SeoService) private seo: SeoService
  ) {
    seo.setTitle('Universe Data Studio');
  }
  ngOnInit() {
    this.read = this.api.watchCatalog$().subscribe((catalog) => {
      this.invalidateQuery();
      if (catalog.kind === 'ready') {
        const selected = catalog.datasets.find((d) => d.id === this.selectedDatasetId) ?? catalog.datasets[0];
        this.selectedDatasetId = selected?.id ?? '';
        this.resetControls(selected);
        this.state.next({ ...catalog, selectedDataset: selected, executing: false });
        if (selected) this.runQuery();
      } else this.state.next(catalog);
    });
  }
  private resetControls(dataset: any) {
    this.queryOffset = 0;
    this.orderBy = dataset?.fields[0]?.name ?? '';
    this.filterField = this.orderBy;
    this.filterValue = '';
    this.selectedFields = '';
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
          queryError: e?.error?.error ?? 'Owned query evidence is unavailable.',
        });
      },
    });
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
    const formatted = this.formatSampleCall(tool?.sampleCall);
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
    const payload = this.normalizeMcpPayload(tool.sampleCall, Date.now());
    if (!payload) {
      this.mcpResults = {
        ...this.mcpResults,
        [name]: { running: false, error: 'Sample payload is not valid JSON.' },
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
            error: err?.error?.error?.message || err?.error?.error || 'MCP endpoint could not complete this read-only call.',
          },
        };
        this.state.next({ ...this.state.value });
      },
    });
  }
  ngOnDestroy() {
    this.invalidateQuery();
    this.mcpSub?.unsubscribe();
    this.read?.unsubscribe();
  }
}
