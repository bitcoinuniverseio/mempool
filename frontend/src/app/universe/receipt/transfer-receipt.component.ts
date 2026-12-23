import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, Optional } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription, TimeoutError, catchError, distinctUntilChanged, map, merge, of, timeout } from 'rxjs';
import { ElectrsApiService } from '@app/services/electrs-api.service';
import { RelativeUrlPipe } from '@app/shared/pipes/relative-url/relative-url.pipe';
import { UniverseApiService } from '@app/universe/universe-api.service';
import {
  OutpointSafetyState,
  OutpointVerdictDocument,
  PoolFeePolicyReport,
  TransferReceiptDocument,
} from '@app/universe/universe.types';
import {
  RawTxVerificationResult,
  verifyRawTransactionBytes,
} from '@app/universe/transaction-fee-integrity';
import {
  SourceHealthEvaluation,
  SourceHealthTracker,
} from '@app/universe/source-health';
import { SourceHealthRegistryService } from '@app/universe/source-health-registry.service';
import {
  DestinationDiagnosisInput,
  DestinationDiagnosisResult,
  ExpectedInvoiceInput,
  InvoiceMatchResult,
  OutpointSpendStatus,
  diagnoseWrongDestination,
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
import { moreCautiousVerdict, normalizeTransferReceipt } from './receipt-normalizer';
import { OUTPUT_SAFETY_CHECK_AVAILABLE } from './receipt-safety';
import * as words from './receipt-words';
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
const VOUT_RE = /^\d+$/;

interface ReceiptTarget {
  chain: 'bitcoin' | 'dogecoin' | 'zcash';
  txid: string;
  vout: number | null;
}

@Component({
  selector: 'app-transfer-receipt',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RelativeUrlPipe],
  templateUrl: './transfer-receipt.component.html',
  styleUrls: ['./transfer-receipt.component.scss'],
})
export class TransferReceiptComponent implements OnInit, OnDestroy {
  queryInput = '';
  selectedChain: 'bitcoin' | 'dogecoin' | 'zcash' = 'bitcoin';
  selectedVout: number | null = null;

