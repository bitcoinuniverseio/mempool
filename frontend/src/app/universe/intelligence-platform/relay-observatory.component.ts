import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import { Subscription, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

const TXID = /^[0-9a-fA-F]{64}$/;
const WAIT_MS = 20_000;
const SHOWN = 6;
/** Bitcoin is never this quiet, so a longer silence is ours. */
const QUIET_MS = 60_000;

/** One transaction our node saw arrive or leave. */
export interface Sighting { readonly txid: string; readonly present: boolean; readonly at: string }
export interface PeerDot { readonly x: number; readonly y: number; readonly kind: 'private' | 'open' | 'unknown' }

/** Reads a sighting out of a relay event, or nothing when any part of it is missing. */
export function sightingOf(event: any): Sighting | null {
  const { txid, presence } = event?.payload ?? {};
  return TXID.test(txid ?? '') && (presence === 'present' || presence === 'left_mempool') && !Number.isNaN(Date.parse(event.observed_at_utc))
    ? { txid, present: presence === 'present', at: event.observed_at_utc } : null;
}

/** Without its list of connections, the node says how many there are but not which are encrypted. */
const countsOnly = (transport: any): boolean => transport?.bip324_peers == null && transport?.legacy_peers == null;

/** One dot for each connection, in rings around the node. */
export function peerDots(transport: any): PeerDot[] {
  const count = (value: unknown): number => Number.isSafeInteger(value) && (value as number) > 0 ? value as number : 0;
  // Our node may share only how many connections it has, and then no dot claims more.
  const counts = countsOnly(transport) ? [0, 0, transport?.total_peers] : [transport?.bip324_peers, transport?.legacy_peers, transport?.unknown_transport_peers];
  const kinds = (['private', 'open', 'unknown'] as const).flatMap((kind, i) => Array<PeerDot['kind']>(Math.min(count(counts[i]), 250)).fill(kind));
  const dots: PeerDot[] = [];
  for (let radius = 62, from = 0; from < kinds.length; radius += 17) {
    const ring = kinds.slice(from, from + Math.floor(radius / 2.6));
    ring.forEach((kind, i) => {
      const angle = 2 * Math.PI * i / ring.length - Math.PI / 2;
      dots.push({ kind, x: Math.round(1000 * radius * Math.cos(angle)) / 1000, y: Math.round(1000 * radius * Math.sin(angle)) / 1000 });
    });
    from += ring.length;
  }
  return dots;
}

@Component({
  selector: 'app-relay-observatory',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl rl-page">
      <h1 i18n="@@mempool.reached.title">Has it reached our node?</h1>

      <form class="rl-ask" (ngSubmit)="searchTx()">
        <input id="relay-txid" name="txid" type="text" placeholder="Transaction ID" i18n-placeholder="@@mempool.reached.id" aria-label="Transaction ID" i18n-aria-label="@@mempool.reached.id" autocomplete="off" autocapitalize="off" spellcheck="false"
          [ngModel]="searchTxid" (ngModelChange)="editTxid($event)" (paste)="pasted($event)" [attr.aria-invalid]="searchError === 'mistyped' || null" [attr.aria-describedby]="searchError === 'mistyped' ? 'rl-hint' : null">
        <button type="submit" class="rl-button main" [disabled]="loadingSearch || !searchTxid.trim()" i18n="@@mempool.common.check">Check</button>
        <button type="button" class="rl-button" *ngIf="overview?.recent_propagation_sample?.length && !searchTxid" (click)="loadSampleTx()" i18n="@@mempool.reached.recent">Try a recent one</button>
      </form>
      <p class="rl-hint" id="rl-hint" role="alert" *ngIf="searchError === 'mistyped'" i18n="@@mempool.reached.mistyped">Check the ID. It should be 64 letters and numbers.</p>

      <div aria-live="polite">
        <p class="rl-card rl-row" *ngIf="loadingSearch"><span class="rl-spin" aria-hidden="true"></span><span i18n="@@mempool.real.busy">Checking…</span></p>

        <section class="rl-card rl-answer" *ngIf="searchError === 'unseen' || searchError === 'unavailable'">
          <span class="rl-badge" aria-hidden="true">?</span>
          <div *ngIf="searchError === 'unseen'"><h2 i18n="@@mempool.reached.unseen">Our node has not seen it</h2><p i18n="@@mempool.reached.maybe">It may still have been sent, or be in a block already.</p></div>
          <div *ngIf="searchError === 'unavailable'"><h2 i18n="@@mempool.reached.cannot">We can’t check right now</h2><p i18n="@@mempool.reached.nothing-said">This says nothing about your transaction.</p></div>
          <span class="rl-actions">
            <button type="button" class="rl-button" (click)="searchTx()" i18n="@@mempool.reached.again">Check again</button>
            <a class="rl-button" [routerLink]="['/tx' | relativeUrl, searchTxid.trim()]" i18n="@@mempool.reached.open">Open transaction</a>
          </span>
        </section>

        <section class="rl-card" *ngIf="activeLifecycle as seen">
          <div class="rl-answer">
            <span class="rl-badge" [class.here]="latest?.present" aria-hidden="true"><svg viewBox="0 0 24 24"><path [attr.d]="latest?.present ? 'M5 13l5 5L19 7' : 'M5 12h13M12 6l6 6-6 6'" /></svg></span>
            <div>
              <h2>{{ latest?.present ? say.yes : say.gone }}</h2>
              <p *ngIf="latest && !latest.present" i18n="@@mempool.reached.reason">Reason: Unknown. It may be in a block.</p>
            </div>
            <span class="rl-actions"><a class="rl-button" *ngIf="seen.txid" [routerLink]="['/tx' | relativeUrl, seen.txid]" i18n="@@mempool.reached.open">Open transaction</a></span>
          </div>
          <ol class="rl-steps">
            <li *ngIf="seen.retention?.events_pruned" class="gap" i18n="@@mempool.reached.older">Older steps are gone</li>
            <li *ngFor="let step of steps" [class.here]="step.present"><b>{{ step.present ? say.arrived : say.left }}</b><time [attr.datetime]="step.at">{{ step.at | date: 'd MMM, HH:mm:ss' }}</time></li>
          </ol>
        </section>
      </div>

      <div class="rl-columns">
        <section class="rl-card" aria-labelledby="rl-live">
          <div class="rl-top">
            <h2 id="rl-live" i18n="@@mempool.reached.passing">Passing through</h2>
            <span class="rl-state" role="status"><i [class.on]="stream === 'open' && !paused && !quiet" aria-hidden="true"></i>{{ streamWord }}</span>
            <button type="button" class="rl-button" *ngIf="paused || (sightings.length && stream === 'open')" (click)="pause()">{{ paused ? say.resume : say.pause }}</button>
          </div>
          <ul class="rl-list" *ngIf="shown.length; else none">
            <li *ngFor="let tx of shown; trackBy: keyOf">
              <button type="button" (click)="inspectEvent(tx.txid)">
                <svg [class.here]="tx.present" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path [attr.d]="tx.present ? 'M12 4v14M6 12l6 6 6-6' : 'M12 20V6M6 12l6-6 6 6'" /></svg>
                <span class="rl-what"><b>{{ tx.present ? say.arrived : say.left }}</b><span class="rl-id">{{ tx.txid | slice: 0:6 }}…{{ tx.txid | slice: -6 }}</span></span>
                <time [attr.datetime]="tx.at">{{ tx.at | date: 'HH:mm:ss' }}</time>
              </button>
            </li>
          </ul>
          <ng-template #none><p class="rl-quiet" *ngIf="!quiet">{{ stream === 'open' || stream === 'connecting' ? say.next : say.nothing }}</p></ng-template>
          <p class="rl-quiet" *ngIf="quiet; else gap" i18n="@@mempool.reached.quiet">Nothing new has reached us for a while. The delay is on our side.</p>
          <ng-template #gap><p class="rl-quiet" *ngIf="gaps" i18n="@@mempool.reached.missing">Some may be missing.</p></ng-template>
        </section>

        <section class="rl-card" aria-labelledby="rl-node">
          <h2 id="rl-node" i18n="@@mempool.reached.node">Our node</h2>
          <div class="rl-quiet rl-center" *ngIf="loadingOverview" role="status"><span class="rl-spin" aria-hidden="true"></span><span i18n="@@mempool.common.loading">Loading…</span></div>
          <div class="rl-quiet rl-center" *ngIf="overviewError"><img src="/resources/universe/chains/bitcoin.svg" alt="" width="56" height="56"><span role="alert" i18n="@@mempool.common.off">Not available right now.</span><button type="button" class="rl-button" (click)="refreshAll()" i18n="@@mempool.common.try-again">Try again</button></div>
          <ng-container *ngIf="overview?.transport as peers">
            <svg class="rl-peers" [attr.viewBox]="-reach + ' ' + -reach + ' ' + 2 * reach + ' ' + 2 * reach" aria-hidden="true" focusable="false">
              <line *ngFor="let dot of dots" [attr.x2]="dot.x" [attr.y2]="dot.y" />
              <circle *ngFor="let dot of dots" [attr.class]="dot.kind" [attr.cx]="dot.x" [attr.cy]="dot.y" r="5" />
              <image href="/resources/universe/chains/bitcoin.svg" x="-28" y="-28" width="56" height="56" />
            </svg>
            <p class="rl-count" *ngIf="countOnly && peers.total_peers != null"><b>{{ peers.total_peers }}</b> {{ peers.total_peers === 1 ? say.link : say.links }}</p>
            <ul class="rl-key" *ngIf="!countOnly">
              <li><i class="private" aria-hidden="true"></i><b>{{ peers.bip324_peers ?? '?' }}</b>&ngsp;<span i18n="@@mempool.reached.encrypted">encrypted</span></li>
              <li><i class="open" aria-hidden="true"></i><b>{{ peers.legacy_peers ?? '?' }}</b>&ngsp;<span i18n="@@mempool.reached.not-encrypted">not encrypted</span></li>
              <li *ngIf="peers.unknown_transport_peers"><i class="unknown" aria-hidden="true"></i><b>{{ peers.unknown_transport_peers }}</b>&ngsp;<span i18n="@@mempool.reached.not-known">not known</span></li>
            </ul>
          </ng-container>
          <dl class="rl-facts" *ngFor="let node of overview?.sensors">
            <div><dt i18n="@@mempool.reached.lowest">Lowest fee it accepts</dt><dd>{{ node.min_relay_feerate == null ? say.unknown : (node.min_relay_feerate | number: '1.0-2') + ' sat/vB' }}</dd></div>
            <div><dt i18n="@@mempool.reached.raise">Fee can be raised later</dt><dd>{{ node.full_rbf == null ? say.unknown : node.full_rbf ? say.always : say.allowed }}</dd></div>
          </dl>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .rl-page { padding-block: var(--u-space-5) var(--u-space-7); }
    .rl-page h1 { margin: 0 0 var(--u-space-4); }
    .rl-page h2 { font-size: 1.125rem; font-weight: 600; margin: 0; }
    .rl-page p { margin: 0; }
    .rl-card { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); min-width: 0; padding: var(--u-space-4); }
    .rl-page [aria-live] > .rl-card { margin-top: var(--u-space-4); }
    .rl-ask { display: flex; flex-wrap: wrap; gap: var(--u-space-2); }
    .rl-ask input { background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); flex: 1 1 14rem; font-size: 1rem; min-height: 2.75rem; min-width: 0; padding: 0 var(--u-space-4); }
    .rl-ask input::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .rl-page .rl-hint { color: var(--u-state-unavailable); margin-top: var(--u-space-2); }
    .rl-button { align-items: center; background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); display: inline-flex; font-weight: 600; min-height: 2.75rem; padding: 0 var(--u-space-4); text-decoration: none; }
    .rl-button:hover { background: var(--u-surface-hover); }
    .rl-button.main { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
    .rl-button:disabled { background: var(--u-surface-disabled); border-color: var(--u-border); color: var(--u-text-secondary); }
    .rl-row, .rl-answer { align-items: center; display: flex; gap: var(--u-space-3); }
    .rl-answer { flex-wrap: wrap; }
    .rl-answer > div { flex: 1 1 12rem; min-width: 0; }
    .rl-answer p, .rl-quiet { color: var(--u-text-secondary); }
    .rl-badge { align-items: center; background: var(--u-surface-sunken); border-radius: 50%; color: var(--u-text-primary); display: flex; flex: none; font-size: 1.5rem; font-weight: 600; height: 3.5rem; justify-content: center; width: 3.5rem; }
    .rl-badge.here { background: var(--u-state-proven-surface); color: var(--u-state-proven); }
    .rl-badge svg, .rl-list svg { fill: none; height: 1.5rem; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2.5; width: 1.5rem; }
    .rl-actions { display: flex; flex-wrap: wrap; gap: var(--u-space-2); }
    .rl-steps { list-style: none; margin: var(--u-space-4) 0 0 1.6rem; padding: 0; }
    .rl-steps li { border-left: 2px solid var(--u-border-strong); display: flex; flex-wrap: wrap; gap: 0 var(--u-space-3); padding: 0 0 var(--u-space-3) var(--u-space-5); position: relative; }
    .rl-steps li:last-child { border-color: transparent; padding-bottom: 0; }
    .rl-steps li::before { background: var(--u-text-secondary); border-radius: 50%; content: ''; height: 0.75rem; left: calc(-0.375rem - 1px); position: absolute; top: 0.375rem; width: 0.75rem; }
    .rl-steps li.here::before { background: var(--u-state-proven); }
    .rl-steps .gap, .rl-page time { color: var(--u-text-secondary); }
    .rl-page time { font-variant-numeric: tabular-nums; }
    .rl-columns { align-items: start; display: grid; gap: var(--u-space-4); grid-template-columns: minmax(0, 1fr); margin-top: var(--u-space-5); }
    .rl-top { align-items: center; display: flex; flex-wrap: wrap; gap: var(--u-space-2) var(--u-space-3); min-height: 2.75rem; }
    .rl-top .rl-button { margin-left: auto; }
    .rl-state { align-items: center; color: var(--u-text-secondary); display: inline-flex; gap: var(--u-space-2); }
    .rl-state i { background: var(--u-text-secondary); border-radius: 50%; height: 0.625rem; width: 0.625rem; }
    .rl-state i.on { background: var(--u-state-proven); }
    .rl-list { list-style: none; margin: var(--u-space-2) 0 0; padding: 0; }
    .rl-list li + li { border-top: 1px solid var(--u-border); }
    .rl-list button { align-items: center; background: transparent; border: 0; border-radius: var(--u-radius-md); color: var(--u-text-primary); display: flex; gap: var(--u-space-3); min-height: 3.25rem; padding: var(--u-space-1) var(--u-space-2); text-align: left; width: 100%; }
    .rl-list button:hover { background: var(--u-surface-hover); }
    .rl-what { align-items: baseline; display: flex; flex: 1; flex-wrap: wrap; gap: 0 var(--u-space-2); min-width: 0; }
    .rl-what b { min-width: 3.75rem; }
    .rl-list svg { color: var(--u-text-secondary); flex: none; }
    .rl-list svg.here { color: var(--u-state-proven); }
    .rl-id { color: var(--u-text-secondary); font-family: var(--u-font-data); font-size: var(--u-text-sm); white-space: nowrap; }
    .rl-page .rl-quiet { padding: var(--u-space-3) 0 0; }
    .rl-center { align-items: center; display: flex; flex-direction: column; gap: var(--u-space-3); justify-content: center; min-height: 14rem; }
    .rl-peers { display: block; margin: var(--u-space-3) auto; max-width: 18rem; width: 100%; }
    .rl-peers line { stroke: var(--u-border); }
    .rl-peers .private { fill: var(--u-state-proven); }
    .rl-peers .open { fill: var(--u-state-pending); }
    .rl-peers .unknown { fill: var(--u-surface-raised); stroke: var(--u-text-secondary); stroke-width: 1.5; }
    .rl-count { text-align: center; }
    .rl-count b { font-size: 1.5rem; }
    .rl-key { display: flex; flex-wrap: wrap; gap: var(--u-space-1) var(--u-space-4); justify-content: center; list-style: none; margin: 0; padding: 0; }
    .rl-key li { align-items: center; display: flex; gap: 0.35rem; }
    .rl-key i { border-radius: 50%; height: 0.75rem; width: 0.75rem; }
    .rl-key .private { background: var(--u-state-proven); }
    .rl-key .open { background: var(--u-state-pending); }
    .rl-key .unknown { border: 2px solid var(--u-text-secondary); }
    .rl-facts { margin: var(--u-space-4) 0 0; }
    .rl-facts div { border-top: 1px solid var(--u-border); display: flex; flex-wrap: wrap; gap: 0 var(--u-space-3); justify-content: space-between; padding: var(--u-space-2) 0; }
    .rl-facts dt { color: var(--u-text-secondary); font-weight: 400; }
    .rl-facts dd { font-weight: 600; margin: 0; }
    .rl-spin { animation: rl-turn 1s linear infinite; border: 3px solid var(--u-border-strong); border-radius: 50%; border-top-color: var(--u-brand); height: 1.75rem; width: 1.75rem; }
    @keyframes rl-turn { to { transform: rotate(360deg); } }
    @media (min-width: 992px) { .rl-columns { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } }
    @media (prefers-reduced-motion: reduce) { .rl-spin { animation-duration: 4s; } }
  `],
})
export class RelayObservatoryComponent implements OnInit, OnDestroy {
  /** Words the template chooses between. */
  readonly say = {
    yes: $localize`:@@mempool.reached.yes:Yes, it is in our mempool`,
    gone: $localize`:@@mempool.reached.gone:Left our mempool`,
    arrived: $localize`:@@mempool.reached.arrived:Arrived`,
    left: $localize`:@@mempool.reached.left:Left`,
    resume: $localize`:@@mempool.reached.resume:Resume`,
    pause: $localize`:@@mempool.reached.pause:Pause`,
    next: $localize`:@@mempool.reached.next:Waiting for the next one…`,
    nothing: $localize`:@@mempool.reached.nothing:Nothing to show right now.`,
    link: $localize`:@@mempool.reached.link:connection`,
    links: $localize`:@@mempool.reached.links:connections`,
    unknown: $localize`:@@mempool.reached.unknown:Not known`,
    always: $localize`:@@mempool.reached.always:Always`,
    allowed: $localize`:@@mempool.reached.allowed:If the sender allowed it`,
  };
  overview: any = null;
  overviewError = false;
  loadingOverview = false;
  activeLifecycle: any = null;
  loadingSearch = false;
  /** A failed check is never the same as a transaction our node has not seen. */
  searchError: 'mistyped' | 'unseen' | 'unavailable' | null = null;
  searchTxid = '';
  sightings: Sighting[] = [];
  /** What the list showed when it was paused. */
  paused: Sighting[] | null = null;
  dots: PeerDot[] = [];
  reach = 80;
  stream: 'off' | 'connecting' | 'open' | 'lost' = 'off';
  /** Connected, but nothing has come in for a while. */
  quiet = false;
  private quietTimer?: ReturnType<typeof setTimeout>;
  /** The live list lost its connection at least once, so it may leave some out. */
  private missed = false;
  private revision = 0;
  private searchRevision = 0;
  private overviewRequest?: Subscription;
  private searchRequest?: Subscription;
  private network?: Subscription;
  private source: EventSource | null = null;

  constructor(@Inject(HttpClient) private http: HttpClient, @Inject(StateService) private state: StateService, @Inject(ChangeDetectorRef) private cdr: ChangeDetectorRef) {}

  ngOnInit(): void {
    let emitted = false;
    this.network = this.state.networkChanged$.subscribe(() => { emitted = true; this.refreshAll(); });
    if (!emitted) { this.refreshAll(); }
  }

  ngOnDestroy(): void {
    this.revision++;
    this.clearSearch();
    this.overviewRequest?.unsubscribe();
    this.network?.unsubscribe();
    this.source?.close();
    clearTimeout(this.quietTimer);
  }

  refreshAll(): void {
    const revision = ++this.revision;
    this.overviewRequest?.unsubscribe();
    this.clearSearch();
    this.overview = null; this.overviewError = false; this.dots = []; this.sightings = []; this.paused = null; this.missed = false;
    this.loadingOverview = true;
    this.overviewRequest = this.http.get<any>(this.url('overview')).pipe(timeout(WAIT_MS)).subscribe({
      next: (value) => {
        if (revision !== this.revision) { return; }
        this.overview = value; this.loadingOverview = false;
        this.dots = peerDots(value?.transport);
        this.reach = Math.max(80, ...this.dots.map((dot) => Math.hypot(dot.x, dot.y) + 10));
        const recent = (value?.recent_propagation_sample ?? []).map((record: any) => sightingOf(record?.events?.[record.events.length - 1])).filter(Boolean);
        this.sightings = [...this.sightings, ...recent].slice(0, 20);
        this.cdr.markForCheck();
      },
      error: () => {
        if (revision !== this.revision) { return; }
        this.overviewError = true; this.loadingOverview = false;
        this.cdr.markForCheck();
      },
    });
    this.listen(revision);
    this.cdr.markForCheck();
  }

  private listen(revision: number): void {
    this.source?.close(); this.source = null; this.stream = 'off';
    clearTimeout(this.quietTimer); this.quiet = false;
    if (!this.state.isBrowser || typeof EventSource === 'undefined') { return; }
    const network = this.state.network || this.state.env.ROOT_NETWORK || 'mainnet';
    const say = (stream: 'open' | 'lost'): void => {
      if (revision !== this.revision) { return; }
      this.missed ||= stream === 'lost' && this.stream === 'open';
      this.stream = stream;
      this.waitForNext(stream === 'open');
      this.cdr.markForCheck();
    };
    this.stream = 'connecting';
    this.source = new EventSource(this.url('stream'));
    this.source.onopen = () => say('open');
    this.source.onerror = () => say('lost');
    this.source.addEventListener('intelligence.relay.transaction', (message: MessageEvent) => {
      if (revision !== this.revision) { return; }
      try {
        const event = JSON.parse(message.data), sighting = event.network === network ? sightingOf(event) : null;
        if (sighting) { this.sightings = [sighting, ...this.sightings].slice(0, 20); this.waitForNext(true); this.cdr.markForCheck(); }
      } catch { /* A malformed frame is skipped. */ }
    });
  }

  private waitForNext(open: boolean): void {
    clearTimeout(this.quietTimer);
    this.quiet = false;
    if (open) { this.quietTimer = setTimeout(() => { this.quiet = true; this.cdr.markForCheck(); }, QUIET_MS); }
  }

  private url(path: string): string {
    const env = this.state.env, network = this.state.network;
    const origin = this.state.isBrowser ? '' : `${env.NGINX_PROTOCOL}://${env.NGINX_HOSTNAME}:${env.NGINX_PORT}`;
    return `${origin}${network && network !== env.ROOT_NETWORK ? '/' + network : ''}/api/v1/intelligence/relay/${path}`;
  }

  private clearSearch(): void {
    this.searchRevision++;
    this.searchRequest?.unsubscribe();
    this.activeLifecycle = null; this.searchError = null; this.loadingSearch = false;
  }

  editTxid(value: string): void { this.clearSearch(); this.searchTxid = value; this.cdr.markForCheck(); }

  /** A whole ID that is pasted needs no second click. */
  pasted(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text').trim() ?? '';
    if (TXID.test(text)) { event.preventDefault(); this.inspectEvent(text); }
  }

  loadSampleTx(): void {
    const txid = this.overview?.recent_propagation_sample?.[0]?.txid;
    if (txid) { this.inspectEvent(txid); }
  }

  inspectEvent(txid: string): void { this.editTxid(txid); this.searchTx(); }

  searchTx(): void {
    this.clearSearch();
    const txid = this.searchTxid.trim();
    if (!TXID.test(txid)) { this.searchError = 'mistyped'; this.cdr.markForCheck(); return; }
    const revision = this.searchRevision;
    this.loadingSearch = true;
    const settle = (seen: any, error: 'unseen' | 'unavailable' | null): void => {
      if (revision !== this.searchRevision) { return; }
      this.activeLifecycle = seen; this.searchError = error; this.loadingSearch = false;
      this.cdr.markForCheck();
    };
    this.searchRequest = this.http.get<any>(this.url('transactions/' + txid)).pipe(timeout(WAIT_MS)).subscribe({
      next: (value) => {
        const whole = value?.txid?.toLowerCase() === txid.toLowerCase() && Array.isArray(value.events) && value.events.some(sightingOf);
        settle(whole ? value : null, whole ? null : 'unavailable');
      },
      error: (error) => settle(null, error?.status === 404 && error.error?.stage === 'transaction-not-observed' ? 'unseen' : 'unavailable'),
    });
    this.cdr.markForCheck();
  }

  pause(): void { this.paused = this.paused ? null : this.sightings; this.cdr.markForCheck(); }

  get countOnly(): boolean { return countsOnly(this.overview?.transport); }
  get shown(): Sighting[] { return (this.paused ?? this.sightings).slice(0, SHOWN); }
  get steps(): Sighting[] { return (this.activeLifecycle?.events ?? []).map((event: any) => sightingOf(event)).filter(Boolean); }
  get latest(): Sighting | null { return this.steps[this.steps.length - 1] ?? null; }
  get gaps(): boolean {
    const collection = this.overview?.collection;
    return this.missed || (!!collection && (collection.status !== 'observing' || collection.dropped_events > 0));
  }
  get streamWord(): string {
    if (this.paused) { return $localize`:@@mempool.reached.paused:Paused`; }
    if (this.quiet) { return $localize`:@@mempool.reached.delayed:Delayed`; }
    return { off: $localize`:@@mempool.reached.not-live:Not live`, connecting: $localize`:@@mempool.reached.connecting:Connecting`, open: $localize`:@@mempool.reached.live:Live`, lost: $localize`:@@mempool.reached.reconnecting:Reconnecting` }[this.stream];
  }
  keyOf(_: number, tx: Sighting): string { return tx.txid + tx.at + tx.present; }
}
