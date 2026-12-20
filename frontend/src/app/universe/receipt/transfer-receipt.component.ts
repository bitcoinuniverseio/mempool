import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { UniverseApiService } from '@app/universe/universe-api.service';
import {
  OutpointSafetyState,
  OutpointVerdictDocument,
  PoolFeePolicyReport,
  TransferReceiptDocument,
} from '@app/universe/universe.types';
import {
  ExpectedInvoiceInput,
  InvoiceMatchResult,
  matchExpectedInvoice,
} from './invoice-matcher';
import {
  PsbtInspectionResult,
  inspectUnsignedPsbtLocally,
} from './psbt-rbf-inspector';
import {
  ReceiptReplayDiff,
  buildRedactedVoluntaryExport,
  diffTransferReceipts,
} from './receipt-replay';
import { normalizeTransferReceipt } from './receipt-normalizer';
import {
  DependencyExceptionGroup,
  MerchantExceptionCase,
  buildExceptionCaseFromReceipt,
  cancelExceptionCase,
  exportSanitizedQueueCsv,
  groupExceptionsByDependency,
  upsertExceptionCase,
} from './merchant-exception-queue';

const TXID_RE = /^[0-9a-fA-F]{64}$/;
const OUTPOINT_RE = /^([0-9a-fA-F]{64}):(\d+)$/;

@Component({
  selector: 'app-transfer-receipt',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './transfer-receipt.component.html',
  styleUrls: ['./transfer-receipt.component.scss'],
})
export class TransferReceiptComponent implements OnInit, OnDestroy {
  queryInput = '';
  selectedChain: 'bitcoin' | 'dogecoin' | 'zcash' = 'bitcoin';
  selectedVout: number | null = null;

  loading = false;
  errorMessage: string | null = null;
  lastErrorStatus: number | null = null;
  recoveredFromOutage = false;
  receipt: TransferReceiptDocument | null = null;
  focusedVerdict: OutpointVerdictDocument | null = null;
  previousReceipt: TransferReceiptDocument | null = null;
  replayDiff: ReceiptReplayDiff | null = null;

  // Local-only invoice matcher state (never sent over network)
  invoiceOpen = false;
  invoiceForm: ExpectedInvoiceInput = {
    expectedNetwork: 'mainnet',
    expectedAddress: '',
    expectedProtocol: 'runes',
    expectedAssetId: '',
    expectedSymbol: '',
    expectedAmountAtomic: '',
    minConfirmations: 1,
    priorSettledTxid: '',
  };
  invoiceResult: InvoiceMatchResult | null = null;

  // Local-only unsigned PSBT / RBF safety inspector state (never sent over network)
  psbtOpen = false;
  psbtInput = '';
  psbtResult: PsbtInspectionResult | null = null;

  // Pool-aware sub-satoshi fee clearing policy panel
  feeWindow: '144' | '7d' = '144';
  feePolicyLoading = false;
  feePolicyError: string | null = null;
  feePolicyReport: PoolFeePolicyReport | null = null;

  // Voluntary redacted export preview
  exportOpen = false;
  redactAddresses = true;
  exportJsonPreview = '';
  copyFeedback = '';

  // Local prior-receipt JSON comparison (never uploaded)
  priorCompareOpen = false;
  priorReceiptJsonInput = '';
  priorCompareError: string | null = null;

  // Bounded local merchant exception queue (browser-only, zero tracking)
  queueOpen = false;
  exceptionQueue: MerchantExceptionCase[] = [];
  exceptionGroups: DependencyExceptionGroup[] = [];
  queueCsvPreview = '';

