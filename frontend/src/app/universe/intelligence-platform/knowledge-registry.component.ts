import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef, Optional } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, distinctUntilChanged, map, startWith, timeout } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';
import { ApiService } from '@app/services/api.service';
import { StateService } from '@app/services/state.service';
import { ThemeService } from '@app/services/theme.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { checkedKnowledgeAudit, checkedKnowledgeLabels, KnowledgeAudit, KnowledgeLabel } from './knowledge-evidence';
import { arrange, findNames, logoOf, miningNow, MiningNow, NameProof, proofOf, slugOf } from './knowledge-names';

const FIRST_SHOWN = 24;

@Component({
  selector: 'app-knowledge-registry',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container-xl wn-page">
      <h1 i18n="@@mempool.known.who-is-who">Who is who</h1>
      <p class="wn-sub" i18n="@@mempool.known.names-we-can-recognise-on-bitcoin">Names we can recognise on Bitcoin.</p>

      <div class="wn-card wn-wait" *ngIf="loading" role="status"><span class="wn-ring" aria-hidden="true"></span><ng-container i18n="@@mempool.common.loading">Loading…</ng-container></div>
      <div class="wn-card wn-wait" *ngIf="loadError || auditError">
        <span role="alert" i18n="@@mempool.common.off">Not available right now.</span>
        <button type="button" class="wn-button" (click)="reload()" i18n="@@mempool.common.try-again">Try again</button>
      </div>

      <ng-container *ngIf="labels.length">
        <input class="wn-search" type="search" placeholder="Name or address" i18n-placeholder="@@mempool.known.name-or-address" aria-label="Find a name or address" i18n-aria-label="@@mempool.known.find-a-name-or-address" autocomplete="off" [ngModel]="searchFilter" (ngModelChange)="search($event)">
        <p class="wn-card wn-wait" *ngIf="!now.length && !others.length" role="status" i18n="@@mempool.known.nobody-we-know">Nobody we know.</p>

        <section *ngIf="now.length">
          <h2 i18n="@@mempool.known.mining-this-week">Mining this week</h2>
          <ul class="wn-grid big"><ng-container *ngTemplateOutlet="tiles; context: { $implicit: now }"></ng-container></ul>
        </section>
        <section *ngIf="others.length">
          <h2 *ngIf="now.length" i18n="@@mempool.known.others">Others</h2>
          <ul class="wn-grid"><ng-container *ngTemplateOutlet="tiles; context: { $implicit: others | slice:0:visibleCount }"></ng-container></ul>
          <button type="button" class="wn-button wn-all" *ngIf="others.length > visibleCount" (click)="showMore()" i18n="@@mempool.known.show-all-n">Show all {{ others.length | number }}</button>
        </section>
      </ng-container>

      <ng-template #tiles let-list>
        <ng-container *ngFor="let label of list; trackBy: trackById">
          <li>
            <button type="button" class="wn-tile" [attr.id]="'name-' + label.label_id" [attr.aria-expanded]="selectedEvidence === label" (click)="toggle(label)">
              <span class="wn-logo"><img *ngIf="poolLogo(label) as logo; else letter" [src]="logo" alt="" width="40" height="40" loading="lazy" (error)="noLogo(label)"><ng-template #letter><b aria-hidden="true">{{ label.name.charAt(0) }}</b></ng-template></span>
              <span class="wn-name">{{ label.name }}</span>
              <small *ngIf="shareOf(label) as share" i18n="@@mempool.known.n-of-blocks">{{ share }} of blocks</small>
              <small *ngIf="label.category !== 'mining_pool'">{{ humanise(label.category) }}</small>
              <small class="wn-unsure" *ngIf="label.status !== 'verified'">{{ humanise(label.status) }}</small>
            </button>
          </li>
          <li class="wn-open" *ngIf="selectedEvidence === label">
            <div class="wn-top"><h3>{{ label.name }}</h3><button type="button" class="wn-close" aria-label="Close" i18n-aria-label="@@ngb.alert.close" (click)="close()"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
            <ng-container *ngIf="proof as known">
              <ng-container *ngIf="known.marks.length"><h4 i18n="@@mempool.known.signs-its-blocks">Signs its blocks</h4><p class="wn-chips"><code *ngFor="let mark of known.marks">{{ mark }}</code></p></ng-container>
              <ng-container *ngIf="known.addresses.length"><h4 i18n="@@mempool.known.gets-paid-at">Gets paid at</h4>
                <p class="wn-addresses"><a *ngFor="let address of known.addresses | slice:0:(allAddresses ? known.addresses.length : 4)" [routerLink]="['/address' | relativeUrl, address]">{{ address }}</a></p>
                <button type="button" class="wn-button" *ngIf="!allAddresses && known.addresses.length > 4" (click)="allAddresses = true" i18n="@@mempool.known.show-all-n">Show all {{ known.addresses.length }}</button>
              </ng-container>
              <p *ngFor="let note of known.notes">{{ note }}</p>
              <p class="wn-actions">
                <a class="wn-button main" *ngIf="blocksPage(label) as slug" [routerLink]="['/mining/pool' | relativeUrl, slug]" i18n="@@mempool.known.see-its-blocks">See its blocks</a>
                <ng-container *ngFor="let reference of known.references">
                  <a class="wn-button" *ngIf="referenceHref(reference) as href; else plain" [href]="href" target="_blank" rel="noopener noreferrer">{{ siteOf(href) }} <span aria-hidden="true">↗</span></a>
                  <ng-template #plain><code>{{ reference }}</code></ng-template>
                </ng-container>
                <span class="wn-sub" *ngIf="!known.references.length" i18n="@@mempool.known.no-public-link">No public link.</span>
              </p>
            </ng-container>
          </li>
        </ng-container>
      </ng-template>

      <details class="wn-fold" *ngIf="auditLog.length"><summary i18n="@@mempool.known.changes">Changes</summary>
        <ul><li *ngFor="let a of auditLog"><b>{{ humanise(a.action) }}</b> {{ a.evidence_summary }} <small>{{ a.timestamp_utc | date:'mediumDate' }}, {{ a.actor_id }}</small></li></ul>
      </details>
    </div>
  `,
  styles: [`
    .wn-page { padding-block: var(--u-space-5) var(--u-space-7); }
    .wn-page h1 { margin: 0; }
    .wn-page h2 { font-size: 1rem; margin: var(--u-space-5) 0 var(--u-space-3); }
    .wn-sub { color: var(--u-text-secondary); }
    .wn-card { background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); margin: var(--u-space-4) 0; padding: var(--u-space-5); }
    .wn-wait { align-items: center; color: var(--u-text-secondary); display: flex; flex-direction: column; gap: var(--u-space-3); justify-content: center; min-height: 10rem; }
    .wn-ring { animation: wn-turn 1s linear infinite; border: 3px solid var(--u-border-strong); border-radius: 50%; border-top-color: var(--u-brand); height: 2rem; width: 2rem; }
    @keyframes wn-turn { to { transform: rotate(360deg); } }
    .wn-search { margin-bottom: var(--u-space-4); background: var(--u-surface-raised); border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); font-size: 1rem; max-width: 24rem; min-height: 2.75rem; padding: 0 var(--u-space-4); width: 100%; }
    .wn-search::placeholder { color: var(--u-text-secondary); opacity: 1; }
    .wn-grid { display: grid; gap: var(--u-space-3); grid-auto-flow: dense; grid-template-columns: repeat(auto-fill, minmax(min(calc(50% - var(--u-space-3)), 9.5rem), 1fr)); list-style: none; margin: 0; padding: 0; }
    .wn-grid > li { display: grid; min-width: 0; }
    .wn-tile { align-content: start; background: var(--u-surface-raised); border: 1px solid var(--u-border); border-radius: var(--u-radius-lg); color: var(--u-text-primary); display: grid; gap: var(--u-space-1); justify-items: center; padding: var(--u-space-3); text-align: center; }
    .big .wn-tile { padding: var(--u-space-4) var(--u-space-3); }
    .wn-tile:hover { background: var(--u-surface-hover); }
    .wn-tile[aria-expanded='true'] { border-color: var(--u-brand); box-shadow: inset 0 0 0 1px var(--u-brand); }
    .wn-tile small { color: var(--u-text-secondary); font-size: var(--u-text-sm); }
    .wn-tile .wn-unsure { color: var(--u-state-partial); font-weight: 600; }
    .wn-logo { align-items: center; background: var(--u-surface-sunken); border-radius: var(--u-radius-md); display: flex; height: 3.5rem; justify-content: center; width: 3.5rem; }
    .wn-logo img { object-fit: contain; }
    .wn-logo b { color: var(--u-text-secondary); font-size: 1.5rem; text-transform: uppercase; }
    .wn-name { font-weight: 600; max-width: 100%; overflow-wrap: anywhere; }
    .wn-grid > .wn-open { background: var(--u-surface-raised); border: 1px solid var(--u-brand); border-radius: var(--u-radius-lg); display: block; grid-column: 1 / -1; padding: var(--u-space-4); }
    .wn-top { align-items: start; display: flex; justify-content: space-between; }
    .wn-open h3 { font-size: 1.25rem; margin: 0; }
    .wn-open h4 { color: var(--u-text-secondary); font-size: var(--u-text-sm); font-weight: 400; margin: var(--u-space-3) 0 var(--u-space-1); }
    .wn-open p { margin: 0; }
    .wn-open code { background: var(--u-surface-sunken); border-radius: var(--u-radius-sm); color: var(--u-text-primary); overflow-wrap: anywhere; padding: 0.15rem 0.4rem; }
    .wn-chips, .wn-open .wn-actions { align-items: center; display: flex; flex-wrap: wrap; gap: var(--u-space-2); }
    .wn-open .wn-actions { margin-top: var(--u-space-4); }
    .wn-addresses a { align-items: center; display: flex; min-height: 2.75rem; overflow-wrap: anywhere; text-decoration: underline; word-break: break-all; }
    .wn-close { background: transparent; border: 0; border-radius: 50%; color: var(--u-text-primary); flex: none; height: 2.75rem; margin: -0.5rem -0.5rem 0 0; width: 2.75rem; }
    .wn-close svg { fill: none; height: 1.25rem; stroke: currentColor; stroke-linecap: round; stroke-width: 2; width: 1.25rem; }
    .wn-button { align-items: center; background: transparent; border: 1px solid var(--u-border-strong); border-radius: var(--u-radius-pill); color: var(--u-text-primary); display: inline-flex; font-weight: 600; gap: var(--u-space-1); min-height: 2.75rem; overflow-wrap: anywhere; padding: 0 var(--u-space-4); text-decoration: none; }
    .wn-button:hover { background: var(--u-surface-hover); }
    .wn-button.main { background: var(--u-brand); border-color: var(--u-brand); color: var(--u-brand-contrast); }
    .wn-all { margin-top: var(--u-space-4); }
    .wn-fold { border-top: 1px solid var(--u-border); margin-top: var(--u-space-5); }
    .wn-fold summary { cursor: pointer; font-weight: 600; min-height: 2.75rem; padding: 0.75rem 0; }
    @media (prefers-reduced-motion: reduce) { .wn-ring { animation-duration: 4s; } }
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
  private themeSubscription?: Subscription;
  private revision = 0;
  private destroyed = false;

  visibleCount = FIRST_SHOWN;

  /** The names on screen: pools finding blocks now, then the rest. */
  now: KnowledgeLabel[] = [];
  others: KnowledgeLabel[] = [];
  proof: NameProof | null = null;
  allAddresses = false;
  private active = new Map<string, MiningNow>();
  private withoutLogo = new Set<string>();

  showMore(): void { this.visibleCount = this.others.length; }

  search(value: string): void {
    this.searchFilter = value; this.clearChoice(); this.sort();
  }

  private sort(): void {
    ({ now: this.now, others: this.others } = arrange(findNames(this.labels, this.searchFilter), this.active));
  }

  toggle(label: KnowledgeLabel): void {
    const same = this.selectedEvidence === label;
    this.clearChoice();
    if (!same) { this.selectedEvidence = label; this.proof = proofOf(label); }
  }

  /** Closes the card and puts the keyboard back where it was opened. */
  close(): void {
    const id = this.selectedEvidence?.label_id;
    this.clearChoice();
    if (id) { document.getElementById('name-' + id)?.focus(); }
  }

  private clearChoice(): void { this.selectedEvidence = null; this.proof = null; this.allAddresses = false; }

  trackById(_: number, label: KnowledgeLabel): string { return label.label_id; }

  private miningOf(label: KnowledgeLabel): MiningNow | undefined {
    return label.category === 'mining_pool' ? this.active.get(slugOf(label.name)) : undefined;
  }

  shareOf(label: KnowledgeLabel): string | null {
    const share = this.miningOf(label)?.share;
    return share === undefined ? null : share < 0.01 ? 'Under 1%' : `${Math.round(share * 100)}%`;
  }

  blocksPage(label: KnowledgeLabel): string | null { return this.miningOf(label)?.slug ?? null; }

  siteOf(href: string): string { return new URL(href).hostname.replace(/^www\./, ''); }

  constructor(
    private api: IntelligenceApiService,
    private cdr: ChangeDetectorRef,
    private state: StateService,
    @Optional() private mining: ApiService = null,
    @Optional() private themes: ThemeService = null,
  ) {}

  ngOnInit(): void {
    this.themeSubscription = this.themes?.themeState$.subscribe(() => this.cdr.markForCheck());
    this.contextSubscription = this.state.networkChanged$.pipe(map(() => this.selectedNetwork()), startWith(this.selectedNetwork()), distinctUntilChanged()).subscribe(() => this.reload());
  }

  private selectedNetwork(): string { return this.state.network || this.state.env.ROOT_NETWORK || 'mainnet'; }

  /** "mining_pool" and "MINING_POOL" read as "Mining pool". */
  humanise(value: string | null | undefined): string {
    const text = String(value || '').replace(/[_-]+/g, ' ').trim().toLowerCase();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  /** The pool's own mark, by the same slug the mining pages use. */
  poolLogo(label: KnowledgeLabel): string | null {
    if (label.category !== 'mining_pool' || this.withoutLogo.has(label.label_id)) { return null; }
    return logoOf(label.name, (this.themes?.theme ?? 'default') === 'default');
  }

  /** No logo of its own, so its first letter stands in. */
  noLogo(label: KnowledgeLabel): void { this.withoutLogo.add(label.label_id); }

  referenceHref(value: string): string | null {
    try { const url=new URL(value);return ['https:','http:'].includes(url.protocol) ? url.href : null; } catch { return null; }
  }

  reload(): void {
    if (this.destroyed) { return; }
    this.subs.forEach(sub => sub.unsubscribe());this.subs=[];
    const revision=++this.revision, network=this.selectedNetwork();
    const current=(): boolean => !this.destroyed && revision===this.revision && network===this.selectedNetwork();
    this.labels=[];this.auditLog=[];this.clearChoice();this.visibleCount=FIRST_SHOWN;this.active=new Map();this.sort();
    this.loadError=null;this.auditError=null;
    this.loading = true;
    this.auditLoading = true;
    this.subs.push(
      this.api.getKnowledgeLabels$().pipe(timeout({first:10000})).subscribe({
        next: (res) => {
          if (!current()) { return; }
          try { this.labels=checkedKnowledgeLabels(res,network); }
          catch { this.labels=[];this.selectedEvidence=null;this.loadError='The selected network returned malformed or mismatched knowledge evidence.'; }
          this.sort();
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
    // Shares only add to the names, so the page says nothing when they are missing.
    if (this.mining) {
      this.subs.push(this.mining.listPools$('1w').pipe(timeout({first:20000})).subscribe({
        next: (res) => { if (current()) { this.active=miningNow(res?.body ?? res);this.sort();this.cdr.markForCheck(); } },
        error: () => {},
      }));
    }
    this.cdr.markForCheck();
  }

  ngOnDestroy(): void {
    this.destroyed=true;++this.revision;this.contextSubscription?.unsubscribe();this.themeSubscription?.unsubscribe();
    for (const sub of this.subs) {
      sub.unsubscribe();
    }
    this.subs=[];this.labels=[];this.auditLog=[];this.selectedEvidence=null;this.loading=false;this.auditLoading=false;
  }
}
