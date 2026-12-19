import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, timeout } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';
import { StateService } from '@app/services/state.service';
import { atomicToDisplay } from '../portfolio/shared/exact';
import { capturedTemplateContext, observedUtc, sameTemplateContext, templateWeight, validTemplateContext } from './mining-template-observation';

@Component({
  selector: 'app-mining-templates',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header">
        <div class="title-row">
          <h1>Next blocks</h1>
          <span class="badge" [ngClass]="activeSourceCount > 0 ? 'badge-success' : 'badge-secondary'" *ngIf="overview">
            {{ activeSourceCount }} of {{ overview.sources.length }} live
          </span>
        </div>
        <p class="subtitle">
          Proposed next blocks from our nodes, compared side by side.
        </p>
      </header>

      <p *ngIf="!overview && loadingOverview" role="status" class="text-muted">Loading…</p>
      <details class="mb-3"><summary>Chain details</summary><p>Network: {{ network }}.</p>
      <p *ngIf="overview?.current_observation_context as context">Observed genesis: {{ context.genesis_hash }}; block one: {{ context.block_one_hash }}; checkpoint: {{ context.checkpoint.height }} / {{ context.checkpoint.block_hash }}. Signet challenge: {{ context.signet_challenge || 'Not applicable' }}.</p>
      <p *ngIf="overview && !overview.current_observation_context">Chain details are not available right now.</p></details>
      <button type="button" class="btn btn-outline-secondary mb-3" [disabled]="loadingOverview" (click)="refresh()">Refresh</button>
      <div *ngIf="overviewError" role="alert" class="text-muted mb-4">
        {{ overviewError }}
      </div>

      <!-- Sources Status Grid -->
      <section *ngIf="overview?.sources" class="row g-3 mb-4">
        <div *ngFor="let source of overview.sources" class="col-md-4">
          <div class="card p-3 bg-dark-subtle h-100">
            <div class="d-flex justify-content-between">
              <span class="badge badge-primary">{{ source.source_type === 'core_gbt' ? 'Bitcoin Core' : 'Mempool estimate' }}</span>
              <span class="badge" [ngClass]="{ 'badge-success': source.status === 'active', 'badge-warning': source.status === 'degraded', 'badge-danger': source.status === 'offline', 'badge-secondary': source.status === 'not_collected' }">{{ source.status === 'active' ? 'Live' : source.status === 'degraded' ? 'Limited' : source.status === 'offline' ? 'Paused' : 'Starting' }}</span>
            </div>
            <h5 class="mt-2 mb-1">{{ source.name }}</h5>
            <div *ngIf="source.software_version && source.software_version !== 'unknown until first template'" class="small text-muted mt-2">{{ source.software_version }}</div>
            <div class="small text-muted" [attr.title]="source.last_template_at || null">{{ source.last_template_at ? 'Updated ' + ago(source.last_template_at) : 'Not collected yet' }}</div>
            <p *ngIf="source.last_error" class="small text-muted">No recent template.</p>
          </div>
        </div>
      </section>

      <!-- Candidate Templates -->
      <section class="card mb-4" *ngIf="overview && overview.latest_templates">
        <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <h4 class="mb-0">Latest templates</h4>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            [disabled]="loadingDiff || overview.latest_templates.length < 2"
            (click)="compareActiveTemplates()"
          >
            {{ loadingDiff ? 'Comparing…' : 'Compare' }}
          </button>
        </div>
        <div class="card-body">
          <p>Newest {{ overview.latest_templates.length }} of {{ overview.candidate_templates_count }}.</p>
          <div class="tmpl-pick"><div><label for="templateA" class="form-label">Template A</label><select id="templateA" class="form-select" [(ngModel)]="selectedTemplateA" (ngModelChange)="invalidateDiff()"><option *ngFor="let t of overview.latest_templates" [value]="t.template_id">{{ clock(t.observed_at_utc) }} · block {{ t.height }} · {{ t.source_name }}</option></select></div>
          <div><label for="templateB" class="form-label">Template B</label><select id="templateB" class="form-select" [(ngModel)]="selectedTemplateB" (ngModelChange)="invalidateDiff()"><option *ngFor="let t of overview.latest_templates" [value]="t.template_id">{{ clock(t.observed_at_utc) }} · block {{ t.height }} · {{ t.source_name }}</option></select></div></div>
          <p *ngIf="diffError" role="alert">{{ diffError }}</p>
        </div>
        <div class="table-responsive" tabindex="0" role="region" aria-label="Collected mining templates">
          <table class="table table-hover mb-0">
            <thead>
              <tr>
                <th>Source</th>
                <th class="col-wide">Block</th>
                <th><span class="d-none d-sm-inline">Transactions</span><span class="d-sm-none">Txs</span></th>
                <th class="col-wide">Weight</th>
                <th>Fees</th>
                <th>Seen</th>
                <th><span class="visually-hidden">Details</span></th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let tmpl of overview.latest_templates">
                <td class="fw-semibold"><span class="d-none d-sm-inline">{{ tmpl.source_name }}</span><span class="d-sm-none" [attr.title]="tmpl.source_name">{{ tmpl.source_type === 'core_gbt' ? 'Core' : 'Projection' }}</span></td>
                <td class="col-wide">{{ tmpl.height | number }}</td>
                <td>{{ tmpl.tx_count | number }}</td>
                <td class="col-wide">{{ formatWeight(tmpl.total_weight, tmpl.estimated_weight, tmpl.weight_basis) }}</td>
                <td>{{ formatFees(tmpl.total_fees_sats) }}</td>
                <td class="text-nowrap" [attr.title]="tmpl.observed_at_utc">{{ ago(tmpl.observed_at_utc) }}</td>
                <td class="tmpl-more">
                  <details>
                    <summary><span class="d-none d-sm-inline">More</span><span class="d-sm-none" aria-hidden="true">•••</span><span class="visually-hidden d-sm-none">More</span></summary>
                    <dl class="small mb-0">
                      <dt>Template</dt><dd class="font-monospace text-break">{{ tmpl.template_id }}</dd>
                      <dt>Block</dt><dd>{{ tmpl.height | number }}</dd>
                      <dt>Weight</dt><dd>{{ formatWeight(tmpl.total_weight, tmpl.estimated_weight, tmpl.weight_basis) }}</dd>
                      <dt>Listed</dt><dd>{{ tmpl.txids.length | number }} of {{ tmpl.tx_count | number }}</dd>
                      <dt>Fingerprint</dt><dd class="font-monospace text-break">{{ tmpl.fingerprint_hash | slice:0:16 }}…</dd>
                      <dt>Parent block</dt><dd class="font-monospace text-break">{{ tmpl.prev_block_hash }}</dd>
                      <dt>Seen (UTC)</dt><dd>{{ tmpl.observed_at_utc }}</dd>
                      <dt>Source</dt><dd>{{ tmpl.observation_context?.provenance || 'Source not reported' }}</dd>
                      <ng-container *ngIf="tmpl.source_type === 'mempool_projection'"><dt>Core template input</dt><dd>{{ tmpl.observation_context?.input_core_template_id || 'Not reported' }}</dd></ng-container>
                    </dl>
                  </details>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Template Diff View -->
      <section class="card mb-4" *ngIf="activeDiff">
        <div class="card-header">
          <h4 class="mb-0">Differences</h4>
          <p>{{ activeDiff.comparison_context }}.</p>
        </div>
        <div class="card-body">
          <div class="row text-center g-3 mb-3">
            <div class="col-md-4">
              <div class="p-3 rounded bg-dark-subtle h-100">
                <div class="small text-muted">Overlap</div>
                <div class="h3 my-1 text-primary">{{ (activeDiff.similarity_score * 100).toFixed(1) }}%</div>
                <div class="small text-muted">Shared transactions</div>
                <p *ngIf="diffMembershipPartial">Only part of each template could be checked here.</p>
              </div>
            </div>
            <div class="col-md-4">
              <div class="p-3 rounded bg-dark-subtle h-100">
                <div class="small text-muted">Fee difference</div>
                <div class="h3 my-1">{{ activeDiff.fee_delta_sats === null ? 'Unknown' : activeDiff.fee_delta_sats + ' sats' }}</div>
                <div class="small text-muted">B minus A</div>
              </div>
            </div>
            <div class="col-md-4">
              <div class="p-3 rounded bg-dark-subtle h-100">
                <div class="small text-muted">Weight difference</div>
                <div class="h3 my-1">{{ activeDiff.weight_delta === null ? 'Unknown' : activeDiff.weight_delta + ' WU' }}</div>
                <div class="small text-muted">B minus A</div>
              </div>
            </div>
          </div>
          <div class="alert alert-secondary mb-0" *ngIf="activeDiff.explanation">
            <strong>Note:</strong> {{ activeDiff.explanation }}
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [`
    @media (max-width: 575.98px) { .col-wide { display: none; } .table > :not(caption) > * > * { padding-inline: 0.4rem; } .tmpl-more summary { text-decoration: none; letter-spacing: -1px; } .tmpl-more dl { min-width: 12rem; } }
    .tmpl-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); gap: var(--u-space-3); }
    .tmpl-more summary { cursor: pointer; text-decoration: underline; text-underline-offset: 3px; font-size: var(--u-text-sm); white-space: nowrap; }
    .tmpl-more dl { display: grid; grid-template-columns: auto 1fr; gap: 0.15rem var(--u-space-2); margin-top: var(--u-space-2); min-width: 16rem; }
    .tmpl-more dt { font-weight: 600; color: var(--u-text-secondary); }
    .tmpl-more dd { margin: 0; }
    .intelligence-page { padding-top: 2rem; padding-bottom: 4rem; }
    .page-header { margin-bottom: 2rem; }
    .title-row { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .badge {
      display: inline-block; padding: 0.35em 0.65em; font-size: 0.75em;
      font-weight: 700; line-height: 1; text-align: center; white-space: nowrap;
      vertical-align: baseline; border-radius: 0.25rem;
    }
    .badge-primary { background-color: var(--primary, #0d6efd); color: #fff; }
    .badge-success { background-color: var(--success, #198754); color: #fff; }
  `],
})
export class MiningTemplatesComponent implements OnInit, OnDestroy {
  overview: any = null;
  loadingOverview = false;
  overviewError: string | null = null;

