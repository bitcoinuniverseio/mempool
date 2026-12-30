import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SeoService } from '@app/services/seo.service';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { StateService } from '@app/services/state.service';
import { decodeRawTransaction } from '@app/shared/transaction-codec.utils';
import { Transaction } from '@interfaces/electrs.interface';
import { looksLikeSecret } from '@app/universe/workbench/psbt-inspect';
import { isCoinbase, toPrivacyTransaction } from './privacy-map';
import { analyze, Finding, PrivacyReport, Severity } from './privacy-rules';
import { TxBowtieModule } from '@components/tx-bowtie-graph/tx-bowtie.module';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';

/** The first payment from one person to another, in block 170. */
export const EXAMPLE_TXID = 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16';

const TXID = /^[0-9a-f]{64}$/i;

/** One simple drawing per kind of clue. */
const ICONS: Readonly<Record<string, string>> = {
  joined: 'M4 6h4l4 6m-8 6h4l4-6m0 0h8m-3-3 3 3-3 3',
  split: 'M4 12h6m0 0 4-6h6m-10 6 4 6h6',
  repeat: 'M5 9a7 7 0 0 1 12-3l2 2m0-4v4h-4M19 15a7 7 0 0 1-12 3l-2-2m0 4v-4h4',
  size: 'M5 7h14M5 12h14M5 17h14',
  mark: 'M12 21c-3-3-4-6-4-9a4 4 0 0 1 8 0c0 3 1 5 2 6M12 12c0 4 1 6 2 8M5 15c-1-6 2-11 7-11s8 4 7 9',
};

const ICON_OF: Readonly<Record<string, string>> = {
  'common-input-ownership': ICONS.joined,
  'consolidation': ICONS.joined,
  'unnecessary-input': ICONS.joined,
  'mixed-input-types': ICONS.joined,
  'address-reuse': ICONS.repeat,
  'change-by-script-type': ICONS.split,
  'change-by-round-amount': ICONS.split,
  'fan-out': ICONS.split,
  'peel-chain': ICONS.split,
  'no-change': ICONS.split,
  'equal-output-structure': ICONS.size,
  'dust-output': ICONS.size,
};

/**
 * What a transaction's shape gives away.
 *
 * Two ways in. A transaction id fetches the transaction from this node, which
 * is one request for one transaction and no record of who asked. Raw hex is
 * read entirely in the browser and never leaves it, which is the path for
 * anything not yet broadcast.
 *
 * Every rule runs in the browser either way. Nothing is stored, no address is
 * profiled, and no finding names a person: the question is what a transaction
 * reveals about itself, not who made it.
 */
