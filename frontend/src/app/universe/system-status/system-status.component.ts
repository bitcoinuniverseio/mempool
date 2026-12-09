import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { healthServiceSummary, nodeHealthLabel } from '../multichain-explorer/chain-health';

@Component({
  selector: 'app-system-status',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../product-page.scss'],
  styles: [`
    .status-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; margin: 1rem 0; }
    .status-card { padding: 1rem; border: 1px solid var(--u-border); border-radius: var(--u-radius-md); background: var(--u-surface-raised); }
    .status-card h3 { font-size: var(--u-text-base); margin-bottom: 0.5rem; }
    .pill { display: inline-block; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: var(--u-text-xs); font-weight: var(--u-weight-medium); border: 1px solid var(--u-border); }
    .pill-ready { background: var(--u-state-proven-surface); color: var(--u-state-proven); border-color: var(--u-state-proven-border); }
    .pill-degraded { background: var(--u-state-partial-surface); color: var(--u-state-partial); border-color: var(--u-state-partial-border); }
    .pill-unavailable { background: var(--u-state-unavailable-surface); color: var(--u-state-unavailable); border-color: var(--u-state-unavailable-border); }
    .source-table-wrap { max-width: 100%; overflow-x: auto; }
    .source-table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: var(--u-text-sm); }
    .source-table th, .source-table td { text-align: left; padding: 0.55rem 0.65rem; border-bottom: 1px solid var(--u-divider); }
  `],
  template: `
    <div class="container-xl product-page">
      <header class="page-head">
        <h1>System status</h1>
        <p class="summary">
          Live health across Bitcoin, Dogecoin, and Zcash nodes, Bitcoin backend features, and first-party protocol authorities.
        </p>
        <div class="d-flex flex-wrap gap-2 mt-2 align-items-center">
          <button type="button" class="btn btn-sm btn-primary" (click)="refresh()" [disabled]="loading">
            {{ loading ? 'Refreshing...' : 'Refresh status' }}
          </button>
          <a class="btn btn-sm btn-outline-secondary" [routerLink]="'/source' | relativeUrl">Build &amp; source identity</a>
          <a class="btn btn-sm btn-outline-secondary" [routerLink]="'/agents' | relativeUrl">Agent discovery</a>
        </div>
        <p class="small text-muted mt-2 mb-0" *ngIf="checkedAt">Last checked: {{ checkedAt }}</p>
      </header>

      <section class="panel" *ngIf="loading && !checkedAt" role="status">
        Loading live status from first-party authorities...
      </section>

      <section class="panel">
        <h2>Chain readiness</h2>
        <div class="status-grid">
          <article class="status-card" *ngFor="let chain of chains">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h3 class="mb-0">{{ chain.chain | titlecase }} ({{ chain.network }})</h3>
              <span class="pill" [ngClass]="chainBadgeClass(chain)">
                {{ chainBadgeLabel(chain) }}
              </span>
            </div>
            <p class="mono small mb-1" *ngIf="chain.tip?.heightAtomic">Tip: block {{ chain.tip.heightAtomic }}</p>
            <p class="small mb-1">Node: {{ chainNodeLabel(chain) }} · Services: {{ chainServiceLabel(chain) }}</p>
            <p class="small mb-1" *ngIf="chain.health">
              Read paths: confirmed {{ chain.health.confirmed?.availability || 'unknown' }}, address {{ chain.health.address?.availability || 'unknown' }}, mempool {{ chain.health.mempool?.state || 'unknown' }}
            </p>
            <p class="small mb-1" *ngIf="!chain.health && chain.coverage">
              History: confirmed {{ chain.coverage.confirmedHistory || 'unknown' }}, address {{ chain.coverage.addressHistory || 'unknown' }}, protocols {{ chain.coverage.protocolHistory || 'unknown' }}
            </p>
            <p class="small text-muted mb-0" *ngIf="chain.degradedReasons?.length">
              Notes: {{ chain.degradedReasons.slice(0, 4).join(', ') }}
            </p>
          </article>
          <article class="status-card" *ngIf="!loading && !chains.length">
            <h3>Chain capability endpoint</h3>
            <p class="small text-muted mb-0">Could not reach <code>/api/v1/chains</code> right now.</p>
          </article>
        </div>
      </section>

      <section class="panel" *ngIf="capabilities">
        <h2>Bitcoin explorer services</h2>
        <div class="status-grid">
          <article class="status-card" *ngFor="let item of capabilityEntries">
            <div class="d-flex justify-content-between align-items-center mb-2">
              <h3 class="mb-0">{{ item.label }}</h3>
              <span class="pill" [ngClass]="item.state === 'ready' ? 'pill-ready' : (item.state === 'syncing' || item.state === 'degraded' ? 'pill-degraded' : 'pill-unavailable')">
                {{ item.state }}
              </span>
            </div>
            <p class="small mb-1" *ngIf="item.detail">{{ item.detail }}</p>
            <p class="small text-muted mb-0" *ngIf="item.updated">Updated: {{ item.updated }}</p>
          </article>
        </div>
      </section>

      <section class="panel">
        <h2>Protocol authorities ({{ readySourceCount }} of {{ sources.length }} ready)</h2>
        <div class="source-table-wrap" tabindex="0" role="region" aria-label="Protocol authorities status" data-scroll-region="true">
          <table class="source-table">
            <thead>
              <tr>
                <th>Authority</th>
                <th>Chain</th>
                <th>Protocols</th>
                <th>Status</th>
                <th>Checkpoint</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let src of sources">
                <td class="mono">{{ src.authorityId }}</td>
                <td>{{ src.chain }}</td>
                <td>{{ (src.protocols || []).join(', ') }}</td>
                <td>
                  <span class="pill" [ngClass]="src.ready ? 'pill-ready' : (src.status === 'stale' || src.status === 'degraded' ? 'pill-degraded' : 'pill-unavailable')">
                    {{ src.status || (src.ready ? 'ready' : 'unavailable') }}
                  </span>
                </td>
                <td class="mono">{{ src.checkpoint?.heightAtomic || 'none' }}</td>
              </tr>
              <tr *ngIf="!loading && !sources.length">
                <td colspan="5" class="text-muted">Protocol authority status could not be loaded.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <h2>Optional observatories</h2>
        <p class="small text-muted mb-2">
          Experimental or separately hosted observatories stay accessible by direct URL while their backing watchers are provisioned:
        </p>
        <div class="d-flex flex-wrap gap-2">
          <a class="btn btn-sm btn-outline-secondary" [routerLink]="'/network/propagation' | relativeUrl">Network Observatory</a>
          <a class="btn btn-sm btn-outline-secondary" [routerLink]="'/l2' | relativeUrl">L2 Labs Observatory</a>
          <a class="btn btn-sm btn-outline-secondary" [routerLink]="'/rbf' | relativeUrl">RBF Replacements</a>
        </div>
      </section>
    </div>
  `,
})
export class SystemStatusComponent implements OnInit, OnDestroy {
  loading = true;
  checkedAt: string | null = null;
  chains: any[] = [];
  sources: any[] = [];
  capabilities: any = null;
  capabilityEntries: Array<{ label: string; state: string; detail: string | null; updated: string | null }> = [];
  private subs: Subscription[] = [];
  private pendingProbes = 0;

