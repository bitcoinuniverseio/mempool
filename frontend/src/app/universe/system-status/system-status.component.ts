import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { SeoService } from '@app/services/seo.service';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { nodeHealthLabel } from '../multichain-explorer/chain-health';

@Component({
  selector: 'app-system-status',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../product-page.scss'],
  styles: [`
    .overall { display: flex; align-items: center; gap: 14px; padding: 18px 20px; border-radius: var(--u-radius-lg); border: 1px solid var(--u-border); background: var(--u-surface-raised); margin: 0 0 1.25rem; }
    .overall strong { font-size: 1.15rem; display: block; }
    .overall small { color: var(--u-text-muted); }
    .overall .grow { flex: 1 1 auto; min-width: 0; }
    .icon-btn { width: 44px; height: 44px; border-radius: 12px; border: 1px solid var(--u-border); background: transparent; color: var(--u-text-primary); display: inline-grid; place-items: center; flex: none; }
    .icon-btn:hover { border-color: var(--u-brand); color: var(--u-brand); }
    .icon-btn.spin svg { animation: st-spin 0.9s linear infinite; }
    @keyframes st-spin { to { transform: rotate(360deg); } }
    .big-dot { width: 14px; height: 14px; border-radius: 50%; flex: none; }
    .dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex: none; }
    .ok { background: var(--u-state-proven); }
    .warn { background: var(--u-state-partial); }
    .bad { background: var(--u-state-unavailable); }
    .idle { background: var(--u-text-muted); }
    .big-dot.ok { box-shadow: 0 0 0 0 color-mix(in srgb, var(--u-state-proven) 50%, transparent); animation: st-pulse 2.2s ease-out infinite; }
    @keyframes st-pulse { 80%, 100% { box-shadow: 0 0 0 9px transparent; } }
    .status-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; margin: 0.75rem 0 0; }
    .chain-card { padding: 16px; border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); background: var(--u-surface-raised); display: grid; gap: 12px; }
    .chain-head { display: flex; align-items: center; gap: 10px; }
    .chain-head img { width: 32px; height: 32px; border-radius: 50%; }
    .chain-head h3 { font-size: 1rem; margin: 0; flex: 1 1 auto; }
    .word { display: inline-flex; align-items: center; gap: 6px; font-size: 0.85rem; font-weight: 600; white-space: nowrap; }
    .tip { font-variant-numeric: tabular-nums; color: var(--u-text-secondary); font-size: 0.9rem; margin: 0; }
    .tip a { color: inherit; }
    .checks { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .checks li { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: var(--u-surface-inset); font-size: 0.8rem; color: var(--u-text-secondary); }
    .rows { list-style: none; margin: 0.75rem 0 0; padding: 0; border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); overflow: hidden; background: var(--u-surface-raised); }
    .rows li { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-top: 1px solid var(--u-divider); min-height: 48px; }
    .rows li:first-child { border-top: 0; }
    .rows .name { flex: 1 1 auto; min-width: 0; }
    .meter { height: 8px; border-radius: 999px; background: var(--u-surface-inset); overflow: hidden; margin: 0.75rem 0 0.5rem; }
    .meter > div { height: 100%; background: var(--u-state-proven); border-radius: 999px; transition: width 0.4s ease; }
    details.more { margin-top: 0.5rem; }
    details.more summary { cursor: pointer; color: var(--u-brand); font-weight: 600; min-height: 44px; display: flex; align-items: center; }
    .source-table-wrap { max-width: 100%; overflow-x: auto; }
    .source-table { width: 100%; border-collapse: collapse; font-size: var(--u-text-sm); }
    .source-table th, .source-table td { text-align: left; padding: 0.55rem 0.65rem; border-bottom: 1px solid var(--u-divider); }
    .tools { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 0.75rem; }
    .tools a { min-height: 44px; display: inline-flex; align-items: center; padding: 0 16px; border-radius: 999px; border: 1px solid var(--u-border); color: var(--u-text-primary); text-decoration: none; }
    .tools a:hover { border-color: var(--u-brand); color: var(--u-brand); }
    .skeleton { height: 120px; border-radius: var(--u-radius-lg); background: var(--u-surface-inset); animation: st-shimmer 1.4s ease-in-out infinite; }
    @keyframes st-shimmer { 50% { opacity: 0.5; } }
    @media (prefers-reduced-motion: reduce) { .big-dot.ok, .icon-btn.spin svg, .skeleton { animation: none; } .meter > div { transition: none; } }
  `],
  template: `
    <div class="container-xl product-page">
      <header class="page-head">
        <h1 i18n="@@mempool.status.status">Status</h1>
      </header>

      <section class="overall" role="status" aria-live="polite">
        <span class="big-dot" [ngClass]="overallTone"></span>
        <div class="grow">
          <strong>{{ overallLabel }}</strong>
          <small *ngIf="checkedAt" i18n="@@mempool.status.checked">Checked {{ checkedAt }}</small>
        </div>
        <button type="button" class="icon-btn" [class.spin]="loading" (click)="refresh()" [disabled]="loading" i18n-aria-label="@@mempool.status.check-again" aria-label="Check again" i18n-title="@@mempool.status.check-again" title="Check again">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>
        </button>
      </section>

      <section class="panel">
        <h2 i18n="@@mempool.status.chains">Chains</h2>
        <div class="status-grid">
          <ng-container *ngIf="loading && !chains.length">
            <div class="skeleton" *ngFor="let i of [1, 2, 3]"></div>
          </ng-container>
          <article class="chain-card" *ngFor="let chain of chains">
            <div class="chain-head">
              <img [src]="chainLogo(chain)" alt="" width="32" height="32">
              <h3>{{ chain.chain | titlecase }}</h3>
              <span class="word"><span class="dot" [ngClass]="chainTone(chain)"></span>{{ toneWord(chainTone(chain)) }}</span>
            </div>
            <p class="tip" *ngIf="chain.tip?.heightAtomic" i18n="@@mempool.status.latest">Latest block <a [routerLink]="chainBlockLink(chain)">{{ chain.tip.heightAtomic | number }}</a></p>
            <ul class="checks" i18n-aria-label="@@mempool.status.parts" aria-label="Parts">
              <li *ngFor="let part of chainParts(chain)"><span class="dot" [ngClass]="part.tone"></span>{{ part.label }}</li>
            </ul>
          </article>
          <article class="chain-card" *ngIf="!loading && !chains.length">
            <div class="chain-head"><h3 i18n="@@mempool.status.chains">Chains</h3><span class="word"><span class="dot idle"></span><span i18n="@@mempool.status.no-answer">No answer</span></span></div>
            <p class="tip" i18n="@@mempool.status.no-chains">We could not check the chains just now. Try again in a moment.</p>
          </article>
        </div>
      </section>

      <section class="panel" *ngIf="capabilityEntries.length">
        <h2 i18n="@@mempool.status.features">Bitcoin features</h2>
        <ul class="rows">
          <li *ngFor="let item of capabilityEntries">
            <span class="dot" [ngClass]="stateTone(item.state)"></span>
            <span class="name">{{ item.label }}</span>
            <span class="word">{{ toneWord(stateTone(item.state), item.state) }}</span>
          </li>
        </ul>
      </section>

      <section class="panel" *ngIf="sources.length">
        <h2 i18n="@@mempool.status.indexers">Protocol indexers</h2>
        <p class="tip" i18n="@@mempool.status.count">{{ readySourceCount }} of {{ sources.length }} indexers up to date</p>
        <div class="meter" role="progressbar" i18n-aria-label="@@mempool.status.indexers-ready" aria-label="Protocol indexers up to date" [attr.aria-valuenow]="readySourceCount" aria-valuemin="0" [attr.aria-valuemax]="sources.length">
          <div [style.width.%]="sources.length ? (100 * readySourceCount / sources.length) : 0"></div>
        </div>
        <details class="more">
          <summary i18n="@@mempool.status.show">Show each indexer</summary>
          <div class="source-table-wrap" tabindex="0" role="region" i18n-aria-label="@@mempool.status.protocol-status" aria-label="Protocol status" data-scroll-region="true">
            <table class="source-table">
              <thead>
                <tr><th i18n="@@mempool.status.protocols">Protocols</th><th i18n="@@mempool.status.chain">Chain</th><th i18n="@@mempool.status.status">Status</th><th i18n="@@mempool.status.up-to">Up to block</th></tr>
              </thead>
              <tbody>
                <tr *ngFor="let src of sources">
                  <td>{{ (src.protocols || []).join(', ') || src.authorityId }}</td>
                  <td>{{ src.chain | titlecase }}</td>
                  <td><span class="word"><span class="dot" [ngClass]="src.ready ? 'ok' : stateTone(src.status)"></span>{{ src.ready ? w.working : toneWord(stateTone(src.status), src.status) }}</span></td>
                  <td class="mono">{{ src.checkpoint?.heightAtomic ? (src.checkpoint.heightAtomic | number) : '-' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section class="panel">
        <h2 i18n="@@mempool.status.more">More tools</h2>
        <div class="tools">
          <a [routerLink]="'/network/propagation' | relativeUrl" i18n="@@mempool.status.network">Network</a>
          <a [routerLink]="'/rbf' | relativeUrl" i18n="@@mempool.status.replacements">Replacements</a>
          <a [routerLink]="'/source' | relativeUrl" i18n="@@mempool.status.source">Source code</a>
          <a [routerLink]="'/agents' | relativeUrl" i18n="@@mempool.status.agents">Agents</a>
        </div>
      </section>
    </div>
  `,
})
export class SystemStatusComponent implements OnInit, OnDestroy {
  readonly w = {
    working: $localize`:@@mempool.status.working:Working`,
  };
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