@Component({
  selector: 'app-privacy-lab',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TxBowtieModule, RelativeUrlPipe],
  templateUrl: './privacy-lab.component.html',
  styleUrls: ['./privacy-lab-view.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PrivacyLabComponent implements OnInit, OnDestroy {
  /** The one box: a transaction id, or the raw transaction itself. */
  entry = '';
  readonly example = EXAMPLE_TXID;
  tx: Transaction | null = null;
  graphWidth = 960;
  rawInput = '';
  report: PrivacyReport | null = null;
  /** True when the report came from hex read in this browser. */
  fromLocalRaw = false;
  coinbase = false;
  error: string | null = null;
  secretWarning: string | null = null;
  loading = false;

  private routeSubscription: Subscription | null = null;
  private txSubscription: Subscription | null = null;

  constructor(
    private electrs: ElectrsApiService,
    private state: StateService,
    private seo: SeoService,
    private route: ActivatedRoute,
    private router: Router,
    private cd: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.seo.setTitle($localize`:@@labs.privacy.title:Privacy lab`);
    this.routeSubscription = this.route.paramMap.subscribe((params) => {
      const txid = params.get('txid');
      if (txid) {
        this.entry = txid;
        this.loadFromNode(txid);
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    this.txSubscription?.unsubscribe();
  }

  private loadFromNode(txid: string): void {
    this.reset();
    this.loading = true;
    this.txSubscription?.unsubscribe();
    this.txSubscription = this.electrs.getTransaction$(txid).subscribe({
      next: (tx) => {
        this.apply(tx, false);
        this.loading = false;
        this.cd.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.error = $localize`:@@labs.privacy.not-found:Could not load that transaction.`;
        this.cd.markForCheck();
      },
    });
  }

  /** Navigates, which is what then loads. Keeps the address meaningful. */
  lookup(txid: string): void {
    const clean = (txid ?? '').trim().toLowerCase();
    if (!TXID.test(clean)) {
      this.error = $localize`:@@labs.privacy.bad-txid:A transaction id is 64 hexadecimal characters.`;
      return;
    }
    const current = this.route.snapshot?.paramMap.get('txid');
    if (current === clean) {
      this.loadFromNode(clean);
      return;
    }
    this.router.navigate([new RelativeUrlPipe(this.state).transform('/labs/privacy'), clean]);
  }

  /**
   * Reads raw hex in the browser.
   *
   * This path makes no request at all, which is what makes it usable for a
   * transaction that has not been broadcast and should not be.
   */
  analyzeRaw(): void {
    this.reset();
    const secret = looksLikeSecret(this.rawInput);
    if (secret) {
      this.secretWarning = secret;
      this.rawInput = '';
      return;
    }
    const hex = this.rawInput.trim().replace(/\s+/g, '');
    if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0 || hex.length < 120) {
      this.error = $localize`:@@labs.privacy.bad-raw:Paste a transaction ID or a raw transaction.`;
      return;
    }
    try {
      const { tx } = decodeRawTransaction(hex, this.state.network);
      this.apply(tx as Transaction, true);
    } catch (e) {
      this.error = e instanceof Error
        ? e.message
        : $localize`:@@labs.privacy.undecodable:That could not be read as a transaction.`;
    }
  }

  private apply(tx: Transaction, local: boolean): void {
    this.tx = tx;
    this.fromLocalRaw = local;
    this.coinbase = isCoinbase(tx);
    this.report = analyze(toPrivacyTransaction(tx));
    // The card has to be on the page before it can be measured.
    if (this.state.isBrowser) { setTimeout(() => this.fitGraph()); }
  }

  private reset(): void {
    this.report = null;
    this.tx = null;
    this.error = null;
    this.secretWarning = null;
    this.coinbase = false;
    this.fromLocalRaw = false;
  }

  @ViewChild('graph') graph?: ElementRef<HTMLElement>;

  @HostListener('window:resize')
  fitGraph(): void {
    const width = this.graph?.nativeElement.clientWidth;
    if (!width || width === this.graphWidth) { return; }
    this.graphWidth = width;
    this.cd.markForCheck();
  }

  get graphHeight(): number {
    const strands = Math.min(16, Math.max(this.tx?.vin.length ?? 1, (this.tx?.vout.length ?? 1) + 1));
    return Math.min(300, Math.max(130, strands * 45));
  }

  get network(): string {
    return this.state.network;
  }

  /** The example is on mainnet, so it is only offered there. */
  get canTryExample(): boolean {
    return this.state.network === '' || this.state.network === 'mainnet';
  }

  get verdict(): Severity {
    return this.report?.findings[0]?.severity ?? 'neutral';
  }

  /** Only an id is ever looked up. Anything else is read in this browser. */
  read(): void {
    const value = this.entry.trim();
    if (TXID.test(value)) {
      this.lookup(value);
      return;
    }
    this.rawInput = value;
    this.analyzeRaw();
    if (this.secretWarning) { this.entry = ''; }
  }

  iconFor(ruleId: string): string {
    return ICON_OF[ruleId] ?? ICONS.mark;
  }

  /** How strong the clue is, and whether it was measured or assumed. */
  levelOf(finding: Finding): string {
    if (finding.severity === 'neutral') { return $localize`:@@labs.privacy.sev-neutral:Good for privacy`; }
    if (finding.confidence === 'observed') { return $localize`:@@labs.privacy.conf-observed:Visible to anyone`; }
    if (finding.confidence === 'likely') { return $localize`:@@labs.privacy.conf-likely:Likely guess`; }
    return $localize`:@@labs.privacy.conf-heuristic:Common guess, can be wrong`;
  }

  /** How many findings of each kind, for the summary line. */
  countOf(severity: Severity): number {
    return (this.report?.findings ?? []).filter((f) => f.severity === severity).length;
  }

  trackByRule(_index: number, finding: Finding): string {
    return finding.ruleId;
  }

  trackBySkipped(_index: number, skipped: { ruleId: string }): string {
    return skipped.ruleId;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