  activeDiff: any = null;
  loadingDiff = false;

  diffMembershipPartial = false;
  selectedTemplateA = ''; selectedTemplateB = ''; diffError: string | null = null;
  private overviewRead?: Subscription; private diffRead?: Subscription; private networkRead?: Subscription;
  private revision = 0; private destroyed = false;

  constructor(private api: IntelligenceApiService, private cdr: ChangeDetectorRef, @Optional() private state: StateService = null) {}
  get network(): string { return this.state?.network || this.state?.env?.ROOT_NETWORK || 'mainnet'; }
  get activeSourceCount(): number { return this.overview?.sources?.filter((s: any) => s.status === 'active').length ?? 0; }
  /** "3 min ago" reads faster than an ISO stamp; the full time stays in the title and details. */
  ago(value: string | null | undefined, now = Date.now()): string {
    const at = Date.parse(String(value || ''));
    if (!Number.isFinite(at)) { return 'Not reported'; }
    const s = Math.max(0, Math.round((now - at) / 1000));
    if (s < 60) { return 'just now'; }
    if (s < 3600) { return `${Math.floor(s / 60)} min ago`; }
    if (s < 86400) { return `${Math.floor(s / 3600)} h ago`; }
    return `${Math.floor(s / 86400)} d ago`;
  }

