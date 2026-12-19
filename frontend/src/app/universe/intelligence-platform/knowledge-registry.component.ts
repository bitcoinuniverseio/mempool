import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, distinctUntilChanged, map, startWith, timeout } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';
import { StateService } from '@app/services/state.service';
import { checkedKnowledgeAudit, checkedKnowledgeLabels, KnowledgeAudit, KnowledgeLabel } from './knowledge-evidence';

@Component({
  selector: 'app-knowledge-registry',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl">
      <header class="page-header">
        <div class="title-row">
          <h1>Labels</h1>
          <span class="badge badge-success" *ngIf="labels.length > 0">
            {{ verifiedCount }} verified
          </span>
        </div>
        <p class="subtitle">
          Known names for addresses, with sources.
        </p>
      </header>

      <p *ngIf="loading || auditLoading" role="status">Loading…</p>
      <p *ngIf="loadError || auditError" class="text-muted" role="alert">Not available right now.</p>
      <button *ngIf="loadError || auditError" type="button" class="btn btn-outline-primary mb-3" (click)="reload()">Try again</button>

      <!-- Labels Grid -->
      <section class="card mb-4" *ngIf="!loadError">
        <div class="card-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <h4 class="mb-0">Labels <span class="text-muted small fw-normal" *ngIf="labels.length">{{ filteredLabels.length | number }} of {{ labels.length | number }}</span></h4>
          <div class="d-flex gap-2 align-items-center">
            <input
              type="text"
              class="form-control form-control-sm"
              placeholder="Filter"
              [(ngModel)]="searchFilter"
              aria-label="Filter labels"
            />
          </div>
        </div>

        <div *ngIf="!loading && filteredLabels.length === 0 && !loadError" class="p-4 text-center text-muted">
          No matches.
        </div>

        <div class="table-responsive" *ngIf="filteredLabels.length > 0" tabindex="0" role="region" aria-label="Labels, scroll horizontally" i18n-aria-label>
          <table class="table table-hover mb-0">
            <thead>
              <tr>
                <th>Name</th>
                <th class="col-type">Type</th>
                <th>Confidence</th>
                <th class="col-source">Source</th>
                <th><span class="visually-hidden">Action</span></th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let label of filteredLabels | slice:0:visibleCount">
                <td>
                  <div class="label-name">
                    <img *ngIf="poolLogo(label) as logo" class="label-logo" [src]="logo" alt="" width="24" height="24" loading="lazy" (error)="onLogoError($event)" />
                    <span class="fw-semibold">{{ label.name }}</span>
                    <span *ngIf="label.status !== 'verified'" class="label-status">{{ label.status | titlecase }}</span>
                  </div>
                  <div *ngIf="!isInternalId(label.entity_id)" class="font-monospace small text-muted text-break">{{ label.entity_id }}</div>
                  <div class="label-type-sub small text-muted">{{ humanise(label.category) }}</div>
                </td>
                <td class="col-type"><span class="label-chip">{{ humanise(label.category) }}</span></td>
                <td>
                  <div class="label-confidence" [attr.aria-label]="'Confidence ' + (label.confidence_score * 100).toFixed(0) + '%'">
                    <span class="meter"><span [style.width.%]="label.confidence_score * 100"></span></span>
                    <span class="small">{{ (label.confidence_score * 100).toFixed(0) }}%</span>
                  </div>
                </td>
                <td class="small col-source">
                  <span *ngIf="label.evidence?.length > 0">{{ humanise(label.evidence[0].evidence_type) }}</span>
                  <span *ngIf="!label.evidence || label.evidence.length === 0" class="text-muted">None</span>
                </td>
                <td class="text-end">
                  <button
                    type="button"
                    class="btn btn-sm btn-outline-primary"
                    (click)="selectedEvidence = label"
                  >
                    Sources
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="p-2 text-center" *ngIf="filteredLabels.length > visibleCount">
          <button type="button" class="btn btn-sm btn-outline-secondary" (click)="showMore()">Show more ({{ filteredLabels.length - visibleCount | number }} left)</button>
        </div>
      </section>

      <!-- Evidence Detail Drawer / Section -->
      <section class="card mb-4 border-info" *ngIf="selectedEvidence">
        <div class="card-header d-flex justify-content-between align-items-center">
          <h5 class="mb-0">Sources for {{ selectedEvidence.name }}</h5>
          <button type="button" class="btn btn-sm btn-outline-secondary" (click)="selectedEvidence = null">
            Close
          </button>
        </div>
        <div class="card-body">
          <div *ngFor="let ev of selectedEvidence.evidence" class="p-3 rounded bg-dark-subtle mb-2">
            <div class="d-flex justify-content-between align-items-center mb-1">
              <strong>{{ humanise(ev.evidence_type) }}</strong>
            </div>
            <p class="small mb-1">{{ ev.description }}</p>
            <div class="small">
              <a *ngIf="referenceHref(ev.reference_uri) as href; else plainReference" [href]="href" target="_blank" rel="noopener noreferrer" class="text-break">{{ ev.reference_uri }}</a>
              <ng-template #plainReference><code class="text-break">{{ ev.reference_uri || 'No public link.' }}</code></ng-template>
            </div>
          </div>
        </div>
      </section>

      <!-- Public Audit Trail -->
      <section class="card mb-4" *ngIf="auditLog.length > 0">
        <div class="card-header">
          <h4 class="mb-0">Change history</h4>
        </div>
        <div class="table-responsive" tabindex="0" role="region" aria-label="Change history, scroll horizontally" i18n-aria-label>
          <table class="table table-sm table-hover mb-0">
            <thead>
              <tr>
                <th>Action</th>
                <th>By</th>
                <th>Summary</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let a of auditLog">
                <td><span class="badge badge-secondary text-uppercase">{{ a.action }}</span></td>
                <td class="font-monospace small text-break">{{ a.actor_id }}</td>
                <td class="small">{{ a.evidence_summary }}</td>
                <td class="small text-muted">{{ a.timestamp_utc | date:'short' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
  styles: [`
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
    .badge-warning { background-color: var(--warning, #ffc107); color: #000; }
    .badge-secondary { background-color: var(--secondary, #6c757d); color: #fff; }
    .label-name { display: flex; align-items: center; gap: var(--u-space-2); }
    .label-logo { width: 24px; height: 24px; border-radius: 50%; flex: none; object-fit: contain; }
    .label-status { font-size: var(--u-text-xs); color: var(--u-state-partial); font-weight: 600; }
    .label-chip {
      display: inline-block; padding: 0.2rem 0.6rem; border-radius: 999px;
      background: var(--u-surface-inset); color: var(--u-text-secondary);
      font-size: var(--u-text-xs); font-weight: 600; white-space: nowrap;
    }
    .label-confidence { display: flex; align-items: center; gap: var(--u-space-2); min-width: 7rem; }
    .meter { flex: 1; height: 6px; border-radius: 999px; background: var(--u-surface-inset); overflow: hidden; max-width: 5rem; }
    .label-type-sub { display: none; }
    @media (max-width: 575.98px) {
      .col-type, .col-source { display: none; }
      .label-type-sub { display: block; }
      .label-confidence { min-width: 0; }
      .meter { display: none; }
    }
    .meter > span { display: block; height: 100%; background: var(--u-state-proven); border-radius: inherit; }
  `],
})
export class KnowledgeRegistryComponent implements OnInit, OnDestroy {
  labels: KnowledgeLabel[] = [];
  auditLog: KnowledgeAudit[] = [];
  searchFilter = '';
  selectedEvidence: KnowledgeLabel | null = null;
  loading = false;
  loadError: string | null = null;
  auditError: string | null = null;
  auditLoading = false;

  private subs: Subscription[] = [];
  private contextSubscription?: Subscription;
  private revision = 0;
  private destroyed = false;

  visibleCount = 50;

  showMore(): void { this.visibleCount += 100; }

  get verifiedCount(): number {
    return this.labels.filter((l) => l.status === 'verified').length;
  }

  get filteredLabels(): KnowledgeLabel[] {
    const q = this.searchFilter.trim().toLowerCase();
    if (!q) return this.labels;
    return this.labels.filter(
      (l) =>
        (l.name && l.name.toLowerCase().includes(q)) ||
        (l.entity_id && l.entity_id.toLowerCase().includes(q)) ||
        (l.category && l.category.toLowerCase().includes(q))
    );
  }

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    private state: StateService
  ) {}

  ngOnInit(): void {
    this.contextSubscription = this.state.networkChanged$.pipe(map(() => this.selectedNetwork()), startWith(this.selectedNetwork()), distinctUntilChanged()).subscribe(() => this.reload());
  }

  private selectedNetwork(): string { return this.state.network || this.state.env.ROOT_NETWORK || 'mainnet'; }

  /** "mining_pool" and "MINING_POOL" read as "Mining pool". */
  humanise(value: string | null | undefined): string {
    const text = String(value || '').replace(/[_-]+/g, ' ').trim().toLowerCase();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  /** Internal registry ids such as "pool-12" mean nothing to a reader. */
  isInternalId(id: string | null | undefined): boolean {
    return !id || /^pool-[\w-]+$/i.test(id);
  }

  /** The pool's own mark, by the same slug the mining pages use. */
  poolLogo(label: KnowledgeLabel): string | null {
    if (String(label.category || '').toLowerCase() !== 'mining_pool') { return null; }
    const slug = String(label.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return slug ? `/resources/mining-pools/${slug}.svg` : null;
  }

  onLogoError(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.src.endsWith('/default.svg')) { img.src = '/resources/mining-pools/default.svg'; }
  }

  referenceHref(value: string): string | null {
    try { const url=new URL(value);return ['https:','http:'].includes(url.protocol) ? url.href : null; } catch { return null; }
  }

  reload(): void {
    if (this.destroyed) { return; }
    this.subs.forEach(sub => sub.unsubscribe());this.subs=[];
    const revision=++this.revision, network=this.selectedNetwork();
    const current=(): boolean => !this.destroyed && revision===this.revision && network===this.selectedNetwork();
    this.labels=[];this.auditLog=[];this.selectedEvidence=null;this.visibleCount=50;
    this.loadError=null;this.auditError=null;
    this.loading = true;
    this.auditLoading = true;
    this.subs.push(
      this.api.getKnowledgeLabels$().pipe(timeout({first:10000})).subscribe({
        next: (res) => {
          if (!current()) { return; }
          try { this.labels=checkedKnowledgeLabels(res,network); }
          catch { this.labels=[];this.selectedEvidence=null;this.loadError='The selected network returned malformed or mismatched knowledge evidence.'; }
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (!current()) { return; }
          this.labels=[];this.selectedEvidence=null;
          this.loadError = 'The selected network knowledge labels are unavailable.';
          this.loading = false;
          this.cdr.markForCheck();
        },
      })
    );

    this.subs.push(
      this.api.getKnowledgeAuditLog$().pipe(timeout({first:10000})).subscribe({
        next: (res) => {
          if (!current()) { return; }
          try { this.auditLog=checkedKnowledgeAudit(res,network); }
          catch { this.auditLog=[];this.auditError='The selected network returned malformed or mismatched audit evidence.'; }
          this.auditLoading=false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (!current()) { return; }
          this.auditLog=[];this.auditError='The selected network audit trail is unavailable.';
          this.auditLoading=false;
          this.cdr.markForCheck();
        },
      })
    );
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.destroyed=true;++this.revision;this.contextSubscription?.unsubscribe();
    for (const sub of this.subs) {
      sub.unsubscribe();
    }
    this.subs=[];this.labels=[];this.auditLog=[];this.selectedEvidence=null;this.loading=false;this.auditLoading=false;
  }
}