  get overallTone(): string {
    if (!this.chains.length) { return 'idle'; }
    const tones = this.chains.map((c) => this.chainTone(c));
    if (tones.every((t) => t === 'ok')) { return 'ok'; }
    if (tones.every((t) => t === 'idle')) { return 'idle'; }
    if (tones.some((t) => t === 'bad')) { return tones.every((t) => t === 'bad') ? 'bad' : 'warn'; }
    return 'warn';
  }

  get overallLabel(): string {
    if (this.loading && !this.chains.length) { return $localize`:@@mempool.status.checking:Checking...`; }
    switch (this.overallTone) {
      case 'ok': return $localize`:@@mempool.status.all-ok:Everything is working`;
      case 'warn': return $localize`:@@mempool.status.some:Working, some features are catching up`;
      case 'idle': return $localize`:@@mempool.status.unchecked:We could not check just now`;
      default: return $localize`:@@mempool.status.trouble:Having trouble right now`;
    }
  }

  /** The chain itself: green when every part answers, amber when the node is up but a part is not, red only when the node is reported down. */
  chainTone(chain: any): string {
    const node = nodeHealthLabel(chain);
    const allHealthy = chain?.ready === true
      && chain?.health?.summary?.servicesReady === true
      && chain?.health?.address?.availability === 'ready'
      && chain?.health?.confirmed?.availability === 'ready'
      && node === 'Synced';
    if (allHealthy) { return 'ok'; }
    if (node === 'Synced' || node === 'Syncing') { return 'warn'; }
    // A missing or outdated reading is not an outage.
    return node === 'Node unavailable' ? 'bad' : 'idle';
  }