  clock(value: string | null | undefined): string {
    const at = new Date(String(value || ''));
    return Number.isFinite(at.getTime()) ? at.toISOString().slice(11, 16) + ' UTC' : 'time not reported';
  }

  formatFees(value: unknown): string { return integer(value) ? atomicToDisplay(String(value), 8) + ' BTC' : 'Not reported'; }
  formatWeight(value: unknown, estimate?: unknown, basis?: unknown): string { return templateWeight(value, estimate, basis); }
  ngOnInit(): void {
    let context = this.network;
    this.refresh();
    this.networkRead = this.state?.networkChanged$.subscribe(() => {
      if (this.network !== context) { context = this.network; this.refresh(); }
    });
  }
  invalidateDiff(): void { this.revision++; this.diffRead?.unsubscribe(); this.activeDiff = null; this.diffMembershipPartial = false; this.loadingDiff = false; this.diffError = null; this.cdr.markForCheck(); }
  refresh(): void {
    if (this.destroyed) { return; }
    this.overviewRead?.unsubscribe(); this.invalidateDiff(); this.overview = null; this.selectedTemplateA = ''; this.selectedTemplateB = ''; this.overviewError = null; this.loadingOverview = true;
    const revision = this.revision, network = this.network;
    this.overviewRead = this.api.getTemplateOverview$().pipe(timeout(15000)).subscribe({ next: res => {
      if (this.destroyed || revision !== this.revision || network !== this.network) { return; }
      this.loadingOverview = false;
      if (!validOverview(res, network)) { this.overviewError = 'Not available right now.'; this.cdr.markForCheck(); return; }
      this.overview = res; this.selectedTemplateA = res.latest_templates[0]?.template_id ?? ''; this.selectedTemplateB = res.latest_templates[1]?.template_id ?? ''; this.cdr.markForCheck();
    }, error: () => { if (this.destroyed || revision !== this.revision || network !== this.network) { return; } this.loadingOverview = false; this.overviewError = 'Not available right now.'; this.cdr.markForCheck(); } });
  }
  compareActiveTemplates(): void {
    if (this.destroyed || this.loadingDiff || !this.overview) { return; }
    this.invalidateDiff(); const revision = this.revision, network = this.network;
    const a = this.overview.latest_templates.find((t: any) => t.template_id === this.selectedTemplateA), b = this.overview.latest_templates.find((t: any) => t.template_id === this.selectedTemplateB);
    if (!a || !b || a.template_id === b.template_id) { this.diffError = 'Pick two different templates.'; return; }
    if (a.height !== b.height || a.prev_block_hash !== b.prev_block_hash) { this.diffError = 'These templates build on different blocks.'; return; }
    this.loadingDiff = true;
    this.diffRead = this.api.diffTemplates$(a.template_id, b.template_id).pipe(timeout(15000)).subscribe({ next: diff => {
      if (this.destroyed || revision !== this.revision || network !== this.network || a.template_id !== this.selectedTemplateA || b.template_id !== this.selectedTemplateB) { return; }
      this.loadingDiff = false;
      if (!validDiff(diff, a, b)) { this.diffError = 'Not available right now.'; this.cdr.markForCheck(); return; }
      this.diffMembershipPartial = a.tx_count > a.txids.length || b.tx_count > b.txids.length; this.activeDiff = diff; this.cdr.markForCheck();
    }, error: () => { if (this.destroyed || revision !== this.revision || network !== this.network) { return; } this.loadingDiff = false; this.diffError = 'Not available right now.'; this.cdr.markForCheck(); } });
  }
  ngOnDestroy(): void { this.destroyed = true; this.overviewRead?.unsubscribe(); this.networkRead?.unsubscribe(); this.invalidateDiff(); }
}

