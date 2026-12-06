import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { classifyLoadFailure, loadFailureMessage } from '@app/shared/load-state';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import {
  PqsbFeedItem,
  PqsbFeedResponse,
  QuantumApiService,
} from './quantum.service';

interface LayoutFilterOption {
  readonly id: string | null;
  readonly label: string;
}

const LAYOUT_FILTERS: readonly LayoutFilterOption[] = [
  { id: null, label: 'All recognized' },
  { id: 'p2wsh-pins', label: '4-pin P2WSH' },
  { id: 'p2wsh-pins-88', label: '6-pin P2WSH' },
  { id: 'p2wsh-nopins-90', label: 'Unpinned 90' },
  { id: 'p2wsh-nopins-121', label: 'Unpinned 121' },
  { id: 'p2wsh-first', label: 'Early clamped' },
];

@Component({
  selector: 'app-quantum-pqsb',
  standalone: true,
  imports: [RelativeUrlPipe, CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intelligence-page container-xl pqsb-page">
      <header class="page-header mb-4">
        <div class="title-row d-flex flex-wrap align-items-center justify-content-between gap-2">
          <h1 class="m-0">Espresso PQSB-SegWit Activity</h1>
          <span class="badge pqsb-exp-badge">PQSB-SegWit · Experimental · Read-Only</span>
        </div>
        <p class="subtitle text-muted mt-2 mb-3">
          Verified Bitcoin mainnet P2WSH spends matching Espresso Systems Practical Quantum Safe Bitcoin SegWit layouts, indexed from Universe-owned chain data.
        </p>

        <nav class="nav nav-pills flex-wrap gap-2 pt-2 border-top border-secondary-subtle" aria-label="Quantum Readiness sections">
          <a class="nav-link" [routerLink]="'/intelligence/quantum' | relativeUrl">Overview</a>
          <a class="nav-link active" aria-current="page" [routerLink]="'/intelligence/quantum/pqsb' | relativeUrl">PQSB-SegWit</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/exposure' | relativeUrl">Script Cohorts</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/history' | relativeUrl">Reveal Timeline</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/audit' | relativeUrl">Public Audit</a>
          <a class="nav-link" [routerLink]="'/intelligence/quantum/migration' | relativeUrl">Migration Planner</a>
        </nav>
      </header>

      <div *ngIf="loading" class="text-center py-5 text-muted" role="status">
        <div class="spinner-border text-primary mb-2" role="status"></div>
        <div>Loading verified PQSB-SegWit mainnet feed...</div>
      </div>

      <div *ngIf="error" class="alert alert-danger my-3 d-flex flex-wrap align-items-center justify-content-between gap-2" role="alert">
        <span>{{ error }}</span>
        <button type="button" class="btn btn-sm btn-outline-light" (click)="reload()">Retry</button>
      </div>

      <ng-container *ngIf="!loading && feed">
        <!-- Coverage & Freshness Bar -->
        <section class="pqsb-card pqsb-coverage mb-4" aria-label="Index coverage and freshness">
          <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div class="d-flex flex-wrap align-items-center gap-2">
              <span class="pqsb-status-pill" [ngClass]="'status-' + feed.coverage.status">
                {{ coverageLabel(feed.coverage.status) }}
              </span>
              <span class="small">
                Bitcoin mainnet blocks
                <strong>{{ feed.coverage.startHeight | number }}</strong>
                to
                <strong>{{ feed.coverage.indexedTipHeight !== null ? (feed.coverage.indexedTipHeight | number) : 'starting' }}</strong>
                <ng-container *ngIf="feed.coverage.observedTipHeight !== null">
                  (chain tip {{ feed.coverage.observedTipHeight | number }}<ng-container *ngIf="feed.coverage.lagBlocks !== null">, lag {{ feed.coverage.lagBlocks | number }}</ng-container>)
                </ng-container>
              </span>
            </div>
            <div class="d-flex flex-wrap align-items-center gap-2">
              <span class="small text-muted">Rules: <code>{{ feed.rulesRevision }}</code></span>
              <span class="small text-muted" *ngIf="feed.coverage.lastSyncedAt">Updated {{ feed.coverage.lastSyncedAt | date: 'medium' }}</span>
              <button type="button" class="btn btn-sm btn-outline-primary" (click)="reload()" [disabled]="loadingMore">Refresh</button>
            </div>
          </div>
          <p class="small text-warning mt-2 mb-0" *ngIf="feed.coverage.status === 'syncing'">
            Initial backfill or tip catch-up is in progress. Counts reflect only blocks indexed so far, not final totals.
          </p>
          <p class="small text-warning mt-2 mb-0" *ngIf="feed.coverage.gapNote">
            {{ feed.coverage.gapNote }}
          </p>
        </section>

        <!-- Summary Metric Cards -->
        <section class="row g-3 mb-4" aria-label="Recognized spend summary">
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="pqsb-card h-100">
              <div class="text-muted small">Recognized Spend Inputs</div>
              <div class="h4 my-1 pqsb-accent">{{ feed.summary.recognizedSpendInputs | number }}</div>
              <div class="small text-muted">Across {{ feed.summary.recognizedSpendTransactions | number }} confirmed transactions</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="pqsb-card h-100">
              <div class="text-muted small">Value in Recognized Inputs</div>
              <div class="h4 my-1">{{ formatBtcFromSats(feed.summary.recognizedInputValueSats) }} BTC</div>
              <div class="small text-muted">{{ formatSats(feed.summary.recognizedInputValueSats) }} sats (verified inputs only)</div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="pqsb-card h-100">
              <div class="text-muted small">Recognized Layouts</div>
              <div class="small mt-2 d-flex flex-wrap gap-1">
                <span class="pqsb-layout-chip" *ngFor="let entry of layoutBreakdown(feed.summary.byLayout)">
                  {{ entry.id }}: <strong>{{ entry.count | number }}</strong>
                </span>
                <span class="text-muted" *ngIf="layoutBreakdown(feed.summary.byLayout).length === 0">None indexed yet</span>
              </div>
            </div>
          </div>
          <div class="col-12 col-sm-6 col-lg-3">
            <div class="pqsb-card h-100">
              <div class="text-muted small">Excluded From Counts</div>
              <div class="h4 my-1">{{ feed.summary.unknownSegwitCandidatesExcluded | number }}</div>
              <div class="small text-muted">Unknown P2WSH layouts excluded; ordinary P2WSH and Legacy PQSB never counted</div>
            </div>
          </div>
        </section>

        <!-- Layout Filter Bar -->
        <section class="mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2" aria-label="Filter by layout">
          <div class="d-flex flex-wrap gap-2" role="group" aria-label="PQSB-SegWit layout filter">
            <button
              type="button"
              class="pqsb-filter-btn"
              *ngFor="let opt of layoutFilters"
              [class.active]="selectedLayout === opt.id"
              [attr.aria-pressed]="selectedLayout === opt.id"
              (click)="selectLayout(opt.id)"
            >
              {{ opt.label }}
            </button>
          </div>
          <span class="small text-muted">Showing {{ items.length | number }} verified spend inputs</span>
        </section>

        <!-- Feed Table -->
        <section class="pqsb-card mb-4" aria-labelledby="pqsb-feed-heading">
          <h2 id="pqsb-feed-heading" class="h5 mb-3">Verified PQSB-SegWit Spends</h2>

          <div *ngIf="items.length === 0" class="py-3 text-muted">
            <ng-container *ngIf="feed.coverage.status === 'syncing' || feed.coverage.status === 'incomplete'; else emptyComplete">
              No recognized spends in this filter yet while indexing completes.
            </ng-container>
            <ng-template #emptyComplete>
              No recognized PQSB-SegWit spends match the selected layout filter in the indexed range.
            </ng-template>
          </div>

          <div class="table-responsive" *ngIf="items.length > 0" tabindex="0" role="region" aria-label="Verified PQSB-SegWit spends table">
            <table class="table table-hover align-middle mb-0 pqsb-table">
              <thead>
                <tr>
                  <th scope="col">Block / Status</th>
                  <th scope="col">Spend Input</th>
                  <th scope="col">Funding Outpoint</th>
                  <th scope="col" class="text-end">Input Value</th>
                  <th scope="col" class="text-end">Tx Fee / Size</th>
                  <th scope="col">Verified Layout &amp; Attributed Estimate</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let item of items; trackBy: trackByEventKey">
                  <td>
                    <a [routerLink]="['/block/' | relativeUrl, item.blockHash]" class="fw-semibold">
                      {{ item.height | number }}
                    </a>
                    <div class="small text-muted">
                      Confirmed · {{ item.blockTime * 1000 | date: 'yyyy-MM-dd HH:mm' : 'UTC' }} UTC
                    </div>
                  </td>
                  <td class="mono-cell">
                    <a [routerLink]="['/tx/' | relativeUrl, item.txid]" [queryParams]="{ mode: 'details' }" [fragment]="'vin=' + item.vin" [title]="item.txid">
                      {{ shortHash(item.txid) }}
                    </a>
                    <span class="small text-muted"> #{{ item.vin }}</span>
                    <div class="mt-1">
                      <span class="badge pqsb-exp-badge-sm">PQSB-SegWit · Experimental</span>
                    </div>
                  </td>
                  <td class="mono-cell">
                    <a [routerLink]="['/tx/' | relativeUrl, item.funding.txid]" [queryParams]="{ mode: 'details' }" [fragment]="'vout=' + item.funding.vout" [title]="item.funding.txid + ':' + item.funding.vout">
                      {{ shortHash(item.funding.txid) }}:{{ item.funding.vout }}
                    </a>
                    <div class="small text-muted" *ngIf="item.funding.height !== null">
                      Funded in block {{ item.funding.height | number }}
                    </div>
                  </td>
                  <td class="text-end numeric-cell">
                    <div class="fw-semibold">{{ formatBtcFromSats(item.inputValueSats) }} BTC</div>
                    <div class="small text-muted">{{ formatSats(item.inputValueSats) }} sats</div>
                  </td>
                  <td class="text-end numeric-cell">
                    <div *ngIf="item.txFeeSats !== null">{{ formatSats(item.txFeeSats) }} sat</div>
                    <div class="small text-muted" *ngIf="item.txVsize !== null">{{ item.txVsize | number }} vB</div>
                  </td>
                  <td>
                    <div class="fw-semibold">{{ item.layoutTitle || item.layout }}</div>
                    <div class="small text-muted">
                      Verified: {{ item.checks.signatureChecksPassed }}/{{ item.checks.signatureChecksExpected }} BIP143 ECDSA · P2WSH hash · openings
                    </div>
                    <div class="small pqsb-estimate mt-1" *ngIf="item.attributedEstimate as est">
                      Espresso research estimate: <strong>Level {{ est.classicalForgeryLevelBits }}</strong>
                      ({{ est.forgerBoundPerTry }} classical/try<ng-container *ngIf="est.arrangementsLeft !== null">, {{ est.arrangementsLeft }} arrangements</ng-container>)
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="mt-3 text-center" *ngIf="nextCursor">
            <button type="button" class="btn btn-sm btn-outline-primary" (click)="loadMore()" [disabled]="loadingMore">
              {{ loadingMore ? 'Loading more...' : 'Load more recognized spends' }}
            </button>
          </div>
        </section>

        <!-- Expandable Methodology, Research Assumptions & References -->
        <details class="pqsb-card pqsb-methodology">
          <summary class="fw-semibold">
            Verification proof, Espresso research assumptions, exclusions, and primary references
          </summary>
          <div class="mt-3 small">
            <p><strong>What Bitcoin Universe Explorer verified:</strong> {{ feed.methodology.explorerVerified }}</p>
            <p><strong>Attributed classical forgery estimates (Espresso Systems research):</strong> {{ feed.methodology.espressoAttribution }}</p>
            <p><strong>Exclusions and unknown layouts:</strong> {{ feed.methodology.exclusions }}</p>
            <p class="mb-2"><strong>Primary references:</strong></p>
            <ul class="mb-0">
              <li *ngFor="let ref of feed.methodology.references">
                <a [href]="ref.url" target="_blank" rel="noopener noreferrer">{{ ref.label }}</a>
              </li>
            </ul>
          </div>
        </details>
      </ng-container>
    </div>
  `,
  styles: [`
    .nav-link {
      color: inherit;
      padding: 0.4rem 0.8rem;
      border-radius: 0.375rem;
    }
    .nav-link.active {
      background-color: var(--u-brand, #c40059);
      color: #ffffff;
    }
    .pqsb-exp-badge {
      background-color: var(--u-brand, #c40059);
      color: #ffffff;
      font-weight: 600;
      padding: 0.45rem 0.7rem;
    }
    .pqsb-exp-badge-sm {
      background-color: var(--u-brand, #c40059);
      color: #ffffff;
      font-weight: 500;
      font-size: 0.72rem;
    }
    .pqsb-card {
      background: var(--u-surface-elevated, var(--bs-tertiary-bg, rgba(128, 128, 128, 0.06)));
      border: 1px solid var(--u-border, rgba(128, 128, 128, 0.22));
      border-radius: 0.75rem;
      padding: 1rem 1.15rem;
    }
    .pqsb-accent {
      color: var(--u-brand, #c40059);
    }
    .pqsb-status-pill {
      display: inline-block;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
    }
    .status-complete {
      background: rgba(25, 135, 84, 0.18);
      color: var(--u-text-primary, inherit);
      border: 1px solid rgba(25, 135, 84, 0.5);
    }
    .status-syncing, .status-incomplete {
      background: rgba(255, 193, 7, 0.2);
      color: var(--u-text-primary, inherit);
      border: 1px solid rgba(255, 193, 7, 0.55);
    }
    .status-unavailable {
      background: rgba(220, 53, 69, 0.18);
      color: var(--u-text-primary, inherit);
      border: 1px solid rgba(220, 53, 69, 0.5);
    }
    .pqsb-layout-chip {
      padding: 0.15rem 0.5rem;
      border-radius: 999px;
      border: 1px solid var(--u-border, rgba(128, 128, 128, 0.25));
      font-size: 0.78rem;
    }
    .pqsb-filter-btn {
      min-height: 36px;
      padding: 0.3rem 0.75rem;
      border-radius: 999px;
      border: 1px solid var(--u-border, rgba(128, 128, 128, 0.28));
      background: transparent;
      color: inherit;
      font-size: 0.85rem;
      cursor: pointer;
    }
    .pqsb-filter-btn.active {
      background: var(--u-brand, #c40059);
      border-color: var(--u-brand, #c40059);
      color: #ffffff;
      font-weight: 600;
    }
    .pqsb-filter-btn:focus-visible, summary:focus-visible {
      outline: 2px solid var(--u-focus-ring, #c40059);
      outline-offset: 2px;
    }
    .pqsb-table {
      font-size: 0.9rem;
    }
    .mono-cell {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.84rem;
      white-space: nowrap;
    }
    .numeric-cell {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .pqsb-estimate {
      color: var(--u-text-secondary, inherit);
    }
    .pqsb-methodology summary {
      cursor: pointer;
    }
  `],
})
export class QuantumPqsbComponent implements OnInit, OnDestroy {
  readonly layoutFilters = LAYOUT_FILTERS;
  feed: PqsbFeedResponse | null = null;
  items: PqsbFeedItem[] = [];
  nextCursor: string | null = null;
  selectedLayout: string | null = null;
  loading = true;
  loadingMore = false;
  error: string | null = null;
  private sub = new Subscription();

  constructor(
    private api: QuantumApiService,
    private cd: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.loadPage(true);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  reload(): void {
    this.loadPage(true);
  }

  selectLayout(layoutId: string | null): void {
    if (this.selectedLayout === layoutId) {
      return;
    }
    this.selectedLayout = layoutId;
    this.loadPage(true);
  }

  loadMore(): void {
    if (!this.nextCursor || this.loadingMore) {
      return;
    }
    this.loadPage(false);
  }

  private loadPage(reset: boolean): void {
    if (reset) {
      this.loading = true;
      this.error = null;
    } else {
      this.loadingMore = true;
    }
    this.cd.markForCheck();

    const cursor = reset ? null : this.nextCursor;
    this.sub.add(
      this.api.getPqsbFeed$({ limit: 25, cursor, layout: this.selectedLayout }).subscribe({
        next: (data) => {
          this.feed = data;
          this.items = reset ? [...data.items] : [...this.items, ...data.items];
          this.nextCursor = data.nextCursor;
          this.loading = false;
          this.loadingMore = false;
          this.error = null;
          this.cd.markForCheck();
        },
        error: (err) => {
          this.error = loadFailureMessage(classifyLoadFailure(err));
          this.loading = false;
          this.loadingMore = false;
          this.cd.markForCheck();
        },
      })
    );
  }

  coverageLabel(status: string): string {
    switch (status) {
      case 'complete':
        return 'Indexed to tip';
      case 'syncing':
        return 'Syncing';
      case 'incomplete':
        return 'Incomplete coverage';
      default:
        return 'Unavailable';
    }
  }

  shortHash(hash: string): string {
    if (!hash || hash.length <= 16) {
      return hash;
    }
    return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
  }

  formatSats(satsStr: string | null | undefined): string {
    if (!satsStr || !/^\d+$/.test(satsStr)) {
      return '0';
    }
    return satsStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  formatBtcFromSats(satsStr: string | null | undefined): string {
    if (!satsStr || !/^\d+$/.test(satsStr)) {
      return '0.00000000';
    }
    const v = BigInt(satsStr);
    const whole = v / 100_000_000n;
    const frac = (v % 100_000_000n).toString().padStart(8, '0');
    return `${whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${frac}`;
  }

  layoutBreakdown(byLayout: Record<string, number> | null | undefined): { id: string; count: number }[] {
    if (!byLayout) {
      return [];
    }
    return Object.entries(byLayout)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => ({ id, count }));
  }

  trackByEventKey(_index: number, item: PqsbFeedItem): string {
    return item.eventKey;
  }
}
