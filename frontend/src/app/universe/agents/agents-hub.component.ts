import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of, Subscription } from 'rxjs';
import { catchError, timeout } from 'rxjs/operators';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { SeoService } from '@app/services/seo.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { AgentClient, MCP_URL, agentClients, toolSummary } from './agent-clients';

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
    .agents-hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); align-items: center; gap: var(--u-space-6); margin: var(--u-space-4) 0 var(--u-space-6); }
    .agents-hero h1 { font-size: clamp(2rem, 1.4rem + 2.4vw, 3rem); font-weight: 800; letter-spacing: -0.03em; line-height: 1.05; margin: 0 0 var(--u-space-3); }
    .agents-hero h1 em { background: var(--u-gradient-brand); -webkit-background-clip: text; background-clip: text; color: transparent; font-style: normal; }
    .agents-hero p { color: var(--u-text-secondary); font-size: var(--u-text-lg); margin: 0; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: var(--u-space-2); margin-top: var(--u-space-4); }
    .pill { align-items: center; border-radius: 999px; display: inline-flex; font-weight: 700; gap: 8px; min-height: 48px; padding: 0 22px; text-decoration: none; transition: transform .15s ease, background-color .15s ease; }
    .pill:hover { text-decoration: none; transform: translateY(-1px); }
    .pill:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
    .pill-primary { background: var(--u-brand); border: 0; color: var(--u-brand-contrast); box-shadow: var(--u-glow-brand); }
    .pill-primary:hover { background: var(--u-brand-hover); color: var(--u-brand-contrast); }
    .pill-ghost { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); color: var(--u-text-primary); }
    .pill-ghost:hover { color: var(--u-text-primary); }

    /* The idea in one picture: your AI asks, Universe Explorer answers from its own nodes. */
    .flow { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 20px; box-shadow: var(--u-shadow-md); display: grid; grid-template-columns: auto minmax(24px, 1fr) auto minmax(24px, 1fr) auto; gap: var(--u-space-2); margin: 0; padding: var(--u-space-5) var(--u-space-4); }
    .node { align-items: center; display: flex; flex-direction: column; gap: 8px; text-align: center; }
    .node small { color: var(--u-text-secondary); font-size: var(--u-text-xs); font-weight: 600; }
    .bubble { border-radius: 18px; display: grid; height: 64px; place-items: center; width: 64px; }
    .bubble-ai { background: var(--u-brand-subtle); color: var(--u-brand); }
    .bubble-ux { background: var(--u-surface-page); border: 1px solid var(--u-border); color: var(--u-brand); }
    .wire { background: var(--u-border-strong); border-radius: 2px; height: 2px; position: relative; }
    .wire::after { animation: wire 1.6s linear infinite; background: var(--u-brand); border-radius: 50%; box-shadow: var(--u-glow-brand); content: ''; height: 6px; left: -6px; position: absolute; top: -2px; width: 6px; }
    .wire.back::after { animation-delay: .8s; }
    @keyframes wire { to { left: 100%; } }
    .chains { display: grid; gap: 8px; }
    .chain { align-items: center; background: var(--u-surface-page); border: 1px solid var(--u-border); border-radius: 999px; display: flex; gap: 8px; padding: 4px 12px 4px 4px; }
    .chain img { border-radius: 50%; height: 26px; width: 26px; }
    .chain .name { font-size: var(--u-text-sm); font-weight: 600; }
    .chain .height { color: var(--u-text-secondary); font-size: var(--u-text-xs); font-variant-numeric: tabular-nums; margin-left: auto; }
    .dot { background: var(--u-text-muted); border-radius: 50%; flex: none; height: 8px; width: 8px; }
    .dot.on { background: var(--u-state-proven); box-shadow: 0 0 0 3px var(--u-state-proven-surface); }
    .dot.slow { background: var(--u-state-partial); }

    .card { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); margin-bottom: var(--u-space-4); overflow: hidden; scroll-margin-top: 120px; }
    .card-head { align-items: center; display: flex; flex-wrap: wrap; gap: var(--u-space-3); justify-content: space-between; padding: var(--u-space-4) var(--u-space-4) 0; }
    .card-head h2 { font-size: var(--u-text-lg); font-weight: 700; margin: 0; }
    .tabs { background: var(--u-surface-sunken); border-radius: 999px; display: inline-flex; gap: 2px; max-width: 100%; overflow-x: auto; padding: 3px; scrollbar-width: none; }
    .tabs button { background: none; border: 0; border-radius: 999px; color: var(--u-text-secondary); flex: none; font-size: var(--u-text-sm); font-weight: 600; min-height: 36px; padding: 0 14px; }
    .tabs button[aria-selected='true'] { background: var(--u-surface-raised); box-shadow: var(--u-shadow-sm); color: var(--u-text-primary); }
    .tabs button:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 1px; }
    .card-body { padding: var(--u-space-4); }
    .steps { color: var(--u-text-secondary); counter-reset: s; display: grid; gap: 6px; list-style: none; margin: 0 0 var(--u-space-3); padding: 0; }
    .steps li { align-items: center; display: flex; gap: 10px; }
    .steps li::before { align-items: center; background: var(--u-brand-subtle); border-radius: 50%; color: var(--u-brand); content: counter(s); counter-increment: s; display: inline-flex; flex: none; font-size: 12px; font-weight: 700; height: 22px; justify-content: center; width: 22px; }
    .code { align-items: flex-start; background: var(--u-surface-inset); border-radius: var(--u-radius-md); display: flex; gap: var(--u-space-2); padding: var(--u-space-3); }
    .code pre { color: var(--u-text-primary); flex: 1; font-family: var(--u-font-data); font-size: var(--u-text-xs); margin: 0; min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
    .copy { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: 999px; color: var(--u-text-primary); flex: none; font-size: var(--u-text-sm); font-weight: 600; min-height: 36px; padding: 0 14px; }
    .copy.done { border-color: var(--u-state-proven-border); color: var(--u-state-proven); }

    .try-btn { background: var(--u-brand); border: 0; color: var(--u-brand-contrast); }
    .try-btn[disabled] { opacity: .7; }
    .live-tag { background: var(--u-state-proven-surface); border: 1px solid var(--u-state-proven-border); border-radius: 999px; color: var(--u-state-proven); font-size: var(--u-text-xs); font-weight: 700; padding: 2px 10px; }
    .tools { display: grid; gap: 8px; list-style: none; margin: var(--u-space-3) 0 0; padding: 0; }
    .tools li { animation: pop .25s var(--u-ease-out) both; background: var(--u-surface-page); border: 1px solid var(--u-border); border-radius: var(--u-radius-md); padding: 10px 14px; }
    .tools li:nth-child(2) { animation-delay: .06s; }
    .tools code { color: var(--u-brand); font-weight: 700; }
    .tools span { color: var(--u-text-secondary); display: block; font-size: var(--u-text-sm); }
    .fail { color: var(--u-state-unavailable); margin: var(--u-space-3) 0 0; }
    @keyframes pop { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

    .links { display: flex; flex-wrap: wrap; gap: var(--u-space-2); margin-bottom: var(--u-space-4); }
    .links a { align-items: center; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: 999px; color: var(--u-text-primary); display: inline-flex; font-size: var(--u-text-sm); font-weight: 600; gap: 8px; min-height: 40px; padding: 0 14px; text-decoration: none; }
    .links a:hover { border-color: var(--u-brand-border); color: var(--u-text-primary); text-decoration: none; }
    .links fa-icon { color: var(--u-brand); }
    details.rules { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-md); padding: 0.75rem 1rem; }
    details.rules summary { cursor: pointer; font-weight: var(--u-weight-medium); min-height: 28px; }
    details.rules ul { color: var(--u-text-secondary); font-size: var(--u-text-sm); margin: 0.75rem 0 0; padding-left: 1.1rem; }
    details.rules li + li { margin-top: 0.35rem; }

    /* Every app in sight, none hidden past the edge, all wide enough for a thumb. */
    @media (pointer: coarse), (max-width: 991.98px) {
      .tabs { border-radius: 25px; flex-wrap: wrap; overflow: visible; }
      .tabs button { min-width: 44px; }
      .tabs button, .copy, .links a, details.rules summary { min-height: 44px; }
    }
    @media (max-width: 991.98px) { .agents-hero { grid-template-columns: 1fr; gap: var(--u-space-4); } }
    @media (max-width: 575.98px) {
      .flow { grid-template-columns: 1fr; justify-items: center; padding: var(--u-space-4) var(--u-space-3); }
      .wire { height: 22px; width: 2px; }
      .wire::after { animation-name: wire-down; left: -2px; top: -6px; }
      .chains { width: 100%; }
      .card-head { padding: var(--u-space-3) var(--u-space-3) 0; }
      .card-body { padding: var(--u-space-3); }
      .tabs button { padding: 0 10px; }
    }
    @keyframes wire-down { to { top: 100%; } }
    @media (prefers-reduced-motion: reduce) { .wire::after, .tools li { animation: none; } .pill { transition: none; } .pill:hover { transform: none; } }
  `],
  template: `
    <div class="container-xl product-page">
      <header class="agents-hero">
        <div>
          <h1 i18n="@@mempool.agents.title">AI agents</h1>
          <p i18n="@@mempool.agents.intro">Give your AI live Bitcoin, Dogecoin and Zcash data.</p>
          <div class="hero-actions">
            <a class="pill pill-primary" href="#connect" (click)="scrollTo($event, 'connect')" i18n="@@mempool.agents.one-step">Connect in one step</a>
            <button type="button" class="pill pill-ghost" (click)="tryIt(); scrollTo($event, 'try')" i18n="@@mempool.agents.try">Try it now</button>
          </div>
        </div>

        <figure class="flow" i18n-aria-label="@@mempool.agents.flow" aria-label="Your AI asks Universe Explorer, which reads its own Bitcoin, Dogecoin and Zcash nodes">
          <div class="node">
            <span class="bubble bubble-ai" aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/></svg>
            </span>
            <small i18n="@@mempool.agents.your-ai">Your AI</small>
          </div>
          <span class="wire" aria-hidden="true"></span>
          <div class="node">
            <span class="bubble bubble-ux" aria-hidden="true"><svg width="36" height="36" viewBox="0 0 64 64" aria-hidden="true"><rect x="7.5" y="7.5" width="31" height="31" rx="3.5" fill="none" stroke="currentColor" stroke-width="5" opacity="0.45"/><rect x="25.5" y="25.5" width="31" height="31" rx="3.5" fill="currentColor"/></svg></span>
            <small>Universe Explorer</small>
          </div>
          <span class="wire back" aria-hidden="true"></span>
          <div class="chains" role="status" aria-live="polite">
            <span class="chain" *ngFor="let c of tiles">
              <img [src]="c.logo" alt="" width="26" height="26">
              <span class="name">{{ c.name }}</span>
              <span class="height" *ngIf="c.height">{{ c.height | number }}</span>
              <span class="dot" role="img" [class.on]="c.ready === true" [class.slow]="c.ready === false"
                    [attr.aria-label]="c.ready === null ? w.checking : (c.ready ? w.live : w.catchingUp)"
                    [attr.title]="c.ready === null ? w.checking : (c.ready ? w.live : w.catchingUp)"></span>
            </span>
          </div>
        </figure>
      </header>

      <section class="card" id="connect" aria-labelledby="connect-title">
        <div class="card-head">
          <h2 id="connect-title" i18n="@@mempool.agents.connect">Connect</h2>
          <div class="tabs" role="tablist" i18n-aria-label="@@mempool.agents.where" aria-label="Where you use AI">
            <button *ngFor="let t of clients" type="button" role="tab" [attr.aria-selected]="t.id === client.id" (click)="pick(t)">{{ t.label }}</button>
          </div>
        </div>
        <div class="card-body" role="tabpanel" [attr.aria-label]="client.label">
          <ol class="steps"><li *ngFor="let step of client.steps">{{ step }}</li></ol>
          <div class="code">
            <pre>{{ client.code }}</pre>
            <button type="button" class="copy" [class.done]="copied === client.id" (click)="copy(client.code, client.id)">{{ copied === client.id ? w.copied : w.copy }}</button>
          </div>
        </div>
      </section>

      <section class="card" id="try" aria-labelledby="try-title">
        <div class="card-head">
          <h2 id="try-title" i18n="@@mempool.agents.try">Try it now</h2>
          <span class="live-tag" *ngIf="tools?.length" i18n="@@mempool.agents.response">Live response · {{ took | number }} ms</span>
        </div>
        <div class="card-body" aria-live="polite">
          <button type="button" class="pill try-btn" [disabled]="trying" (click)="tryIt()">{{ trying ? w.asking : (tools ? w.again : w.list) }}</button>
          <ul class="tools" *ngIf="tools?.length">
            <li *ngFor="let t of tools"><code>{{ t.name }}</code><span>{{ t.description }}</span></li>
          </ul>
          <p class="fail" *ngIf="tryFailed" i18n="@@mempool.agents.no-answer">No answer right now. Try again in a moment.</p>
        </div>
      </section>

      <nav class="links" i18n-aria-label="@@mempool.agents.builders" aria-label="For builders">
        <a href="/AGENTS.md" target="_blank" rel="noopener"><fa-icon [icon]="['fas', 'robot']" [fixedWidth]="true"></fa-icon>AGENTS.md</a>
        <a href="/llms.txt" target="_blank" rel="noopener"><fa-icon [icon]="['fas', 'list']" [fixedWidth]="true"></fa-icon>llms.txt</a>
        <a href="/openapi.json" target="_blank" rel="noopener"><fa-icon [icon]="['fas', 'code']" [fixedWidth]="true"></fa-icon>OpenAPI</a>
        <a [routerLink]="'/data' | relativeUrl"><fa-icon [icon]="['fas', 'rocket']" [fixedWidth]="true"></fa-icon><span i18n="@@mempool.agents.playground">Playground</span></a>
        <a [routerLink]="'/docs/api/rest' | relativeUrl"><fa-icon [icon]="['fas', 'book']" [fixedWidth]="true"></fa-icon><span i18n="@@mempool.agents.docs">REST docs</span></a>
      </nav>

      <details class="rules">
        <summary i18n="@@mempool.agents.rules">Rules for agents</summary>
        <ul>
          <li i18n="@@mempool.agents.rule-chains">Check <code>/api/v1/chains</code> before reading an empty answer as zero.</li>
          <li i18n="@@mempool.agents.rule-exact">Keep amounts as exact strings. Never turn large numbers into floats.</li>
          <li i18n="@@mempool.agents.rule-zcash">Zcash shows transparent data only. Never guess shielded details.</li>
          <li i18n="@@mempool.agents.rule-retry">On 429, back off and retry. A 503 means a source is down, not zero activity.</li>
        </ul>
      </details>
    </div>
  `,
})
export class AgentsHubComponent implements OnInit, OnDestroy {
  readonly w = {
    checking: $localize`:@@mempool.agents.checking:Checking`,
    live: $localize`:@@mempool.agents.live:Live`,
    catchingUp: $localize`:@@mempool.agents.catching-up:Catching up`,
    copied: $localize`:@@mempool.agents.copied:Copied`,
    copy: $localize`:@@mempool.agents.copy:Copy`,
    asking: $localize`:@@mempool.agents.asking:Asking…`,
    again: $localize`:@@mempool.agents.again:Ask again`,
    list: $localize`:@@mempool.agents.list:List tools`,
  };
  tiles: ChainTile[] = Object.keys(CHAIN_META).map(key => ({ key, ...CHAIN_META[key], ready: null, height: null }));
  readonly clients: AgentClient[] = agentClients(MCP_URL);
  client: AgentClient = this.clients[0];
  copied: string | null = null;
  tools: { name: string; description: string }[] | null = null;
  trying = false;
  tryFailed = false;
  took = 0;
  private sub?: Subscription;
  private trySub?: Subscription;

  constructor(
    @Inject(HttpClient) private http: HttpClient,
    @Inject(SeoService) private seo: SeoService,
    @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef,
  ) {
    this.seo.setTitle($localize`:@@mempool.agents.title:AI agents`);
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

  pick(client: AgentClient): void {
    this.client = client;
    this.copied = null;
  }

  copy(text: string, id: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    this.copied = id;
    this.cdr.markForCheck();
  }

  scrollTo(event: Event, id: string): void {
    event.preventDefault();
    if (typeof document !== 'undefined') {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /** Asks the real server for its tools, so the result is something to see, not a promise. */
  tryIt(): void {
    if (this.trying) {
      return;
    }
    this.trying = true;
    this.tryFailed = false;
    const started = Date.now();
    this.trySub?.unsubscribe();
    this.trySub = this.http.post<any>('/api/v1/data/mcp/rpc', { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }).pipe(
      timeout({ first: 10000 }),
      catchError(() => of(null)),
    ).subscribe((reply) => {
      const list = reply?.result?.tools;
      this.trying = false;
      this.took = Date.now() - started;
      if (Array.isArray(list) && list.length) {
        this.tools = list.map((t: any) => ({ name: String(t?.name ?? ''), description: toolSummary(String(t?.name ?? ''), String(t?.description ?? '')) }));
      } else {
        this.tryFailed = true;
      }
      this.cdr.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.trySub?.unsubscribe();
  }
}
