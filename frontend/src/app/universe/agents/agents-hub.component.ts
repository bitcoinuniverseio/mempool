import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { SeoService } from '@app/services/seo.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

interface ChainTile {
  key: string;
  name: string;
  logo: string;
  ready: boolean | null;
  height: number | null;
}

const CHAIN_META: Record<string, { name: string; logo: string }> = {
  bitcoin: { name: 'Bitcoin', logo: '/resources/universe/chains/bitcoin.svg' },
  dogecoin: { name: 'Dogecoin', logo: '/resources/universe/chains/dogecoin.png' },
  zcash: { name: 'Zcash', logo: '/resources/universe/chains/zcash.png' },
};

@Component({
  selector: 'app-agents-hub',
  standalone: true,
  imports: [CommonModule, RouterModule, RelativeUrlPipe, FontAwesomeModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../product-page.scss'],
  styles: [`
    .agents-hero { display: grid; gap: var(--u-space-3); margin-bottom: var(--u-space-5); }
    .agents-hero h1 { margin: 0; }
    .agents-hero p { margin: 0; color: var(--u-text-secondary); max-width: 38rem; }
    .chain-row { display: flex; flex-wrap: wrap; gap: var(--u-space-2); }
    .chain-chip {
      display: inline-flex; align-items: center; gap: 0.5rem;
      padding: 0.4rem 0.8rem 0.4rem 0.45rem; border-radius: 999px;
      border: 1px solid var(--u-border); background: var(--u-surface-raised);
      font-size: var(--u-text-sm); color: var(--u-text-primary);
    }
    .chain-chip img { width: 22px; height: 22px; border-radius: 50%; }
    .chain-chip .height { font-variant-numeric: tabular-nums; color: var(--u-text-secondary); }
    @media (max-width: 575.98px) { .chain-chip .height { display: none; } }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--u-text-muted, #888); flex: none; }
    .dot.on { background: var(--u-state-proven); box-shadow: 0 0 0 3px var(--u-state-proven-surface); }
    .dot.slow { background: var(--u-state-partial); }
    .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: var(--u-space-3); margin-bottom: var(--u-space-5); }
    .tile {
      display: grid; grid-template-columns: 44px 1fr; align-items: center; gap: 0.25rem 0.85rem;
      padding: 1rem; min-height: 84px; border-radius: var(--u-radius-md);
      border: 1px solid var(--u-border); background: var(--u-surface-raised);
      color: var(--u-text-primary); text-decoration: none;
      transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease;
    }
    .tile:hover, .tile:focus-visible { transform: translateY(-2px); border-color: var(--u-accent, #f7931a); box-shadow: 0 6px 20px rgba(0,0,0,.12); color: var(--u-text-primary); text-decoration: none; }
    .tile .icon {
      grid-row: span 2; width: 44px; height: 44px; border-radius: 12px; display: grid; place-items: center;
      background: rgba(247,147,26,.12); color: #f7931a; font-size: 1.1rem;
    }
    .tile strong { font-size: var(--u-text-base); line-height: 1.2; }
    .tile span { font-size: var(--u-text-sm); color: var(--u-text-secondary); line-height: 1.3; }
    .quick { border: 1px solid var(--u-border); border-radius: var(--u-radius-md); background: var(--u-surface-raised); overflow: hidden; margin-bottom: var(--u-space-4); }
    .quick-head { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--u-border); }
    .quick-head h2 { font-size: var(--u-text-base); margin: 0; }
    .quick pre {
      margin: 0; padding: 1rem; background: var(--u-surface-inset); color: var(--u-text-primary);
      font-size: var(--u-text-xs); white-space: pre-wrap; overflow-wrap: anywhere;
    }
    .copy-btn { min-height: 36px; min-width: 88px; border-radius: 999px; }
    details.rules { border: 1px solid var(--u-border); border-radius: var(--u-radius-md); padding: 0.75rem 1rem; background: var(--u-surface-raised); }
    details.rules summary { cursor: pointer; font-weight: var(--u-weight-medium); min-height: 28px; }
    details.rules ul { margin: 0.75rem 0 0; padding-left: 1.1rem; color: var(--u-text-secondary); font-size: var(--u-text-sm); }
    details.rules li + li { margin-top: 0.35rem; }
    @media (prefers-reduced-motion: reduce) { .tile { transition: none; } .tile:hover { transform: none; } }
  `],
  template: `
    <div class="container-xl product-page">
      <header class="agents-hero">
        <h1>Agents</h1>
        <p>Read Bitcoin, Dogecoin and Zcash from your own agent. No keys, no account.</p>
        <div class="chain-row" role="status" aria-live="polite">
          <span class="chain-chip" *ngFor="let c of tiles">
            <img [src]="c.logo" alt="" width="22" height="22">
            {{ c.name }}
            <span class="height" *ngIf="c.height">{{ c.height | number }}</span>
            <span class="dot" [class.on]="c.ready === true" [class.slow]="c.ready === false"
                  [attr.aria-label]="c.ready === null ? 'Checking' : (c.ready ? 'Live' : 'Catching up')"
                  [attr.title]="c.ready === null ? 'Checking' : (c.ready ? 'Live' : 'Catching up')"></span>
          </span>
        </div>
      </header>

      <nav class="tiles" aria-label="Agent resources">
        <a class="tile" href="/AGENTS.md" target="_blank" rel="noopener">
          <span class="icon"><fa-icon [icon]="['fas', 'robot']" [fixedWidth]="true"></fa-icon></span>
          <strong>AGENTS.md</strong><span>How agents should use this site</span>
        </a>
        <a class="tile" href="/llms.txt" target="_blank" rel="noopener">
          <span class="icon"><fa-icon [icon]="['fas', 'list']" [fixedWidth]="true"></fa-icon></span>
          <strong>llms.txt</strong><span>Every public page and endpoint</span>
        </a>
        <a class="tile" href="/openapi.json" target="_blank" rel="noopener">
          <span class="icon"><fa-icon [icon]="['fas', 'code']" [fixedWidth]="true"></fa-icon></span>
          <strong>OpenAPI</strong><span>Full API schema</span>
        </a>
        <a class="tile" [routerLink]="'/data' | relativeUrl">
          <span class="icon"><fa-icon [icon]="['fas', 'rocket']" [fixedWidth]="true"></fa-icon></span>
          <strong>MCP Playground</strong><span>Try tools in your browser</span>
        </a>
        <a class="tile" [routerLink]="'/docs/api/rest' | relativeUrl">
          <span class="icon"><fa-icon [icon]="['fas', 'book']" [fixedWidth]="true"></fa-icon></span>
          <strong>REST docs</strong><span>Examples for every endpoint</span>
        </a>
      </nav>

      <section class="quick" aria-labelledby="quick-title">
        <div class="quick-head">
          <h2 id="quick-title">Quickstart</h2>
          <button type="button" class="btn btn-sm btn-primary copy-btn" (click)="copy(mcpSnippet)">
            {{ copied ? 'Copied' : 'Copy' }}
          </button>
        </div>
        <pre class="mono">{{ mcpSnippet }}</pre>
      </section>

      <details class="rules">
        <summary>Rules for agents</summary>
        <ul>
          <li>Check <code>/api/v1/chains</code> before reading an empty answer as zero.</li>
          <li>Keep amounts as exact strings. Never turn large numbers into floats.</li>
          <li>Zcash shows transparent data only. Never guess shielded details.</li>
          <li>On 429, back off and retry. A 503 means a source is down, not zero activity.</li>
        </ul>
      </details>
    </div>
  `,
})
export class AgentsHubComponent implements OnInit, OnDestroy {
  tiles: ChainTile[] = Object.keys(CHAIN_META).map(key => ({ key, ...CHAIN_META[key], ready: null, height: null }));
  copied = false;
  private sub?: Subscription;

  readonly mcpSnippet = `curl -sS -X POST "https://explorer.bitcoinuniverse.io/api/v1/data/mcp/rpc" \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`;

  constructor(
    @Inject(HttpClient) private http: HttpClient,
    @Inject(SeoService) private seo: SeoService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
  ) {
    this.seo.setTitle('Agents | Universe Explorer');
  }

  ngOnInit(): void {
    this.sub = this.http.get<any[]>('/api/v1/chains').pipe(
      timeout({ first: 8000 }),
      catchError(() => of([])),
    ).subscribe((chains) => {
      const list = Array.isArray(chains) ? chains : [];
      this.tiles = this.tiles.map(tile => {
        const found = list.find(c => c?.chain === tile.key && (c?.network ?? 'mainnet') === 'mainnet');
        if (!found) {
          return tile;
        }
        // "Live" means the chain tip itself is synced; protocol lag is shown on System status.
        const synced = found.sync?.state === 'ready' || found.ready === true;
        return { ...tile, ready: synced, height: found.tip?.heightAtomic ? Number(found.tip.heightAtomic) : null };
      });
      this.cdr.markForCheck();
    });
  }

  copy(text: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    this.copied = true;
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