  get readySourceCount(): number {
    return this.sources.filter((s) => s?.ready).length;
  }

  chainNodeLabel(chain: any): string {
    return nodeHealthLabel(chain);
  }

  chainServiceLabel(chain: any): string {
    return healthServiceSummary(chain);
  }

  chainBadgeClass(chain: any): string {
    const node = nodeHealthLabel(chain);
    const allHealthy = chain?.ready === true
      && chain?.health?.summary?.servicesReady === true
      && chain?.health?.address?.availability === 'ready'
      && chain?.health?.confirmed?.availability === 'ready'
      && node === 'Synced';
    if (allHealthy) return 'pill-ready';
    if (node === 'Synced' || node === 'Syncing') return 'pill-degraded';
    return 'pill-unavailable';
  }

  chainBadgeLabel(chain: any): string {
    const cls = this.chainBadgeClass(chain);
    if (cls === 'pill-ready') return 'Ready';
    if (cls === 'pill-degraded') return 'Node synced, services degraded';
    return 'Unavailable';
  }

  constructor(
    @Inject(HttpClient) private http: HttpClient,
    @Inject(SeoService) private seo: SeoService,
    @Inject(StateService) public stateService: StateService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
  ) {
    this.seo.setTitle('System status | Universe Explorer');
  }

  ngOnInit(): void {
    this.refresh();
  }

  private clearSubs(): void {
    for (const s of this.subs) s.unsubscribe();
    this.subs = [];
  }

  private markProbeDone(): void {
    this.pendingProbes = Math.max(0, this.pendingProbes - 1);
    this.checkedAt = new Date().toLocaleTimeString();
    if (this.pendingProbes === 0) {
      this.loading = false;
    }
    this.cdr.markForCheck();
  }

  refresh(): void {
    this.clearSubs();
    this.loading = true;
    this.pendingProbes = 3;
    this.cdr.markForCheck();

    this.subs.push(
      this.http.get<any[]>('/api/v1/chains').pipe(timeout({ first: 8000 }), catchError(() => of([]))).subscribe((chains) => {
        this.chains = Array.isArray(chains) ? chains : [];
        this.markProbeDone();
      }),
      this.http.get<any>('/api/v1/universe/sources').pipe(timeout({ first: 8000 }), catchError(() => of({ sources: [] }))).subscribe((sources) => {
        this.sources = Array.isArray(sources?.sources) ? sources.sources : [];
        this.markProbeDone();
      }),
      this.http.get<any>('/api/v1/capabilities').pipe(timeout({ first: 8000 }), catchError(() => of(null))).subscribe((capabilities) => {
        this.capabilities = capabilities;
        this.capabilityEntries = this.buildCapabilityEntries(capabilities);
        this.markProbeDone();
      }),
    );
  }

  private buildCapabilityEntries(cap: any): Array<{ label: string; state: string; detail: string | null; updated: string | null }> {
    if (!cap?.features) return [];
    const labels: Record<string, string> = {
      statistics: 'Mempool statistics',
      mining: 'Mining & block index',
      addressLookup: 'Bitcoin address index',
      lightning: 'Lightning Network',
      mempoolIntelligence: 'Mempool intelligence',
      prices: 'Fiat price feed',
      audit: 'Block template audit',
      rbf: 'RBF replacement history',
      pqsb: 'Espresso PQSB-SegWit feed',
    };
    const humanize = (key: string) =>
      key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    return Object.entries(cap.features).map(([key, feat]: [string, any]) => ({
      label: labels[key] || humanize(key),
      state: feat?.state || 'unknown',
      detail: feat?.degradedReason || (feat?.indexedTip != null ? `Indexed to block ${feat.indexedTip}` : null),
      updated: feat?.lastSuccessfulUpdate || cap?.generatedAt || null,
    }));
  }

  ngOnDestroy(): void {
    this.clearSubs();
  }
}
