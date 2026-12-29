import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Input, OnChanges, OnDestroy, OnInit, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { defer, finalize, Subscription, timeout } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { atomicBtc, checkedReconstruction, UtxoReconstructionView } from './utxo-reconstruction-view';
import { checkedReconstructionV5, UtxoReconstructionV5View } from './utxo-reconstruction-v5-view';
import { checkedReconstructionV4, UtxoReconstructionV4View } from './utxo-reconstruction-v4-view';
import { checkedReconstructionV3, UtxoReconstructionV3View } from './utxo-reconstruction-v3-view';
import { checkedReconstructionV2, UtxoReconstructionV2View } from './utxo-reconstruction-v2-view';

@Component({
  selector: 'app-utxo-reconstruction', standalone: true, imports: [CommonModule, RouterModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="recon" aria-label="Coins held">
      <p class="recon-lede">{{ lede }}</p>
      <div class="recon-controls">
        <label for="reconstruction-version" class="recon-label">Method</label>
        <select id="reconstruction-version" class="form-select form-select-sm recon-select" [value]="version" (change)="selectVersion($any($event.target).value)" [disabled]="pending || view?.status === 'PARTIAL'">
          <option value="v5">Confirmed coins</option>
          <option value="v1">Quick</option>
          <option value="v2">Careful</option>
          <option value="v3">Thorough</option>
          <option value="v4">Most thorough</option>
        </select>
        <button class="btn btn-primary" (click)="start()" [disabled]="pending || view?.status === 'PARTIAL'">{{ view ? 'Start over' : 'Start' }}</button>
        <button *ngIf="view?.status === 'PARTIAL'" class="btn btn-primary" (click)="advance()" [disabled]="pending">{{ error ? 'Try again' : 'Next page' }}</button>
        <button *ngIf="v5View?.result" class="btn btn-outline-secondary" (click)="advance()" [disabled]="pending">Check pending again</button>
        <button *ngIf="view || pending" class="btn btn-outline-secondary" (click)="cancel()">Cancel</button>
      </div>
      <p *ngIf="pending" class="recon-reading" role="status"><span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Reading…</p>
      <div *ngIf="error || stopReason" class="alert alert-warning recon-alert" role="alert">
        <strong>{{ plain(error || stopReason) }}</strong>
        <details class="recon-why"><summary>Details</summary><p class="text-break">{{ error || stopReason }}</p></details>
      </div>
      <div *ngIf="view" class="recon-body">
        <div class="recon-status">
          <span class="recon-chip" [attr.data-state]="view.status">{{ statusLabel }}</span>
          <span class="recon-step">{{ stepLabel }}</span>
        </div>
        <div class="progress recon-bar" role="progressbar" aria-label="Progress" [attr.aria-valuenow]="progressPct" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-bar" [style.width.%]="progressPct"></div>
        </div>
        <p *ngIf="view.status === 'PARTIAL' && !error && !pending" class="recon-hint">Press Next page to keep going.</p>
        <div *ngIf="view.result" class="recon-result">
          <div class="recon-total">
            <div><span class="recon-total-n">{{ view.result.outputCount | number }}</span>&ngsp;<span class="recon-total-l">coins</span></div>
            <div><span class="recon-total-n">{{ btc(view.result.balanceAtomic) }}</span>&ngsp;<span class="recon-total-l">BTC</span></div>
          </div>
          <p *ngIf="v5View as v5" class="recon-hint">{{ pendingNote(v5) }}</p>
          <div tabindex="0" role="region" aria-label="Coins held, scroll horizontally" class="table-responsive">
            <table class="table recon-table"><thead><tr><th>Coin</th><th class="text-right">Amount</th><th>When</th></tr></thead><tbody>
              <tr *ngFor="let output of visibleOutputs"><td class="recon-coin"><a [routerLink]="txPath(output.txid)" [title]="output.txid + ':' + output.vout">{{ output.txid.slice(0, 8) }}…{{ output.txid.slice(-6) }}:{{ output.vout }}</a></td>
                <td class="text-right text-nowrap">{{ btc(output.valueAtomic) }} <small>BTC</small></td><td class="text-nowrap">{{ output.status.confirmed ? 'Block ' + (output.status.block_height | number) : 'Pending' }}<ng-container *ngIf="leaving(output)"> · being spent</ng-container></td></tr>
            </tbody></table>
          </div>
          <p class="recon-hint">Showing {{ visibleOutputs.length | number }} of {{ view.result.outputCount | number }} coins.</p>
          <button class="btn btn-outline-secondary btn-sm" *ngIf="visibleOutputs.length < view.result.outputCount" (click)="showMore()">Show more</button>
        </div>
        <details class="recon-proof small text-break"><summary>Proof details</summary>
        <p><strong>{{ view.status }}</strong> {{ view.reason }}</p>
        <p>Phase: {{ view.progress.phase }}. Confirmed transactions: {{ view.progress.confirmedTransactionsProcessed | number }} / {{ view.progress.confirmedTransactionsExpected | number }}.
          <ng-container *ngIf="exactView as exact">Mempool transactions: {{ exact.progress.mempoolTransactionsProcessed | number }} / {{ exact.progress.mempoolTransactionsExpected === null ? 'not acquired' : (exact.progress.mempoolTransactionsExpected | number) }}.</ng-container>
          Verified outputs: {{ view.progress.verifiedOutputs | number }} / {{ view.progress.candidateOutputs | number }}.</p>
        <p *ngIf="v3View as v3">{{ version.toUpperCase() }} page limit: {{ v3.progress.pageLimit }} transactions. Confirmed epoch: {{ v3.progress.confirmedEpoch }}.
          Confirmed tail: {{ v3.progress.confirmedTailTransactionsProcessed }} / {{ v3.progress.confirmedTailTransactionsExpected === null ? 'not acquired' : v3.progress.confirmedTailTransactionsExpected }}.
          Mempool epoch: {{ v3.progress.mempoolEpoch }}. Closed live tail checkpoint: {{ v3.confirmedTailAnchor?.checkpoint?.blockHash || 'not closed' }}.
          Latest observed shared tip: {{ v3.latestObservedTip.blockHeight }} / {{ v3.latestObservedTip.blockHash }}. Final mempool checkpoint: {{ v3.mempoolAnchor?.checkpoint?.blockHash || 'not acquired' }}.</p>
        <div *ngIf="v4View as v4" class="small text-break">
          <p>Global mempool proof: {{ v4.globalMempoolProof.mode }}. {{ v4.globalMempoolProof.fallbackReason }}
            Verified unrelated transitions: {{ v4.globalMempoolProof.transitionCount }} / {{ v4.globalMempoolProof.maximumTransitions }}.
            Observed global mempool: {{ v4.globalMempoolProof.transactionCount === null ? 'not acquired' : v4.globalMempoolProof.transactionCount }} transactions.
            Transaction proof capacity: {{ v4.globalMempoolProof.maximumTransactions }} transactions.</p>
          <p *ngIf="v4.globalMempoolProof.mode === 'strict-global-fallback'">Retained transaction proofs: none.
            Retained fallback metadata: {{ v4.globalMempoolProof.retainedBytes }} bytes.</p>
          <p *ngIf="v4.globalMempoolProof.mode === 'irrelevant-delta-proof'">Retained transaction proofs: {{ v4.globalMempoolProof.transactionCount }}.
            Retained proof state includes transaction proofs and metadata.</p>
          <p *ngIf="v4.globalMempoolProof.mode === 'uninitialized'">Transaction proofs have not been acquired.</p>
          <p>Global state accounting: {{ v4.globalMempoolProof.retainedBytes }} / {{ v4.globalMempoolProof.maximumRetainedBytes }} bytes.</p>
          <p>Only independently proved unrelated global changes can retain output verification. Relevant, unknown or over-bound changes reset final progress; strict fallback may remain partial under churn.</p>
          <p *ngIf="v4.globalMempoolProof.verifiedOutputContext as proof">Current verified output context: {{ proof.identity }};
            {{ proof.outputCount }} checked outputs; ordered output digest {{ proof.outpointsSha256 }}.</p>
        </div>
        <p *ngIf="v3View?.confirmedTailAnchor as tail">Closed live confirmed observation: {{ tail.chainStats.tx_count }} transactions;
          {{ tail.chainStats.funded_txo_count }} funded outputs / {{ tail.chainStats.spent_txo_count }} spent outputs;
          exact funded {{ tail.chainStats.funded_txo_sum }} sat / spent {{ tail.chainStats.spent_txo_sum }} sat.
          This includes the original prefix and the closed tail; mempool and output verification remain separate.</p>
        <p *ngIf="view.reason === 'CONFIRMED_TAIL_CHANGED'">The live confirmed tail changed. The closed original prefix is retained; tail, mempool verification and eligible outputs were cleared. Continue explicitly to reconcile the new confirmed head.</p>
        <p *ngIf="v2View">V2 page limit: {{ v2View.progress.pageLimit }} transactions. Mempool epoch: {{ v2View.progress.mempoolEpoch }}.</p>
        <p *ngIf="view.reason === 'MEMPOOL_CHANGED'">Mempool changed. Confirmed progress is retained; mempool verification and eligible outputs were cleared. Continue explicitly to acquire a new mempool anchor.</p>
        <p *ngIf="view.reason === 'FINAL_TIP_CHANGED'">The final shared tip changed. Confirmed progress is retained; final verification and eligible outputs were cleared. Continue explicitly to acquire a new tip and mempool anchor.</p>
        <p *ngIf="v2View as v2">Original confirmed anchor: {{ v2.confirmedAnchor.blockHeight }} · {{ v2.confirmedAnchor.blockHash }}. Latest observed shared tip: {{ v2.latestObservedTip.blockHeight }} · {{ v2.latestObservedTip.blockHash }}. Final mempool checkpoint: {{ v2.mempoolAnchor?.checkpoint?.blockHash || 'not acquired' }}. Continuity of the original anchor is verified by the selected source; tip growth alone does not prove final output closure.</p>
        <p class="small text-break">Selected network: {{ view.network }}. Observed block {{ confirmedSource.blockHeight }}: <code>{{ confirmedSource.blockHash }}</code>.
          Source: <code>{{ confirmedSource.sourceId }}</code>. Mempool identity: <code>{{ mempoolIdentity }}</code>.
          Observed {{ view.observedAt }}; session expires {{ view.expiresAt }}.</p>
        <details class="small text-break mb-3"><summary>Source identity</summary>
          <p>Genesis: <code>{{ confirmedSource.genesisHash }}</code>. Script: <code>{{ confirmedSource.scriptPubKey }}</code>.
            Verified {{ confirmedSource.verifiedAt }}.</p><p *ngIf="confirmedSource.signetChallenge">Signet challenge: <code>{{ confirmedSource.signetChallenge }}</code>.</p>
        </details>
        <p *ngIf="view.status === 'PARTIAL'">Partial reconstruction. No eligible output list or complete balance has been established.</p>
        <p *ngIf="view.status === 'INVALIDATED' || view.status === 'BLOCKED'">Restart explicitly after the source is stable and available. Prior progress does not establish eligible outputs.</p>
          <div *ngIf="view.result">
          <p *ngIf="!v5View">Complete at the observed source tip and mempool identity; subsequent blocks or mempool changes require a new read.</p>
          <p *ngIf="v5View as v5">Complete for confirmed transactions at block {{ v5.latestObservedTip.blockHeight }}. Waiting transactions: {{ v5.pending?.state }}, never proven complete.</p>
          <p>{{ view.result.outputCount | number }} outputs. Exact balance: {{ view.result.balanceAtomic }} sat ({{ btc(view.result.balanceAtomic) }} BTC).</p>
          </div>
        </details>
      </div>
    </section>`,
})
export class UtxoReconstructionComponent implements OnInit, OnChanges, OnDestroy {
  @Input() address = '';
  @Input() nativeSourceState: 'idle' | 'loading' | 'complete' | 'limit' | 'unavailable' = 'unavailable';
  view: UtxoReconstructionView | UtxoReconstructionV2View | UtxoReconstructionV3View | UtxoReconstructionV4View | UtxoReconstructionV5View | null = null;
  /** The other methods pin the whole mempool, which mainnet never holds still for. */
  version: 'v1' | 'v2' | 'v3' | 'v4' | 'v5' = 'v5';
  pending = false;
  error: string | null = null;
  private network: string;
  private request?: Subscription;
  private readonly subscriptions = new Subscription();
  private revision = 0;
  private destroyed = false;
  private shown = 100;
  readonly btc = atomicBtc;

  constructor(private http: HttpClient, private state: StateService, private cd: ChangeDetectorRef) { this.network = state.network || state.env.ROOT_NETWORK || 'mainnet'; }
  get nativeReadDisclosure(): string {
    return this.nativeSourceState === 'complete' ? 'The native output read completed. This independent reconstruction retains its own anchors and progress.'
      : this.nativeSourceState === 'loading' ? 'The native output read is refreshing. This independent reconstruction retains its own anchors and progress.'
      : 'The native output list is unavailable.';
  }
  get v2View(): UtxoReconstructionV2View | null { return this.view?.schema === 'universe-address-utxo-reconstruction-v2' ? this.view : null; }
  get v3View(): UtxoReconstructionV3View | UtxoReconstructionV4View | null { return this.view?.schema === 'universe-address-utxo-reconstruction-v3' || this.view?.schema === 'universe-address-utxo-reconstruction-v4' ? this.view : null; }
  get v4View(): UtxoReconstructionV4View | null { return this.view?.schema === 'universe-address-utxo-reconstruction-v4' ? this.view : null; }
  get v5View(): UtxoReconstructionV5View | null { return this.view?.schema === 'universe-address-utxo-reconstruction-v5' ? this.view : null; }
  /** The methods that read confirmed and waiting transactions as one. */
  get exactView(): Exclude<UtxoReconstructionComponent['view'], UtxoReconstructionV5View> { return this.view && this.view.schema !== 'universe-address-utxo-reconstruction-v5' ? this.view : null; }
  leaving(output: object): boolean { return (output as { pendingSpend?: boolean }).pendingSpend === true; }
  pendingNote(view: UtxoReconstructionV5View): string {
    const { pending, result } = view, block = `As of block ${view.latestObservedTip.blockHeight.toLocaleString()}.`;
    if (!pending || pending.state === 'unverified') { return `${block} Pending payments could not be checked.`; }
    const parts = [
      ...(result.pendingSpendCount ? [`${atomicBtc(result.pendingSpendAtomic)} BTC being spent`] : []),
      ...(pending.receipts.length ? [`${atomicBtc(pending.receiptsAtomic)} BTC arriving`] : []),
    ];
    return `${block} ${parts.length ? 'Pending: ' + parts.join(', ') + '.' : 'No pending payments seen.'}${pending.state === 'partial' ? ' There may be more.' : ''}`;
  }
  get confirmedSource(): UtxoReconstructionView['source'] | UtxoReconstructionV2View['confirmedAnchor'] { return this.v5View?.confirmedAnchor || this.v3View?.confirmedAnchor || this.v2View?.confirmedAnchor || (this.view as UtxoReconstructionView)?.source; }
  get mempoolIdentity(): string { return this.v5View ? 'not needed' : this.v3View || this.v2View ? (this.v3View || this.v2View).mempoolAnchor?.identity || 'not acquired' : (this.view as UtxoReconstructionView)?.source.mempoolIdentity; }
  selectVersion(value: string): void {
    if (this.destroyed || this.pending || this.view?.status === 'PARTIAL' || !['v1', 'v2', 'v3', 'v4', 'v5'].includes(value)) { return; }
    this.abandon(); this.version = value as UtxoReconstructionComponent['version'];
  }
  get lede(): string {
    return this.nativeSourceState === 'limit' ? 'This address holds more coins than the quick list shows. Build the full list here, page by page.'
      : 'Rebuild this address\'s coin list straight from the chain, page by page.';
  }
  /** A stopped read explains itself through its reason; a partial one is still going. */
  get stopReason(): string | null {
    return this.view && (this.view.status === 'INVALIDATED' || this.view.status === 'BLOCKED') && this.view.reason ? this.view.reason : null;
  }
  get statusLabel(): string {
    switch (this.view?.status) {
      case 'COMPLETE_AT_OBSERVED_TIP': case 'COMPLETE_CONFIRMED': return 'Done';
      case 'PARTIAL': return 'In progress';
      case 'CANCELLED': return 'Cancelled';
      default: return 'Stopped';
    }
  }
  get stepLabel(): string {
    const p = this.view?.progress;
    if (!p) { return ''; }
    if (this.view.status === 'COMPLETE_AT_OBSERVED_TIP') { return 'Every coin checked'; }
    if (this.view.status === 'COMPLETE_CONFIRMED') { return 'Every confirmed coin checked'; }
    switch (p.phase as string) {
      case 'confirmed': return `Reading history · ${p.confirmedTransactionsProcessed.toLocaleString()} of ${p.confirmedTransactionsExpected.toLocaleString()} transactions`;
      case 'reconcile-confirmed': return 'Catching up with new blocks';
      case 'acquire-mempool': case 'mempool': return 'Reading pending transactions';
      case 'outspends': return `Checking each coin · ${p.verifiedOutputs.toLocaleString()} of ${p.candidateOutputs.toLocaleString()}`;
      default: return 'Finishing';
    }
  }
  /** History, pending and coin checks weigh equally in the bar. */
  get progressPct(): number {
    const p = this.view?.progress;
    if (!p) { return 0; }
    if (this.view.status === 'COMPLETE_AT_OBSERVED_TIP' || this.view.status === 'COMPLETE_CONFIRMED') { return 100; }
    const part = (done: number, total: number | null): number => total ? Math.min(1, done / total) : 0;
    const phase = p.phase as string;
    const history = part(p.confirmedTransactionsProcessed, p.confirmedTransactionsExpected);
    const pending = ['outspends', 'complete'].includes(phase) ? 1 : part(this.exactView?.progress.mempoolTransactionsProcessed ?? 0, this.exactView?.progress.mempoolTransactionsExpected ?? null);
    const coins = phase === 'complete' ? 1 : part(p.verifiedOutputs, p.candidateOutputs);
    return Math.round((history * 0.6 + pending * 0.15 + coins * 0.25) * 100);
  }
  /** Plain words for the reader; the exact source message stays under Details. */
  plain(message: string | null): string {
    const m = message || '';
    if (/mempool identit|mempool changed|moved during|identities differ|MEMPOOL_CHANGED|FINAL_TIP_CHANGED|GLOBAL_POOL/i.test(m)) {
      return 'Pending transactions are changing too fast to pin an exact list right now. Try again later.';
    }
    if (/session capacity/i.test(m)) { return 'Too many lists are being built right now. Try again in a minute.'; }
    if (/Address(?: mempool)? exceeds|retained memory|observation capacity|tail exceeds/i.test(m)) { return 'This address is too large to list here.'; }
    if (/abandoned|cancel/i.test(m)) { return 'Stopped. Nothing was kept.'; }
    if (/acquisition failed|unavailable|deadline|timed out|not ready/i.test(m)) { return 'This address\'s history could not be read right now. Try again in a moment.'; }
    if (/requires a supported public address/i.test(m)) { return 'This address type cannot be listed here.'; }
    return 'This list could not be finished.';
  }
  get visibleOutputs():NonNullable<UtxoReconstructionView['result']>['items'] { return this.view?.result?.items.slice(0, this.shown) || []; }
  private prefix(network = this.network): string { return network === 'mainnet' || network === this.state.env.ROOT_NETWORK ? '' : '/' + network; }
  txPath(txid: string): string { return `${this.prefix()}/tx/${txid}`; }
  showMore(): void { this.shown += 100; }
  ngOnInit(): void {
    this.subscriptions.add(this.state.networkChanged$.subscribe(network => {
      const selected = network || this.state.env.ROOT_NETWORK || 'mainnet';
      if (selected !== this.network) { this.abandon(); this.network = selected; }
    }));
  }
  ngOnChanges(changes?: SimpleChanges): void { if (!changes || changes['address']) { this.abandon(); } }
  ngOnDestroy(): void { this.destroyed = true; this.abandon(); this.subscriptions.unsubscribe(); }

  private base(address = this.address, network = this.network, version = this.version): string {
    return `${this.prefix(network)}/api/v1/address/${encodeURIComponent(address)}/utxo-reconstruction${version === 'v1' ? '' : '/' + version}`;
  }
  private versionOf(view: NonNullable<UtxoReconstructionComponent['view']>): UtxoReconstructionComponent['version'] {
    return view.schema.slice(-2) as UtxoReconstructionComponent['version'];
  }
  private abandon(): void {
    const old = this.view;
    this.revision++; this.request?.unsubscribe(); this.request = undefined;
    this.pending = false; this.view = null; this.error = null; this.shown = 100;
    if (old && old.status !== 'CANCELLED') {
      // Cleanup is bound to the old address/network; it never writes the next scope's UI.
      this.http.delete(this.base(old.address, old.network, this.versionOf(old)) + '/' + old.sessionId).pipe(timeout(5000)).subscribe({ error: () => {} });
    }
    if (!this.destroyed) { this.cd.markForCheck(); }
  }
  start(): void {
    if (this.destroyed || this.pending || this.view?.status === 'PARTIAL') { return; }
    if (!['mainnet', 'signet', 'testnet', 'testnet4', 'regtest'].includes(this.network)) {
      this.error = 'This reconstruction requires a configured Bitcoin Esplora history source on a supported Bitcoin network.'; return;
    }
    if (!/^[a-zA-Z0-9]{2,120}$/.test(this.address)) { this.error = 'This reconstruction requires a supported public address.'; return; }
    this.abandon();
    this.read('create');
  }
  advance(): void { if (!this.destroyed && !this.pending && (this.view?.status === 'PARTIAL' || this.v5View?.result)) { this.read('next'); } }
  cancel(): void {
    if (this.destroyed) { return; }
    const old = this.view;
    this.revision++; this.request?.unsubscribe(); this.request = undefined;
    this.pending = false; this.view = null;
    this.error = 'Reconstruction abandoned locally. No eligible outputs are retained.';
    if (old) { this.read('cancel', old); }
  }
  private read(action: 'create' | 'next' | 'cancel', previous = this.view): void {
    const revision = this.revision, address = this.address, network = this.network;
    this.pending = true; this.error = null;
    const version = previous ? this.versionOf(previous) : this.version;
    const path = this.base(address, network, version);
    this.request = defer(() => action === 'create' ? this.http.post(path, {}) : action === 'next'
      ? this.http.post(`${path}/${previous.sessionId}/next`, { cursor: previous.cursor })
      : this.http.delete(`${path}/${previous.sessionId}`)).pipe(timeout(25000), finalize(() => {
        if (!this.destroyed && revision === this.revision) { this.pending = false; this.cd.markForCheck(); }
      })).subscribe({ next: value => {
        if (this.destroyed || revision !== this.revision) { return; }
        try { this.view = version === 'v5' ? checkedReconstructionV5(value, address, network, previous as UtxoReconstructionV5View || undefined, action)
          : version === 'v4' ? checkedReconstructionV4(value, address, network, previous as UtxoReconstructionV4View || undefined, action)
          : version === 'v3' ? checkedReconstructionV3(value, address, network, previous as UtxoReconstructionV3View || undefined, action)
          : version === 'v2' ? checkedReconstructionV2(value, address, network, previous as UtxoReconstructionV2View || undefined, action)
          : checkedReconstruction(value, address, network, previous as UtxoReconstructionView || undefined, action); }
        catch (error) { this.error = error.message; }
        this.cd.markForCheck();
      }, error: error => {
        if (this.destroyed || revision !== this.revision) { return; }
        this.error = action === 'cancel' ? 'Abandoned locally; server cleanup was not confirmed. No eligible outputs are retained. The server session expires at ' + previous.expiresAt + '.' :
          typeof error?.error?.error === 'string' ? error.error.error : 'Reconstruction source unavailable or page deadline exceeded. Retry the same page or cancel and restart.';
        if (action !== 'cancel' && ['confirmed', 'reconcile-confirmed', 'acquire-mempool', 'mempool', 'outspends', 'complete'].includes(error?.error?.phase)) {
          this.error += ' Failed phase: ' + error.error.phase + '. Accepted progress is retained; retry the same cursor.';
        }
        this.cd.markForCheck();
      } });
  }
}
