/**
 * The legacy public single-address route, rendered through the shared
 * Portfolio Intelligence components in ephemeral single-address mode.
 * Nothing about the visit is stored: no vault record, no history entry.
 */

import { ChangeDetectionStrategy, Component, OnInit, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { readEphemeralEvidence } from '../data/read-ephemeral-evidence';
import { PortfolioV2ApiService } from '../data/portfolio-v2-api.service';
import { PortfolioSessionService } from '../stores/session.service';
import { PortfolioDataStateComponent } from '../shared/data-state.component';
import { atomicToDisplay, formatExact, maskedValue, truncateIdentifier } from '../shared/exact';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

import type {
  PortfolioSemanticActivityPage,
  PortfolioV2HoldingsPage,
  PortfolioV2SummaryResponse,
} from '@app/shared/universe-portfolio-v2.types';

@Component({
  selector: 'app-ephemeral-portfolio',
  standalone: true,
  imports: [RelativeUrlPipe, RouterLink, PortfolioDataStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <header class="head">
        <p class="crumb">
          <a [routerLink]="'/portfolio' | relativeUrl" i18n="@@universe.portfolio.ephemeral.back">Portfolio</a>
          <span> · </span>
          <span i18n="@@universe.portfolio.ephemeral.mode">Not saved yet</span>
        </p>
        <h1 class="address" i18n="@@universe.portfolio.ephemeral.address-title">Address portfolio</h1>
        <p class="mono">{{ session.valuesHidden() ? masked() : truncated() }}</p>
        <a class="save-cta" [routerLink]="'/portfolio/new' | relativeUrl" [state]="{ address: address() }">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          <span i18n="@@universe.portfolio.ephemeral.save">Save to my portfolio</span>
        </a>
      </header>

      @for (warning of warnings(); track $index) { <p role="note">{{ warning }}</p> }
      @if (failure(); as failure) {
        <p class="error" role="alert">{{ failure }}</p>
        <div class="retry-row">
          <button type="button" class="retry-btn" (click)="retry()" i18n="@@universe.portfolio.ephemeral.retry">Retry</button>
          <a [routerLink]="'/portfolio' | relativeUrl" i18n="@@universe.portfolio.ephemeral.back-home">Back to Portfolio</a>
        </div>
      } @else if (summary(); as summary) {
        @if (isIncomplete(summary)) {
          <div class="incomplete-banner" role="status">
            <div class="incomplete-copy">
              <strong i18n="@@universe.portfolio.ephemeral.incomplete-title">Balance and holdings are incomplete</strong>
              <p>
                @if (unresolvedCount(summary) > 0) {
                  <span>{{ unresolvedCount(summary) }} unresolved source{{ unresolvedCount(summary) === 1 ? '' : 's' }}. </span>
                }
                @if (summary.envelope?.chainTip === null) {
                  <span>Chain tip is unavailable. </span>
                }
                <span>Unknown does not mean empty; retry until all sources answer.</span>
              </p>
            </div>
            <button type="button" class="retry-btn" (click)="retry()" i18n="@@universe.portfolio.ephemeral.retry">Retry</button>
          </div>
        }
        <section class="hero">
          <div>
            <p class="label" i18n="@@universe.portfolio.ephemeral.value">Priced value</p>
            <p class="value">
              @if (session.valuesHidden()) { <span class="masked">{{ masked() }}</span> }
              @else if (isBalanceUnknown(summary)) { <span i18n="@@universe.portfolio.ephemeral.unknown-balance">Unknown</span> }
              @else if (isUnpriced(summary)) { <span i18n="@@universe.portfolio.ephemeral.unpriced">Unpriced</span> }
              @else { {{ formatExact(summary.valuation.pricedValue, 'en') }} <span class="quote">{{ summary.valuation.quoteCurrency }}</span> }
            </p>
            <p class="soft">
              <span>Holdings count: <strong>{{ holdingsCountLabel(summary) }}</strong></span>
              <span> · </span>
              <span>Checkpoint: <strong>{{ checkpointLabel(summary) }}</strong></span>
            </p>
          </div>
          <app-portfolio-data-state [state]="summary.aggregateState" />
        </section>

        <section aria-label="Holdings">
          <h2 i18n="@@universe.portfolio.ephemeral.holdings">Holdings</h2>
          @if (holdings(); as holdingsPage) {
            @if (holdingsPage.holdings.length > 0) {
              <table>
                <thead>
                  <tr>
                    <th scope="col" i18n="@@universe.portfolio.ephemeral.asset">Asset</th>
                    <th scope="col" i18n="@@universe.portfolio.ephemeral.quantity">Quantity</th>
                    <th scope="col" i18n="@@universe.portfolio.ephemeral.value">Value</th>
                    <th scope="col" i18n="@@universe.portfolio.ephemeral.state">State</th>
                  </tr>
                </thead>
                <tbody>
                  @for (entry of holdingsPage.holdings; track entry.holding.assetKey) {
                    <tr>
                      <td>{{ entry.holding.displayName ?? entry.holding.assetKey }}</td>
                      <td>{{ session.valuesHidden() ? masked() : quantityLabel(entry.holding.quantityAtomic, entry.holding.decimals) }}</td>
                      <td>{{ session.valuesHidden() ? masked() : (entry.holding.value !== undefined ? formatExact(entry.holding.value, 'en') : 'Unpriced') }}</td>
                      <td><app-portfolio-data-state [state]="entry.holding.sourceState" /></td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else if (isIncomplete(summary) || holdingsPage.sourceState !== 'proven') {
              <div class="unknown-state" role="status">
                <p class="soft">Holdings are unknown ({{ unresolvedCount(summary) }} unresolved source{{ unresolvedCount(summary) === 1 ? '' : 's' }}). Zero rows do not confirm an empty address.</p>
                <button type="button" class="retry-btn" (click)="retry()" i18n="@@universe.portfolio.ephemeral.retry">Retry</button>
              </div>
            } @else {
              <p class="soft" i18n="@@universe.portfolio.ephemeral.proven-empty-holdings">No holdings found across all verified sources.</p>
            }
          } @else if (isIncomplete(summary)) {
            <div class="unknown-state" role="status">
              <p class="soft">Holdings could not be read from all sources. Retry until complete.</p>
              <button type="button" class="retry-btn" (click)="retry()" i18n="@@universe.portfolio.ephemeral.retry">Retry</button>
            </div>
          }
        </section>

        <section aria-label="Recent activity">
          <h2 i18n="@@universe.portfolio.ephemeral.activity">Recent activity</h2>
          @if (activity(); as activity) {
            @if (activity.events.length > 0) {
              <p role="note">The latest ten accepted events are shown. Source or continuation limits are disclosed above.</p>
              <ul class="events">
                @for (event of activity.events.slice(0, 10); track event.eventId) {
                  <li>
                    <span class="event-desc">
                      {{ describe(event) }}
                      @if (eventTxid(event); as txid) {
                        <span> · </span>
                        <a class="mono" [routerLink]="txRoute(txid)">{{ session.valuesHidden() ? masked() : shortTxid(txid) }}</a>
                      }
                    </span>
                    @if (event.timestamp !== null) {
                      <time class="event-time">{{ formatTimestamp(event.timestamp) }}</time>
                    }
                  </li>
                }
              </ul>
            } @else if (isIncomplete(summary) || activity.sourceState !== 'proven') {
              <p class="soft" role="status" i18n="@@universe.portfolio.ephemeral.unknown-activity">Activity is unknown while sources remain unresolved. Retry to refresh.</p>
            } @else {
              <p class="soft" i18n="@@universe.portfolio.ephemeral.no-activity">No recent activity found across verified sources.</p>
            }
          } @else {
            <p class="soft" role="status" i18n="@@universe.portfolio.ephemeral.unknown-activity">Activity is unknown while sources remain unresolved. Retry to refresh.</p>
          }
        </section>
      } @else {
        <p role="status" i18n="@@universe.portfolio.ephemeral.loading">Loading…</p>
      }
    </div>
  `,
  styles: [
    `
      .wrap { max-width: 960px; margin: 0 auto; padding: 16px 8px; display: flex; flex-direction: column; gap: 18px; }
      .save-cta { align-items: center; background: var(--u-brand); border-radius: 999px; color: var(--u-brand-contrast); display: inline-flex; font-weight: 600; gap: 6px; margin-top: 12px; min-height: 44px; padding: 0 18px; text-decoration: none; transition: transform .15s ease, background-color .15s ease; }
      .save-cta:hover { background: var(--u-brand-hover); color: var(--u-brand-contrast); text-decoration: none; transform: translateY(-1px); }
      .save-cta:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
      @media (prefers-reduced-motion: reduce) { .save-cta { transition: none; transform: none !important; } }
      .crumb { font-size: 12.5px; color: var(--u-fg-soft, inherit); }
      .address { margin: 4px 0 0; font-size: 18px; }
      .mono { font-family: monospace; font-size: 13px; word-break: break-all; }
      .hero { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 18px 20px; border-radius: 14px; border: 1px solid var(--u-separator, rgba(0,0,0,0.08)); }
      .label { margin: 0; font-size: 12px; text-transform: uppercase; color: var(--u-fg-soft, inherit); }
      .value { margin: 4px 0 0; font-size: 28px; font-variant-numeric: tabular-nums; }
      .masked { letter-spacing: 2px; }
      table { width: 100%; border-collapse: collapse; font-size: 13.5px; font-variant-numeric: tabular-nums; }
      th, td { text-align: left; padding: 6px 4px; border-bottom: 1px solid var(--u-separator, rgba(0,0,0,0.06)); }
      .events { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13.5px; }
      .events li { display: flex; justify-content: space-between; gap: 12px; }
      .event-time { color: var(--u-fg-soft, inherit); font-size: 12px; }
      .error { color: var(--u-state-unavailable, currentColor); }
      .soft { font-size: 13px; color: var(--u-fg-soft, inherit); }
      .incomplete-banner, .unknown-state {
        display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
        padding: 12px 14px; border-radius: 10px; border: 1px solid var(--u-separator, currentColor);
        background: var(--u-surface-raised, transparent);
      }
      .incomplete-copy p { margin: 4px 0 0; font-size: 13px; color: var(--u-fg-soft, inherit); }
      .retry-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
      .retry-btn {
        min-height: 40px; padding: 6px 14px; border-radius: 8px; cursor: pointer; font: inherit; font-weight: 600;
        background: var(--u-brand); color: var(--u-brand-contrast); border: 1px solid transparent;
      }
      .retry-btn:focus-visible { outline: 2px solid var(--u-brand); outline-offset: 2px; }
    `,
  ],
})
export class EphemeralPortfolioComponent implements OnInit {
  readonly session = inject(PortfolioSessionService);
  private readonly api = inject(PortfolioV2ApiService);
  private readonly route = inject(ActivatedRoute);

  private readonly summarySignal = signal<PortfolioV2SummaryResponse | null>(null);
  private readonly holdingsSignal = signal<PortfolioV2HoldingsPage | null>(null);
  private readonly activitySignal = signal<PortfolioSemanticActivityPage | null>(null);
  private readonly failureSignal = signal('');
  readonly warnings = signal<readonly string[]>([]);

  readonly summary = this.summarySignal.asReadonly();
  readonly holdings = this.holdingsSignal.asReadonly();
  readonly activity = this.activitySignal.asReadonly();
  readonly failure = this.failureSignal.asReadonly();

  private readonly destroyRef = inject(DestroyRef);
  private readonly retryTrigger = new BehaviorSubject<number>(0);
  protected readonly address = signal('');
  private readonly chain = signal('bitcoin');

  ngOnInit(): void {
    combineLatest([
      this.route.paramMap.pipe(
        map(params => ({ chain: params.get('chain') ?? '', network: params.get('network') ?? '', address: params.get('address') ?? '' })),
        distinctUntilChanged((a, b) => a.chain === b.chain && a.network === b.network && a.address === b.address),
      ),
      this.retryTrigger,
    ]).pipe(
      switchMap(([{ chain, network, address }]) => {
        this.chain.set(chain || 'bitcoin');
        this.address.set(address);
        this.summarySignal.set(null);
        this.holdingsSignal.set(null);
        this.activitySignal.set(null);
        this.failureSignal.set('');
        this.warnings.set([]);
        if (!chain || !network || !address) return of({ error: 'A chain, network and address are required.' });
        return readEphemeralEvidence(this.api, chain, network, address).pipe(catchError(() => of({ error: 'The address evidence could not be read or did not match this address.' })));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(result => {
      if ('error' in result) { this.failureSignal.set(result.error); return; }
      this.summarySignal.set(result.summary);
      this.holdingsSignal.set(result.holdings);
      this.activitySignal.set(result.activity);
      this.warnings.set(result.warnings);
    });
  }

  retry(): void {
    this.retryTrigger.next(this.retryTrigger.value + 1);
  }

  unresolvedCount(summary: PortfolioV2SummaryResponse): number {
    const envelopeUnresolved = typeof summary.envelope?.unresolvedCount === 'number'
      ? Math.max(0, summary.envelope.unresolvedCount)
      : 0;
    const sourceUnresolved = Array.isArray(summary.envelope?.sources)
      ? summary.envelope.sources.filter(source => source.state !== 'proven').length
      : 0;
    return Math.max(envelopeUnresolved, sourceUnresolved);
  }

  isIncomplete(summary: PortfolioV2SummaryResponse): boolean {
    if (summary.aggregateState !== 'proven') { return true; }
    if (this.unresolvedCount(summary) > 0) { return true; }
    if (summary.envelope?.chainTip === null) { return true; }
    const nativeBalance = (summary as { nativeBalance?: unknown }).nativeBalance;
    if (nativeBalance === null) { return true; }
    return false;
  }

  isBalanceUnknown(summary: PortfolioV2SummaryResponse): boolean {
    if (!this.isIncomplete(summary)) { return false; }
    const val = summary.valuation;
    const hasHoldings = (this.holdings()?.holdings.length ?? 0) > 0;
    if (!val || val.pricedValue === null || val.pricedValue === undefined) { return true; }
    if (!hasHoldings && (val.pricedValue === '0' || val.pricedHoldingCount === 0)) { return true; }
    if (summary.envelope?.chainTip === null && !hasHoldings) { return true; }
    return false;
  }

  holdingsCountLabel(summary: PortfolioV2SummaryResponse): string {
    const count = this.holdings()?.holdings.length ?? 0;
    if (count === 0 && (this.isIncomplete(summary) || this.holdings()?.sourceState !== 'proven')) {
      return 'Unknown';
    }
    return String(count);
  }

  checkpointLabel(summary: PortfolioV2SummaryResponse): string {
    const tip = summary.envelope?.chainTip;
    if (!tip) {
      return 'Missing checkpoint proof';
    }
    return `Block ${tip.heightAtomic}`;
  }

  protected truncated(): string {
    return truncateIdentifier(this.address(), 14, 10);
  }

  protected quantityLabel(quantity: string | null, decimals?: number): string {
    if (quantity === null) return '-';
    if (decimals === undefined) return 'Decimals unknown';
    const display = atomicToDisplay(quantity, decimals);
    return display === null ? '-' : formatExact(display, 'en');
  }

  protected formatExact(value: string, locale: string): string {
    return formatExact(value, locale);
  }

  protected describe(event: PortfolioSemanticActivityPage['events'][number]): string {
    switch (event.eventType) {
      case 'receive':
        return $localize`:@@universe.portfolio.ephemeral.received:Received an incoming transfer.`;
      case 'send':
        return $localize`:@@universe.portfolio.ephemeral.sent:Sent an outgoing transfer.`;
      case 'internal-transfer':
        return $localize`:@@universe.portfolio.ephemeral.internal:Moved between its own outputs.`;
      case 'coinbase-reward':
        return $localize`:@@universe.portfolio.ephemeral.coinbase:Coinbase reward.`;
      default:
        return $localize`:@@universe.portfolio.ephemeral.unknown:Activity recorded.`;
    }
  }

  protected isUnpriced(summary: PortfolioV2SummaryResponse): boolean {
    const val = summary.valuation;
    if (!val || val.pricedValue === null || val.pricedValue === undefined) { return true; }
    return val.state === 'unpriced' || (val.pricedHoldingCount === 0 && val.unpricedHoldingCount > 0);
  }

  protected eventTxid(event: PortfolioSemanticActivityPage['events'][number]): string | null {
    const candidate = (event as { txid?: unknown; transactionId?: unknown }).txid
      ?? (event as { transactionId?: unknown }).transactionId
      ?? (typeof event.eventId === 'string' ? event.eventId.split(':')[0] : null);
    return typeof candidate === 'string' && /^[0-9a-f]{64}$/i.test(candidate) ? candidate : null;
  }

  protected txRoute(txid: string): string[] {
    const c = this.chain();
    return c === 'dogecoin' || c === 'zcash' ? ['/', c, 'tx', txid] : ['/tx', txid];
  }

  protected shortTxid(txid: string): string {
    return truncateIdentifier(txid, 8, 6);
  }

  protected formatTimestamp(value: string): string {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? value : new Date(ms).toLocaleString();
  }

  protected masked(): string {
    return maskedValue();
  }
}
