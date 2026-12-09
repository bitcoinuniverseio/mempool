import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { forkJoin, of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { SeoService } from '@app/services/seo.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

@Component({
  selector: 'app-agents-hub',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../product-page.scss'],
  styles: [`
    .agents-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; margin: 1rem 0; }
    .agent-card { padding: 1rem; border: 1px solid var(--u-border); border-radius: var(--u-radius-md); background: var(--u-surface-raised); }
    .agent-card h3 { font-size: var(--u-text-base); margin-bottom: 0.4rem; }
    .agent-code {
      background: var(--u-surface-inset);
      color: var(--u-text-primary);
      border: 1px solid var(--u-border);
      border-radius: var(--u-radius-sm);
      padding: 0.75rem;
      font-size: var(--u-text-xs);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 0.5rem 0;
    }
    .agent-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; align-items: center; }
    .status-pill { display: inline-block; padding: 0.15rem 0.5rem; border-radius: 999px; font-size: var(--u-text-xs); font-weight: var(--u-weight-medium); border: 1px solid var(--u-border); }
    .status-ready { background: var(--u-state-proven-surface); color: var(--u-state-proven); border-color: var(--u-state-proven-border); }
    .status-degraded { background: var(--u-state-partial-surface); color: var(--u-state-partial); border-color: var(--u-state-partial-border); }
    .status-unavailable { background: var(--u-state-unavailable-surface); color: var(--u-state-unavailable); border-color: var(--u-state-unavailable-border); }
  `],
  template: `
    <div class="container-xl product-page">
      <header class="page-head">
        <h1>Agents: Start here</h1>
        <p class="summary">
          Machine-readable discovery, first-party REST endpoints, live snapshots, and read-only MCP tools for Bitcoin, Dogecoin, and transparent Zcash. No keys, no accounts, and no in-app inference.
        </p>
      </header>

      <section class="panel">
        <h2>Machine-readable manifests</h2>
        <div class="agents-grid">
          <article class="agent-card">
            <h3>/AGENTS.md</h3>
            <p>Agent operating contract, capability checks, precision rules, and public read families.</p>
            <a class="btn btn-sm btn-outline-primary" href="/AGENTS.md" target="_blank" rel="noopener">Open AGENTS.md</a>
          </article>
          <article class="agent-card">
            <h3>/llms.txt</h3>
            <p>Compact index of public URLs, discovery endpoints, and evidence boundaries for agents.</p>
            <a class="btn btn-sm btn-outline-primary" href="/llms.txt" target="_blank" rel="noopener">Open llms.txt</a>
          </article>
          <article class="agent-card">
            <h3>/openapi.json</h3>
            <p>OpenAPI 3.1 schema for core public Bitcoin, multi-chain, asset evidence, and Data Studio reads.</p>
            <a class="btn btn-sm btn-outline-primary" href="/openapi.json" target="_blank" rel="noopener">Open OpenAPI 3.1</a>
          </article>
          <article class="agent-card">
            <h3>MCP Playground &amp; REST Docs</h3>
            <p>Execute read-only MCP JSON-RPC tools in the browser or browse full REST API examples.</p>
            <div class="agent-actions">
              <a class="btn btn-sm btn-primary" [routerLink]="'/data' | relativeUrl">Open MCP Playground</a>
              <a class="btn btn-sm btn-outline-secondary" [routerLink]="'/docs/api/rest' | relativeUrl">REST API Docs</a>
            </div>
          </article>
        </div>
      </section>

      <section class="panel">
        <h2>Live capability snapshot</h2>
        <p *ngIf="loading" role="status">Reading live capability manifests...</p>
        <div *ngIf="!loading" class="agents-grid">
          <article class="agent-card" *ngFor="let chain of chains">
            <h3>{{ chain.chain | titlecase }} ({{ chain.network }})</h3>
            <p>
              <span class="status-pill" [ngClass]="chain.ready ? 'status-ready' : 'status-degraded'">
                {{ chain.ready ? 'Ready' : 'Degraded' }}
              </span>
            </p>
            <p class="mono small mb-1" *ngIf="chain.tip?.heightAtomic">Tip height: {{ chain.tip.heightAtomic }}</p>
            <p class="small text-muted mb-0" *ngIf="chain.degradedReasons?.length">
              Reasons: {{ chain.degradedReasons.slice(0, 3).join(', ') }}
            </p>
          </article>
          <article class="agent-card" *ngIf="!chains.length">
            <h3>Chain capability manifest</h3>
            <p class="small text-muted mb-0">Live chain capability document could not be loaded right now. Query <code>/api/v1/chains</code> directly.</p>
          </article>
        </div>
        <p class="small text-muted mb-0">
          See <a [routerLink]="'/system-status' | relativeUrl">System status</a> for per-authority checkpoints and lag.
        </p>
      </section>

      <section class="panel">
        <h2>Quickstart: read-only MCP JSON-RPC</h2>
        <p>Send standard JSON-RPC 2.0 requests to <code>POST /api/v1/data/mcp/rpc</code>. Only read-only catalog and dataset queries are exposed.</p>
        <pre class="mono agent-code">{{ mcpSnippet }}</pre>
        <div class="agent-actions">
          <button type="button" class="btn btn-sm btn-primary" (click)="copy(mcpSnippet, 'mcp')">Copy curl</button>
          <span class="small text-muted" role="status" *ngIf="copied === 'mcp'">Copied to clipboard</span>
        </div>
      </section>

      <section class="panel">
        <h2>Quickstart: verify chain and asset evidence</h2>
        <pre class="mono agent-code">{{ evidenceSnippet }}</pre>
        <div class="agent-actions">
          <button type="button" class="btn btn-sm btn-outline-primary" (click)="copy(evidenceSnippet, 'evidence')">Copy curl</button>
          <span class="small text-muted" role="status" *ngIf="copied === 'evidence'">Copied to clipboard</span>
        </div>
      </section>

      <section class="panel">
        <h2>Operating rules for external agents</h2>
        <ul>
          <li>Check <code>/api/v1/capabilities</code>, <code>/api/v1/chains</code>, and <code>/api/v1/universe/sources</code> before interpreting empty answers.</li>
          <li>Preserve exact decimal strings on Universe asset and multi-chain responses; never convert large atomic quantities to JavaScript floats.</li>
          <li>Zcash responses expose transparent data and shielded pool shapes only; never infer shielded senders, recipients, or amounts.</li>
          <li>Respect rate limits, honor HTTP 429 with backoff and jitter, and treat HTTP 503 as an unavailable authority rather than zero activity.</li>
        </ul>
      </section>
    </div>
  `,
})
export class AgentsHubComponent implements OnInit, OnDestroy {
  loading = true;
  chains: any[] = [];
  copied: string | null = null;
  private sub?: Subscription;

  readonly mcpSnippet = `curl -sS -X POST "https://explorer.bitcoinuniverse.io/api/v1/data/mcp/rpc" \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`;

  readonly evidenceSnippet = `curl -sS "https://explorer.bitcoinuniverse.io/api/v1/chains"
curl -sS "https://explorer.bitcoinuniverse.io/api/v1/universe/sources"
curl -sS "https://explorer.bitcoinuniverse.io/api/v1/universe/transactions/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799"`;

  constructor(
    @Inject(HttpClient) private http: HttpClient,
    @Inject(SeoService) private seo: SeoService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
  ) {
    this.seo.setTitle('Agents: Start here | Universe Explorer');
  }

  ngOnInit(): void {
    this.sub = forkJoin({
      chains: this.http.get<any[]>('/api/v1/chains').pipe(timeout({ first: 8000 }), catchError(() => of([]))),
    }).subscribe(({ chains }) => {
      this.chains = Array.isArray(chains) ? chains : [];
      this.loading = false;
      this.cdr.markForCheck();
    });
  }

  copy(text: string, key: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    this.copied = key;
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