  private routeSub: Subscription | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly universeApi: UniverseApiService,
  ) {}

  ngOnInit(): void {
    this.loadPoolFeePolicies();
    this.routeSub = this.route.paramMap.subscribe((params) => {
      const txidParam = (params.get('txid') ?? '').trim();
      if (txidParam) {
        this.queryInput = txidParam;
        this.lookup();
      }
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  onSubmitLookup(): void {
    const parsed = this.parseQuery(this.queryInput);
    if (!parsed) {
      this.errorMessage = 'Enter a 64-character hex txid or outpoint (txid:vout).';
      return;
    }
    this.selectedVout = parsed.vout;
    const currentParam = (this.route.snapshot.paramMap.get('txid') ?? '').trim();
    if (currentParam.toLowerCase() !== parsed.txid.toLowerCase()) {
      void this.router.navigate(['/receipt', parsed.txid]);
    } else {
      this.lookup();
    }
  }

  lookup(isRecheck = false): void {
    const parsed = this.parseQuery(this.queryInput);
    if (!parsed) {
      this.errorMessage = 'Enter a 64-character hex txid or outpoint (txid:vout).';
      return;
    }
    this.selectedVout = parsed.vout;
    const hadError = this.errorMessage !== null;
    this.errorMessage = null;
    this.lastErrorStatus = null;
    this.recoveredFromOutage = false;
    this.loading = true;
    this.copyFeedback = '';

    if (isRecheck && this.receipt && this.receipt.txid.toLowerCase() === parsed.txid.toLowerCase()) {
      this.previousReceipt = this.receipt;
    } else if (!isRecheck) {
      this.previousReceipt = null;
      this.replayDiff = null;
    }

    const replayOptions =
      isRecheck && this.receipt && this.receipt.txid.toLowerCase() === parsed.txid.toLowerCase()
        ? {
          sinceReplayKey: this.receipt.replayKey || null,
          onlyAuthorities: this.receipt.unresolvedAuthorities.map((u) => u.sourceId),
        }
        : undefined;

    this.universeApi.getTransferReceipt$(parsed.txid, this.selectedChain, replayOptions).subscribe({
      next: (doc) => {
        this.loading = false;
        this.recoveredFromOutage = hadError;
        if (this.previousReceipt && this.previousReceipt.txid === doc.txid) {
          this.replayDiff = diffTransferReceipts(this.previousReceipt, doc);
        }
        this.receipt = doc;
        this.invoiceForm.expectedNetwork = doc.network;
        if (parsed.vout !== null) {
          this.focusedVerdict =
            doc.outputs.find((o) => o.vout === parsed.vout) ?? null;
          this.fetchDirectOutpointVerdict(parsed.txid, parsed.vout);
        } else {
          this.focusedVerdict = null;
        }
        if (this.exportOpen) {
          this.refreshExportPreview();
        }
      },
      error: (err) => {
        this.loading = false;
        const status = typeof err?.status === 'number' ? err.status : null;
        this.lastErrorStatus = status;
        const msg =
          err?.error?.message ||
          err?.message ||
          'Protocol receipt evidence could not be loaded. Chain confirmation stays separate from protocol coverage.';
        this.errorMessage = String(msg);
      },
    });
  }

  private fetchDirectOutpointVerdict(txid: string, vout: number): void {
    this.universeApi.getOutpointVerdict$(txid, vout, this.selectedChain).subscribe({
      next: (verdict) => {
        this.focusedVerdict = verdict;
      },
      error: () => {
        // Receipt output fallback already populated when available.
      },
    });
  }

  runInvoiceMatch(): void {
    if (!this.receipt) {return;}
    this.invoiceResult = matchExpectedInvoice(this.receipt, this.invoiceForm);
  }

  runPsbtInspection(): void {
    const verdictMap = new Map<string, OutpointVerdictDocument>();
    if (this.receipt) {
      for (const out of this.receipt.outputs) {
        verdictMap.set(`${out.txid}:${out.vout}`, out);
      }
    }
    if (this.focusedVerdict) {
      verdictMap.set(
        `${this.focusedVerdict.txid}:${this.focusedVerdict.vout}`,
        this.focusedVerdict,
      );
    }
    const baselineFee =
      this.receipt?.inclusion.feeAtomic && /^\d+$/.test(this.receipt.inclusion.feeAtomic)
        ? BigInt(this.receipt.inclusion.feeAtomic)
        : null;
    this.psbtResult = inspectUnsignedPsbtLocally(
      this.psbtInput,
      verdictMap,
      baselineFee,
    );
  }

  loadPoolFeePolicies(window: '144' | '7d' = this.feeWindow): void {
    this.feeWindow = window;
    this.feePolicyLoading = true;
    this.feePolicyError = null;
    this.universeApi.getPoolFeePolicies$(window).subscribe({
      next: (report) => {
        this.feePolicyLoading = false;
        this.feePolicyReport = report;
      },
      error: () => {
        this.feePolicyLoading = false;
        this.feePolicyError = 'Empirical pool fee policy telemetry is currently unavailable.';
      },
    });
  }

  toggleExportPreview(): void {
    this.exportOpen = !this.exportOpen;
    if (this.exportOpen) {
      this.refreshExportPreview();
    }
  }

  refreshExportPreview(): void {
    if (!this.receipt) {
      this.exportJsonPreview = '';
      return;
    }
    const doc = buildRedactedVoluntaryExport(this.receipt, {
      redactAddresses: this.redactAddresses,
    });
    this.exportJsonPreview = JSON.stringify(doc, null, 2);
  }

  async copyExportJson(): Promise<void> {
    if (!this.exportJsonPreview) {return;}
    try {
      await navigator.clipboard.writeText(this.exportJsonPreview);
      this.copyFeedback = 'Copied redacted receipt JSON to clipboard.';
    } catch {
      this.copyFeedback = 'Copy failed. Select the JSON preview text manually.';
    }
  }

  verdictLabel(verdict: OutpointSafetyState): string {
    switch (verdict) {
      case 'HOLD_CONFIRMED_ASSET':
        return '[HOLD] Confirmed asset detected';
      case 'HOLD_PENDING_STRUCTURAL_ENVELOPE':
        return '[HOLD] Structural asset signal';
      case 'UNVERIFIED_LAG_GAP':
        return '[UNVERIFIED] Authority lag or outage';
      case 'SAFE_BTC_SPEND':
        return '[CLEAR] No indexed assets found';
    }
  }

  verdictChipClass(verdict: OutpointSafetyState): string {
    switch (verdict) {
      case 'HOLD_CONFIRMED_ASSET':
      case 'HOLD_PENDING_STRUCTURAL_ENVELOPE':
        return 'chip-hold';
      case 'UNVERIFIED_LAG_GAP':
        return 'chip-unverified';
      case 'SAFE_BTC_SPEND':
        return 'chip-clear';
    }
  }

  hasAssetRiskForRbf(): boolean {
    if (!this.receipt) {return false;}
    return this.receipt.overallSafety !== 'SAFE_BTC_SPEND';
  }

  compareAgainstPastedPriorReceipt(): void {
    this.priorCompareError = null;
    if (!this.receipt) {
      this.priorCompareError = 'Inspect a current transaction receipt first.';
      return;
    }
    try {
      const parsed = JSON.parse(this.priorReceiptJsonInput);
      const prior = normalizeTransferReceipt(parsed);
      this.previousReceipt = prior;
      this.replayDiff = diffTransferReceipts(prior, this.receipt);
    } catch (err) {
      this.priorCompareError = err instanceof Error ? err.message : 'Invalid prior receipt JSON.';
    }
  }

  addCurrentToExceptionQueue(): void {
    if (!this.receipt) {return;}
    const nextCase = buildExceptionCaseFromReceipt(
      this.receipt,
      this.invoiceForm,
      this.selectedVout,
    );
    this.exceptionQueue = upsertExceptionCase(this.exceptionQueue, nextCase);
    this.exceptionGroups = groupExceptionsByDependency(this.exceptionQueue);
    this.queueCsvPreview = exportSanitizedQueueCsv(this.exceptionQueue, this.redactAddresses);
    this.queueOpen = true;
  }

  cancelQueuedException(caseId: string): void {
    this.exceptionQueue = cancelExceptionCase(this.exceptionQueue, caseId);
    this.exceptionGroups = groupExceptionsByDependency(this.exceptionQueue);
    this.queueCsvPreview = exportSanitizedQueueCsv(this.exceptionQueue, this.redactAddresses);
  }

  eraseExceptionQueue(): void {
    this.exceptionQueue = [];
    this.exceptionGroups = [];
    this.queueCsvPreview = '';
  }

  private parseQuery(raw: string): { txid: string; vout: number | null } | null {
    const trimmed = raw.trim();
    const outMatch = OUTPOINT_RE.exec(trimmed);
    if (outMatch) {
      return { txid: outMatch[1].toLowerCase(), vout: Number(outMatch[2]) };
    }
    if (TXID_RE.test(trimmed)) {
      return { txid: trimmed.toLowerCase(), vout: null };
    }
    return null;
  }
}