  loading = false;
  validationError: string | null = null;
  transportError: string | null = null;
  lastErrorStatus: number | null = null;
  recoveredFromOutage = false;
  receipt: TransferReceiptDocument | null = null;
  historicalSnapshot: TransferReceiptDocument | null = null;
  focusedVerdict: OutpointVerdictDocument | null = null;
  missingFocusedVoutNotice: string | null = null;
  previousReceipt: TransferReceiptDocument | null = null;
  replayDiff: ReceiptReplayDiff | null = null;
  activeTarget: ReceiptTarget | null = null;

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
  destinationDiagnosis: DestinationDiagnosisResult | null = null;
  rawTxVerification: RawTxVerificationResult | null = null;
  outspends: OutpointSpendStatus[] | null = null;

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
  private receiptSub: Subscription | null = null;
  private verdictSub: Subscription | null = null;
  private rawVerifySub: Subscription | null = null;
  private outspendsSub: Subscription | null = null;
  private requestGeneration = 0;
  private failedTransportTargetKey: string | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly universeApi: UniverseApiService,
    @Optional() private readonly electrsApi?: ElectrsApiService,
    @Optional() private readonly sourceHealthRegistry?: SourceHealthRegistryService,
  ) {}

  private readonly fallbackSourceTracker = new SourceHealthTracker();

  private get sourceTracker(): SourceHealthTracker {
    return this.sourceHealthRegistry?.tracker ?? this.fallbackSourceTracker;
  }

  sourceEvidenceHealth(entry: TransferReceiptDocument['sourceEvidence'][number]): SourceHealthEvaluation {
    const chain = this.receipt?.chain ?? this.selectedChain;
    const network = this.receipt?.network ?? 'mainnet';
    return this.sourceTracker.peek(
      {
        authorityId: entry.sourceId,
        chain,
        network,
        protocols: entry.protocol ? [entry.protocol] : [],
        status: entry.status,
        ready: entry.status === 'ready',
        degradedReason: entry.reason,
        checkpoint: entry.heightAtomic
          ? {
            chain,
            network,
            heightAtomic: entry.heightAtomic,
            blockHash: entry.blockHash,
          }
          : null,
      },
      {
        expectedChain: chain,
        expectedNetwork: network,
        chainTipHeightAtomic: this.receipt?.inclusion?.tipHeightAtomic ?? null,
      },
    );
  }

  ngOnInit(): void {
    this.loadPoolFeePolicies();
    this.routeSub = merge(
      this.route.paramMap,
      this.route.queryParamMap,
    ).pipe(
      map(() => {
        const params = this.route.snapshot.paramMap;
        const queryParams = this.route.snapshot.queryParamMap;
        const txidParam = (params.get('txid') ?? '').trim();
        const voutParam = (queryParams.get('vout') ?? '').trim();
        const chainParam = (queryParams.get('chain') ?? '').trim().toLowerCase();
        const parsedVout = VOUT_RE.test(voutParam) ? Number(voutParam) : null;
        const validVout = parsedVout !== null && Number.isSafeInteger(parsedVout) ? parsedVout : null;
        const chain =
          chainParam === 'bitcoin' || chainParam === 'dogecoin' || chainParam === 'zcash'
            ? chainParam
            : this.selectedChain;
        return {
          txidParam,
          validVout,
          chain,
          key: `${chain}:${txidParam.toLowerCase()}:${validVout === null ? '' : validVout}`,
        };
      }),
      distinctUntilChanged((a, b) => a.key === b.key),
    ).subscribe(({ txidParam, validVout, chain }) => {
      this.selectedChain = chain;
      if (!txidParam) {
        this.cancelInFlight();
        this.clearActionableState(false);
        this.activeTarget = null;
        return;
      }
      this.queryInput = validVout !== null ? `${txidParam}:${validVout}` : txidParam;
      this.selectedVout = validVout;
      this.lookup(false);
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    this.cancelInFlight();
  }

  onChainChange(): void {
    this.cancelInFlight();
    this.validationError = null;
    this.transportError = null;
    this.lastErrorStatus = null;
    this.recoveredFromOutage = false;
    this.failedTransportTargetKey = null;
    this.clearActionableState(false);
    const parsed = this.parseQuery(this.queryInput);
    if (parsed) {
      this.onSubmitLookup();
    }
  }

  onSubmitLookup(): void {
    const parsed = this.parseQuery(this.queryInput);
    if (!parsed) {
      this.handleValidationError('Enter a 64-character hex txid or outpoint (txid:vout).');
      return;
    }
    this.validationError = null;
    this.selectedVout = parsed.vout;
    const currentParam = (this.route.snapshot.paramMap.get('txid') ?? '').trim();
    const currentVout = (this.route.snapshot.queryParamMap.get('vout') ?? '').trim();
    const currentChain = (this.route.snapshot.queryParamMap.get('chain') ?? 'bitcoin').trim().toLowerCase();
    const desiredVout = parsed.vout !== null ? String(parsed.vout) : '';
    const sameRoute =
      currentParam.toLowerCase() === parsed.txid.toLowerCase() &&
      currentVout === desiredVout &&
      currentChain === this.selectedChain;

    if (!sameRoute) {
      this.cancelInFlight();
      this.transportError = null;
      this.lastErrorStatus = null;
      this.recoveredFromOutage = false;
      this.clearActionableState(false);
      void this.router.navigate(['/receipt', parsed.txid], {
        queryParams: {
          vout: parsed.vout !== null ? parsed.vout : null,
          chain: this.selectedChain === 'bitcoin' ? null : this.selectedChain,
        },
      });
    } else {
      this.lookup(false);
    }
  }

  retryCurrentTarget(): void {
    if (!this.activeTarget) {
      this.onSubmitLookup();
      return;
    }
    this.selectedChain = this.activeTarget.chain;
    this.selectedVout = this.activeTarget.vout;
    this.queryInput =
      this.activeTarget.vout !== null
        ? `${this.activeTarget.txid}:${this.activeTarget.vout}`
        : this.activeTarget.txid;
    const canRecheckHistorical =
      this.historicalSnapshot !== null &&
      this.historicalSnapshot.txid.toLowerCase() === this.activeTarget.txid.toLowerCase() &&
      this.historicalSnapshot.chain.toLowerCase() === this.activeTarget.chain.toLowerCase();
    this.lookup(canRecheckHistorical);
  }

  lookup(isRecheck = false): void {
    const parsed = this.parseQuery(this.queryInput);
    if (!parsed) {
      this.handleValidationError('Enter a 64-character hex txid or outpoint (txid:vout).');
      return;
    }

    const target: ReceiptTarget = {
      chain: this.selectedChain,
      txid: parsed.txid,
      vout: parsed.vout,
    };
    const reqKey = this.targetKey(target);
    const prevKey = this.activeTarget ? this.targetKey(this.activeTarget) : null;
    const sameTxAsCurrent =
      this.receipt !== null &&
      this.receipt.txid.toLowerCase() === target.txid.toLowerCase() &&
      this.receipt.chain.toLowerCase() === target.chain.toLowerCase();
    const sameTxAsHistorical =
      this.historicalSnapshot !== null &&
      this.historicalSnapshot.txid.toLowerCase() === target.txid.toLowerCase() &&
      this.historicalSnapshot.chain.toLowerCase() === target.chain.toLowerCase();

    this.cancelInFlight();
    const gen = ++this.requestGeneration;
    this.activeTarget = target;
    this.selectedVout = target.vout;
    this.validationError = null;
    this.transportError = null;
    this.lastErrorStatus = null;
    this.recoveredFromOutage = false;
    this.loading = true;
    this.copyFeedback = '';

    if (prevKey !== null && prevKey !== reqKey) {
      // Target changed: clear all prior actionable verdicts, replay diffs, exports, and failure markers.
      this.clearActionableState(false);
    } else if (isRecheck && sameTxAsCurrent && this.receipt) {
      this.previousReceipt = this.receipt;
      this.historicalSnapshot = this.receipt;
    } else if (isRecheck && sameTxAsHistorical && this.historicalSnapshot) {
      this.previousReceipt = this.historicalSnapshot;
    } else if (!isRecheck) {
      this.clearActionableState(false);
    }

    // Every check asks every source. A recheck limited to the sources that failed
    // last time says nothing about assets the others had already found.
    this.receiptSub = this.universeApi
      .getTransferReceipt$(target.txid, target.chain)
      .subscribe({
        next: (doc) => {
          if (gen !== this.requestGeneration) {return;}
          const childError = this.validateReceiptChildren(doc, target);
          if (childError !== null) {
            this.handleTransportFailure(gen, target, isRecheck, null, childError);
            return;
          }
          this.loading = false;
          this.recoveredFromOutage = this.failedTransportTargetKey === reqKey;
          if (this.failedTransportTargetKey === reqKey) {
            this.failedTransportTargetKey = null;
          }
          if (
            this.previousReceipt &&
            this.previousReceipt.txid.toLowerCase() === doc.txid.toLowerCase() &&
            this.previousReceipt.chain.toLowerCase() === doc.chain.toLowerCase()
          ) {
            this.replayDiff = diffTransferReceipts(this.previousReceipt, doc);
          } else {
            this.replayDiff = null;
          }
          this.historicalSnapshot = null;
          this.receipt = doc;
          this.recordReceiptSourceHealth(doc);
          this.invoiceForm.expectedNetwork = doc.network;
          this.verifyBitcoinRawAndSpends(doc, gen);
          if (target.vout !== null) {
            const matchedOut = doc.outputs.find(
              (o) =>
                o.vout === target.vout &&
                o.txid.toLowerCase() === target.txid.toLowerCase() &&
                o.outpoint.toLowerCase() === `${target.txid.toLowerCase()}:${target.vout}`,
            );
            this.focusedVerdict = matchedOut ?? null;
            this.missingFocusedVoutNotice = matchedOut
              ? null
              : `Requested output :${target.vout} was not present in this transaction's outputs.`;
            this.fetchDirectOutpointVerdict(gen, target);
          } else {
            this.focusedVerdict = null;
            this.missingFocusedVoutNotice = null;
          }
          if (this.exportOpen) {
            this.refreshExportPreview();
          }
        },
        error: (err) => {
          if (gen !== this.requestGeneration) {return;}
          const status = typeof err?.status === 'number' ? err.status : null;
          this.handleTransportFailure(
            gen,
            target,
            isRecheck,
            status,
            this.sanitizeTransportError(err, status),
          );
        },
      });
  }

  private fetchDirectOutpointVerdict(gen: number, target: ReceiptTarget): void {
    if (target.vout === null) {return;}
    this.verdictSub?.unsubscribe();
    this.verdictSub = this.universeApi
      .getOutpointVerdict$(target.txid, target.vout, target.chain)
      .subscribe({
        next: (verdict) => {
          if (gen !== this.requestGeneration) {return;}
          if (
            verdict.txid.toLowerCase() !== target.txid.toLowerCase() ||
            verdict.vout !== target.vout ||
            verdict.chain.toLowerCase() !== target.chain.toLowerCase() ||
            verdict.outpoint.toLowerCase() !== `${target.txid.toLowerCase()}:${target.vout}`
          ) {
            // Reject foreign outpoint verdict rather than mixing identities.
            return;
          }
          // Two answers about one output: the more cautious one stands.
          const shown = this.focusedVerdict;
          if (!shown || moreCautiousVerdict(shown.verdict, verdict.verdict) === verdict.verdict) {
            this.focusedVerdict = verdict;
          }
          this.missingFocusedVoutNotice = null;
        },
        error: () => {
          // Receipt output fallback (already identity-checked) remains in place when available.
        },
      });
  }

  private handleValidationError(message: string): void {
    this.cancelInFlight();
    ++this.requestGeneration;
    this.loading = false;
    this.validationError = message;
    this.transportError = null;
    this.lastErrorStatus = null;
    this.recoveredFromOutage = false;
    this.failedTransportTargetKey = null;
    this.activeTarget = null;
    this.clearActionableState(false);
  }

  private handleTransportFailure(
    gen: number,
    target: ReceiptTarget,
    isRecheck: boolean,
    status: number | null,
    message: string,
  ): void {
    if (gen !== this.requestGeneration) {return;}
    this.loading = false;
    this.lastErrorStatus = status;
    this.transportError = message;
    this.recoveredFromOutage = false;
    this.failedTransportTargetKey = this.targetKey(target);
    const keepHistorical =
      isRecheck &&
      this.historicalSnapshot !== null &&
      this.historicalSnapshot.txid.toLowerCase() === target.txid.toLowerCase() &&
      this.historicalSnapshot.chain.toLowerCase() === target.chain.toLowerCase();
    this.clearActionableState(keepHistorical);
  }

  private clearActionableState(preserveHistorical: boolean): void {
    this.receipt = null;
    this.focusedVerdict = null;
    this.missingFocusedVoutNotice = null;
    this.invoiceResult = null;
    this.destinationDiagnosis = null;
    this.rawTxVerification = null;
    this.outspends = null;
    this.psbtResult = null;
    this.exportOpen = false;
    this.exportJsonPreview = '';
    this.copyFeedback = '';
    this.priorCompareError = null;
    if (!preserveHistorical) {
      this.historicalSnapshot = null;
      this.previousReceipt = null;
      this.replayDiff = null;
    }
  }

  private cancelInFlight(): void {
    this.receiptSub?.unsubscribe();
    this.receiptSub = null;
    this.verdictSub?.unsubscribe();
    this.verdictSub = null;
    this.rawVerifySub?.unsubscribe();
    this.rawVerifySub = null;
    this.outspendsSub?.unsubscribe();
    this.outspendsSub = null;
  }

  private recordReceiptSourceHealth(doc: TransferReceiptDocument): void {
    if (doc.inclusion?.tipHeightAtomic) {
      this.sourceTracker.setTrustedTip({
        chain: doc.chain,
        network: doc.network,
        heightAtomic: doc.inclusion.tipHeightAtomic,
      });
    }
    for (const entry of doc.sourceEvidence || []) {
      this.sourceTracker.observe(
        {
          authorityId: entry.sourceId,
          chain: doc.chain,
          network: doc.network,
          protocols: entry.protocol ? [entry.protocol] : [],
          status: entry.status,
          ready: entry.status === 'ready',
          degradedReason: entry.reason,
          checkpoint: entry.heightAtomic
            ? {
              chain: doc.chain,
              network: doc.network,
              heightAtomic: entry.heightAtomic,
              blockHash: entry.blockHash,
            }
            : null,
        },
        {
          expectedChain: doc.chain,
          expectedNetwork: doc.network,
          chainTipHeightAtomic: doc.inclusion?.tipHeightAtomic ?? null,
        },
      );
    }
  }

  transactionPath(target: ReceiptTarget): string {
    return `${target.chain === 'bitcoin' ? '' : `/${target.chain}`}/tx/${target.txid}`;
  }

  private targetKey(target: ReceiptTarget): string {
    return `${target.chain.toLowerCase()}:${target.txid.toLowerCase()}:${target.vout === null ? '' : target.vout}`;
  }

  private validateReceiptChildren(
    doc: TransferReceiptDocument,
    target: ReceiptTarget,
  ): string | null {
    if (
      doc.txid.toLowerCase() !== target.txid.toLowerCase() ||
      doc.chain.toLowerCase() !== target.chain.toLowerCase()
    ) {
      return 'Response identity did not match the requested transaction; foreign evidence was rejected.';
    }
    const seenVouts = new Set<number>();
    const expectedTxid = target.txid.toLowerCase();
    const expectedChain = target.chain.toLowerCase();
    const expectedNetwork = doc.network.toLowerCase();
    for (const out of doc.outputs) {
      if (!Number.isSafeInteger(out.vout) || out.vout < 0 || seenVouts.has(out.vout)) {
        return 'Receipt contained duplicate or invalid child output index; foreign evidence was rejected.';
      }
      seenVouts.add(out.vout);
      if (
        out.txid.toLowerCase() !== expectedTxid ||
        out.chain.toLowerCase() !== expectedChain ||
        out.network.toLowerCase() !== expectedNetwork ||
        out.outpoint.toLowerCase() !== `${expectedTxid}:${out.vout}`
      ) {
        return 'Receipt contained a foreign child outpoint; foreign evidence was rejected before display.';
      }
      if (out.valueAtomic !== null && !/^\d+$/.test(out.valueAtomic)) {
        return 'Receipt contained an invalid child output amount; evidence was rejected.';
      }
      if (
        out.blockHash &&
        doc.inclusion.blockHash &&
        out.blockHash.toLowerCase() !== doc.inclusion.blockHash.toLowerCase()
      ) {
        return 'Receipt contained a child output from a conflicting block generation; evidence was rejected.';
      }
    }
    return null;
  }

  private sanitizeTransportError(err: unknown, status: number | null): string {
    if (err instanceof TimeoutError) {
      return 'Receipt lookup timed out while waiting for protocol authorities.';
    }
    if (
      err instanceof Error &&
      /does not match (requested|parent|child|txid)|Duplicate child|Invalid (child|negative)|conflicts with parent/i.test(err.message)
    ) {
      return 'Response identity did not match the requested transaction or child output; foreign evidence was rejected.';
    }
    if (status === 503) {
      return 'Protocol receipt service is temporarily unavailable.';
    }
    if (status === 502 || status === 504) {
      return 'Protocol gateway could not reach receipt authorities.';
    }
    if (status === 404) {
      return 'We don\'t have a receipt for this transaction yet. That does not mean nothing was sent.';
    }
    return 'Protocol receipt evidence could not be loaded.';
  }

  runInvoiceMatch(): void {
    if (!this.receipt) {return;}
    this.invoiceResult = matchExpectedInvoice(this.receipt, this.invoiceForm);
    this.runDestinationDiagnosis();
  }

  runDestinationDiagnosis(): void {
    if (!this.receipt) {
      this.destinationDiagnosis = null;
      return;
    }
    const diagInput: DestinationDiagnosisInput = {
      expectedNetwork: this.invoiceForm.expectedNetwork,
      expectedDestination: this.invoiceForm.expectedAddress,
      expectedProtocol: this.invoiceForm.expectedProtocol,
      expectedAssetId: this.invoiceForm.expectedAssetId,
      outspends: this.outspends,
    };
    this.destinationDiagnosis = diagnoseWrongDestination(this.receipt, diagInput);
    if (this.exportOpen) {
      this.refreshExportPreview();
    }
  }

  /**
   * Verifies child raw transaction bytes and plural outspends read-only for
   * Bitcoin receipts without blocking the receipt render or uploading any
   * private user expectation. Never calls the singular outspend route.
   */
  verifyBitcoinRawAndSpends(doc: TransferReceiptDocument, generation: number): void {
    this.rawVerifySub?.unsubscribe();
    this.outspendsSub?.unsubscribe();
    this.rawTxVerification = null;
    this.outspends = null;
    if (!this.electrsApi || doc.chain.toLowerCase() !== 'bitcoin') {
      return;
    }
    const txid = doc.txid.toLowerCase();
    this.rawVerifySub = this.electrsApi.getTransactionHex$(txid).pipe(
      timeout({ first: 10_000 }),
      catchError(() => of(null as string | null)),
    ).subscribe((hex) => {
      if (generation !== this.requestGeneration || this.receipt?.txid.toLowerCase() !== txid) {
        return;
      }
      if (!hex) {
        return;
      }
      const check = verifyRawTransactionBytes(hex, txid);
      if (check.valid && doc.outputs.length > 0 && check.outputCount !== doc.outputs.length) {
        this.rawTxVerification = {
          ...check,
          valid: false,
          reason: `Raw transaction output count (${check.outputCount}) disagrees with receipt outputs (${doc.outputs.length}).`,
        };
      } else {
        this.rawTxVerification = check;
      }
      if (this.exportOpen) {
        this.refreshExportPreview();
      }
    });

    this.outspendsSub = this.electrsApi.getOutspends$(txid).pipe(
      timeout({ first: 10_000 }),
      catchError(() => of(null)),
    ).subscribe((spends) => {
      if (generation !== this.requestGeneration || this.receipt?.txid.toLowerCase() !== txid) {
        return;
      }
      if (!Array.isArray(spends)) {
        return;
      }
      this.outspends = spends.map((s) => ({
        spent: s?.spent === true,
        txid: typeof s?.txid === 'string' ? s.txid : null,
        vin: typeof s?.vin === 'number' ? s.vin : null,
      }));
      if (this.destinationDiagnosis) {
        this.runDestinationDiagnosis();
      }
    });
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
      rawVerification: this.rawTxVerification,
      destinationDiagnosis: this.destinationDiagnosis,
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

  readonly words = words;
  readonly checkAvailable = OUTPUT_SAFETY_CHECK_AVAILABLE;
  /** The well-known 2010 payment for two pizzas. */
  readonly example = 'a1075db55d416d3ca199f55b6084e2115b9345e16c5cf302fc80e9d5fbf5d48d';

  verdictLabel(verdict: OutpointSafetyState): string {
    return words.verdictWords(verdict, OUTPUT_SAFETY_CHECK_AVAILABLE);
  }

  /** The answer for the one part that was asked for, when it came separately. */
  shown(out: OutpointVerdictDocument): OutpointVerdictDocument {
    return this.focusedVerdict?.vout === out.vout ? this.focusedVerdict : out;
  }

  /** What we know about one token. If the answer lists it twice, the weaker proof counts. */
  private proof(out: OutpointVerdictDocument, token: OutpointVerdictDocument['attachments'][number]) {
    const found = this.receipt?.perAssetReceipts?.filter(
      (item) => item.side === 'output' && item.position === out.vout && item.assetId === token.assetId && item.protocolId === token.protocol,
    );
    return found?.find((item) => item.confidenceState !== 'confirmed') ?? found?.[0];
  }

  /** What to say beside a token nobody has proven yet, or null when it is proven. */
  tokenDoubt(out: OutpointVerdictDocument, token: OutpointVerdictDocument['attachments'][number]): string | null {
    const state = this.proof(out, token)?.confidenceState;
    return state === 'confirmed' ? null : words.doubt(state);
  }

  tokenAmount(out: OutpointVerdictDocument, token: OutpointVerdictDocument['attachments'][number]): string {
    const decimals = this.proof(out, token)?.decimals;
    const amount = words.exact(token.amountAtomic, decimals ?? 0);
    return amount === null ? 'amount not known' : typeof decimals === 'number' ? amount : `${amount} smallest units`;
  }

  addressPath(address: string): string {
    const chain = this.receipt?.chain ?? 'bitcoin';
    return `${chain === 'bitcoin' ? '' : `/${chain}`}/address/${address}`;
  }

  troubleWords(): string {
    if (this.lastErrorStatus === 404) { return 'We don\'t have this payment yet. That does not mean nothing was sent.'; }
    return this.lastErrorStatus === null && /rejected/.test(this.transportError ?? '')
      ? 'The answer didn\'t match this payment, so we didn\'t show it.'
      : 'We can\'t load this payment right now.';
  }

  /** A blank address or amount can never count as a match. */
  invoiceReady(): boolean {
    return this.invoiceForm.expectedAddress.trim() !== '' && /^[1-9]\d*$/.test(this.invoiceForm.expectedAmountAtomic.trim());
  }

  isOpen(event: Event): boolean {
    return (event.target as HTMLDetailsElement).open;
  }

  verdictChipClass(verdict: OutpointSafetyState): string {
    switch (verdict) {
      case 'HOLD_CONFIRMED_ASSET':
      case 'HOLD_PENDING_STRUCTURAL_ENVELOPE':
        return 'chip-hold';
      case 'UNVERIFIED_LAG_GAP':
        return 'chip-unverified';
      case 'SAFE_BTC_SPEND':
        return OUTPUT_SAFETY_CHECK_AVAILABLE ? 'chip-clear' : 'chip-unverified';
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
      const prior = normalizeTransferReceipt(parsed, {
        txid: this.receipt.txid,
        chain: this.receipt.chain,
      });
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