function integer(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function text(value: unknown, max = 256): value is string { return typeof value === 'string' && value.length > 0 && value.length <= max; }
function hash(value: unknown): boolean { return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value); }
const utc = observedUtc;
function ids(value: unknown): value is string[] { return Array.isArray(value) && value.length <= 5000 && value.every(hash) && new Set(value).size === value.length; }
function validOverview(value: any, network: string): boolean {
  if (value?.configured_network !== undefined && value.configured_network !== network || value?.current_observation_context != null && !validTemplateContext(value.current_observation_context,network)) { return false; }
  if (!value || !Array.isArray(value.sources) || value.sources.length > 2 || !integer(value.sources_count) || value.sources_count !== value.sources.length || !integer(value.candidate_templates_count) || value.candidate_templates_count > 200 || !Array.isArray(value.latest_templates) || value.latest_templates.length > 24 || value.latest_templates.length !== Math.min(24,value.candidate_templates_count)) { return false; }
  const sources = new Map<string, any>();
  for (const source of value.sources) {
    if (!source || !text(source.source_id) || sources.has(source.source_id) || !text(source.name) || !['core_gbt','mempool_projection'].includes(source.source_type) || !['active','degraded','offline','not_collected'].includes(source.status) || !(source.software_version === null || text(source.software_version)) || !(source.last_template_at === null || utc(source.last_template_at)) || !(source.last_error === null || text(source.last_error,4096))) { return false; }
    sources.set(source.source_id,source);
  }
  const seen = new Set<string>();
  return value.latest_templates.every((t: any) => {
    const source = sources.get(t?.source_id);
    if (!t || !source || !text(t.template_id,128) || seen.has(t.template_id) || t.source_type !== source.source_type || t.source_name !== source.name || !integer(t.height) || !hash(t.prev_block_hash) || !integer(t.tx_count) || !(t.total_weight === null || integer(t.total_weight)) || !integer(t.total_fees_sats) || !hash(t.fingerprint_hash) || !utc(t.observed_at_utc) || !ids(t.txids) || t.txids.length !== Math.min(5000,t.tx_count) || !(t.sigops_count === null || integer(t.sigops_count)) || !(t.coinbase_value_sats === null || integer(t.coinbase_value_sats))) { return false; }
    if (t.configured_network !== undefined && t.configured_network !== network || t.observation_context != null && (!validTemplateContext(t.observation_context,network) || t.observation_context.checkpoint.height + 1 !== t.height || t.observation_context.checkpoint.block_hash !== t.prev_block_hash || t.observation_context.provenance !== (t.source_type === 'core_gbt' ? 'bitcoin-core-gbt' : 'backend-mempool-projection') || Date.parse(t.observation_context.observed_at_utc) > Date.parse(t.observed_at_utc))) { return false; }
    if (t.weight_basis !== undefined && (t.source_type === 'core_gbt' ? t.weight_basis !== 'core-transaction-weights' || !integer(t.total_weight) || t.estimated_weight !== null : t.weight_basis !== 'vsize-derived-estimate' || t.total_weight !== null || !integer(t.estimated_weight))) { return false; }
    if (t.txids_returned_count !== undefined && t.txids_returned_count !== t.txids.length || t.txids_truncated !== undefined && t.txids_truncated !== (t.tx_count > t.txids.length)) { return false; }
    seen.add(t.template_id); return true;
  });
}
function validDiff(value: any, a: any, b: any): boolean {
  const ca = a.observation_context ?? null, cb = b.observation_context ?? null;
  const comparable = sameTemplateContext(ca,cb);
  const expectedContext = !ca || !cb ? 'unavailable' : comparable ? 'same-observed-context' : 'different-observed-context';
  const fullMembership = a.tx_count === a.txids.length && b.tx_count === b.txids.length;
  const setA = new Set<string>(a.txids), setB = new Set<string>(b.txids);
  const expectedAdded = b.txids.filter((id: string) => !setA.has(id)), expectedRemoved = a.txids.filter((id: string) => !setB.has(id));
  const expectedSimilarity = Number((a.txids.filter((id: string) => setB.has(id)).length / Math.max(1,a.txids.length,b.txids.length)).toFixed(4));
  const expectedFee = comparable ? b.total_fees_sats - a.total_fees_sats : null;
  const expectedWeight = comparable && a.total_weight !== null && b.total_weight !== null ? b.total_weight - a.total_weight : null;
  return !!value && value.template_a_id === a.template_id && value.template_b_id === b.template_id && value.height === a.height && typeof value.similarity_score === 'number' && Number.isFinite(value.similarity_score) && value.similarity_score >= 0 && value.similarity_score <= 1 && (!fullMembership || value.similarity_score === expectedSimilarity) && ids(value.added_to_b) && ids(value.removed_from_b) && integer(value.reordered_count) && value.reordered_count <= Math.min(a.tx_count,b.tx_count) &&
    (!fullMembership || JSON.stringify(value.added_to_b) === JSON.stringify(expectedAdded) && JSON.stringify(value.removed_from_b) === JSON.stringify(expectedRemoved)) && value.comparison_context === expectedContext && capturedTemplateContext(value.observation_context_a,ca) && capturedTemplateContext(value.observation_context_b,cb) &&
    value.fee_delta_sats === expectedFee && value.weight_delta === expectedWeight && text(value.explanation,4096);
}