  chainParts(chain: any): Array<{ label: string; tone: string }> {
    const h = chain?.health;
    const c = chain?.coverage;
    return [
      { label: $localize`:@@mempool.status.blocks:Blocks`, tone: this.stateTone(h?.confirmed?.availability ?? c?.confirmedHistory) },
      { label: $localize`:@@mempool.status.addresses:Addresses`, tone: this.stateTone(h?.address?.availability ?? c?.addressHistory) },
      { label: $localize`:@@mempool.status.mempool:Mempool`, tone: this.stateTone(h?.mempool?.state) },
    ];
  }

  chainLogo(chain: any): string {
    const id = String(chain?.chain || 'bitcoin');
    return id === 'bitcoin' ? '/resources/universe/chains/bitcoin.svg' : `/resources/universe/chains/${id}.png`;
  }

  chainBlockLink(chain: any): string[] {
    const id = String(chain?.chain || 'bitcoin');
    const height = String(chain?.tip?.heightAtomic ?? '');
    return id === 'bitcoin' ? ['/block', height] : [`/${id}`, 'block', height];
  }

  stateTone(state: unknown): string {
    const s = String(state ?? '').toLowerCase();
    if (s === 'ready' || s === 'complete' || s === 'ok') { return 'ok'; }
    if (s === 'syncing' || s === 'degraded' || s === 'stale' || s === 'partial' || s === 'pending') { return 'warn'; }
    if (!s || s === 'unknown') { return 'idle'; }
    return 'bad';
  }

  toneWord(tone: string, state?: string): string {
    if (state === 'syncing' || state === 'pending') { return $localize`:@@mempool.status.catching-up:Catching up`; }
    switch (tone) {
      case 'ok': return $localize`:@@mempool.status.working:Working`;
      case 'warn': return $localize`:@@mempool.status.partly:Partly working`;
      case 'idle': return $localize`:@@mempool.status.unknown:Unknown`;
      default: return $localize`:@@mempool.status.down:Down`;
    }
  }

  constructor(
    @Inject(HttpClient) private http: HttpClient,
    @Inject(SeoService) private seo: SeoService,
    @Inject(StateService) public stateService: StateService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
  ) {
    this.seo.setTitle('Status | Universe Explorer');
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
      statistics: $localize`:@@mempool.status.charts:Mempool charts`,
      mining: $localize`:@@mempool.status.mining:Mining`,
      addressLookup: $localize`:@@mempool.status.lookup:Address lookup`,
      lightning: $localize`:@@mempool.status.lightning:Lightning Network`,
      mempoolIntelligence: $localize`:@@mempool.status.insights:Mempool insights`,
      prices: $localize`:@@mempool.status.prices:Prices`,
      audit: $localize`:@@mempool.status.audit:Block audit`,
      rbf: $localize`:@@mempool.status.replacements:Replacements`,
      pqsb: $localize`:@@mempool.status.pqsb:Espresso PQSB-SegWit feed`,
    };
    const humanize = (key: string) =>
      key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    // A feature this site does not offer is not an outage, so it is left out.
    return Object.entries(cap.features).filter(([, feat]: [string, any]) => feat?.state !== 'disabled').map(([key, feat]: [string, any]) => ({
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
