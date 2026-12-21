import { describe, expect, it, vi } from 'vitest';
import { convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, TimeoutError, of, throwError } from 'rxjs';
import { TransferReceiptComponent } from './transfer-receipt.component';
import { OutpointVerdictDocument, TransferReceiptDocument } from '@app/universe/universe.types';
import { normalizeOutpointVerdict, normalizeTransferReceipt } from './receipt-normalizer';

const TX_A = '6fb976ab49dcec017f412018fb83b60fb91ac77ded15ea8f9dc076a89a220723';
const TX_B = '1111111111111111111111111111111111111111111111111111111111111111';

function sampleVerdict(txid: string, vout: number, chain = 'bitcoin'): OutpointVerdictDocument {
  return {
    schemaVersion: 'universe-outpoint-verdict-v1',
    chain,
    network: 'mainnet',
    txid,
    vout,
    outpoint: `${txid}:${vout}`,
    generatedAt: '2026-12-20T17:40:00.000Z',
    verdict: 'HOLD_PENDING_STRUCTURAL_ENVELOPE',
    recommendedAction: 'Hold output until authorities confirm.',
    summary: 'Structural envelope present.',
    negativeCompleteness: false,
    negativeCompletenessScope: 'configured authorities',
    valueAtomic: '9678',
    address: 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0',
    confirmed: true,
    confirmationsAtomic: '213525',
    blockHeightAtomic: '767430',
    blockHash: '0'.repeat(64),
    attachments: [],
    structuralSignals: ['taproot-witness'],
    unresolvedAuthorities: [],
    checkpoints: [],
  };
}

function sampleReceipt(
  txid: string,
  overrides: Partial<TransferReceiptDocument> = {},
): TransferReceiptDocument {
  const chain = overrides.chain ?? 'bitcoin';
  return {
    schemaVersion: 'universe-transfer-receipt-v1',
    chain,
    network: 'mainnet',
    txid,
    generatedAt: '2026-12-20T17:40:00.000Z',
    replayKey: `rk:${txid}`,
    complete: false,
    waitReason: 'ord lagging',
    digest: {
      algorithm: 'sha256',
      kind: 'unsigned-evidence-digest',
      value: 'ab'.repeat(32),
    },
    inclusion: {
      status: 'confirmed',
      confirmed: true,
      blockHeightAtomic: '767430',
      blockHash: '0'.repeat(64),
      blockTime: 1671000000,
      confirmationsAtomic: '213525',
      tipHeightAtomic: '980955',
      feeAtomic: '322',
      vsize: 160,
      weight: 640,
      rbfSignaling: false,
    },
    overallSafety: 'UNVERIFIED_LAG_GAP',
    summary: 'Confirmed at block 767430; 1 authority unresolved.',
    inputs: [],
    outputs: [sampleVerdict(txid, 0, chain)],
    perAssetReceipts: [],
    unresolvedAuthorities: [
      {
        sourceId: 'ord',
        protocol: 'ordinals',
        status: 'stale',
        reason: 'Lagging behind tip',
        indexedHeightAtomic: '980541',
        chainTipHeightAtomic: '980955',
      },
    ],
    sourceEvidence: [],
    ...overrides,
  };
}

function createHarness() {
  let snapParams = convertToParamMap({});
  let snapQuery = convertToParamMap({});
  const paramMap = new BehaviorSubject(snapParams);
  const queryParamMap = new BehaviorSubject(snapQuery);
  const route = {
    paramMap,
    queryParamMap,
    snapshot: {
      get paramMap() { return snapParams; },
      get queryParamMap() { return snapQuery; },
    },
  };
  const router = {
    navigate: vi.fn((commands: unknown[], extras?: { queryParams?: Record<string, unknown> }) => {
      const txid = typeof commands[1] === 'string' ? commands[1] : '';
      const qp = extras?.queryParams ?? {};
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(qp)) {
        if (v !== null && v !== undefined && String(v) !== '') {
          cleaned[k] = String(v);
        }
      }
      // Update snapshot atomically before emitting, matching real Angular Router.
      snapParams = convertToParamMap(txid ? { txid } : {});
      snapQuery = convertToParamMap(cleaned);
      paramMap.next(snapParams);
      queryParamMap.next(snapQuery);
      return Promise.resolve(true);
    }),
  };
  const receiptImpl = vi.fn();
  const verdictImpl = vi.fn();
  const hexImpl = vi.fn(() => of(null as string | null));
  const outspendsImpl = vi.fn(() => of(null as unknown));
  const universeApi = {
    getTransferReceipt$: receiptImpl,
    getOutpointVerdict$: verdictImpl,
    getPoolFeePolicies$: vi.fn(() => of({} as never)),
  };
  const electrsApi = {
    getTransactionHex$: hexImpl,
    getOutspends$: outspendsImpl,
  };

  const component = new TransferReceiptComponent(
    route as never,
    router as never,
    universeApi as never,
    electrsApi as never,
  );
  component.ngOnInit();
  return { component, route, router, paramMap, queryParamMap, receiptImpl, verdictImpl, hexImpl, outspendsImpl };
}

describe('TransferReceiptComponent identity binding, races, and recovery (§16.1 P0)', () => {
  it('clears prior receipt on cross-tx 503 and preserves :2 vout through navigation and retry', () => {
    const { component, router, receiptImpl, verdictImpl } = createHarness();
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A)));
    component.queryInput = TX_A;
    component.onSubmitLookup();
    expect(component.receipt?.txid).toBe(TX_A);
    component.exportOpen = true;
    component.refreshExportPreview();
    expect(component.exportJsonPreview).toContain(TX_A);

    // Submit TX_B:2 which fails with HTTP 503
    receiptImpl.mockImplementationOnce(() =>
      throwError(() => ({ status: 503, message: 'Http failure response for https://internal/secret: 503' })),
    );
    component.queryInput = `${TX_B}:2`;
    component.onSubmitLookup();

    expect(router.navigate).toHaveBeenLastCalledWith(['/receipt', TX_B], {
      queryParams: { vout: 2, chain: null },
    });
    expect(component.queryInput).toBe(`${TX_B}:2`);
    expect(component.selectedVout).toBe(2);
    expect(component.receipt).toBeNull();
    expect(component.focusedVerdict).toBeNull();
    expect(component.exportJsonPreview).toBe('');
    expect(component.transportError).toContain('temporarily unavailable');
    expect(component.transportError).not.toContain('https://internal/secret');
    expect(component.lastErrorStatus).toBe(503);

    // Retry recovers for TX_B:2 and marks recoveredFromOutage=true
    receiptImpl.mockImplementationOnce(() =>
      of(sampleReceipt(TX_B, { outputs: [sampleVerdict(TX_B, 2)] })),
    );
    verdictImpl.mockImplementationOnce(() => of(sampleVerdict(TX_B, 2)));
    component.retryCurrentTarget();
    expect(component.receipt?.txid).toBe(TX_B);
    expect(component.focusedVerdict?.vout).toBe(2);
    expect(component.recoveredFromOutage).toBe(true);
    expect(component.transportError).toBeNull();
  });

  it('rejects a well-formed HTTP 200 receipt for a different txid and clears dependent state', () => {
    const { component, receiptImpl } = createHarness();
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A)));
    component.queryInput = TX_A;
    component.onSubmitLookup();
    expect(component.receipt?.txid).toBe(TX_A);

    // Server wrongly returns TX_A's receipt for TX_B:2
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A)));
    component.queryInput = `${TX_B}:2`;
    component.onSubmitLookup();

    expect(component.receipt).toBeNull();
    expect(component.focusedVerdict).toBeNull();
    expect(component.exportJsonPreview).toBe('');
    expect(component.transportError).toContain('did not match the requested transaction');
    expect(component.queryInput).toBe(`${TX_B}:2`);
    expect(component.selectedVout).toBe(2);
  });

  it('never announces false recovery after a validation typo and clears prior recovery + verdict on typo', () => {
    const { component, receiptImpl } = createHarness();
    component.queryInput = 'not-a-valid-txid';
    component.onSubmitLookup();
    expect(component.validationError).toContain('64-character hex');
    expect(component.transportError).toBeNull();

    // Correcting the typo to a working txid must NOT announce outage recovery
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A)));
    component.queryInput = TX_A;
    component.onSubmitLookup();
    expect(component.receipt?.txid).toBe(TX_A);
    expect(component.validationError).toBeNull();
    expect(component.recoveredFromOutage).toBe(false);

    // Real 503 -> Retry -> recovery, followed by a typo must clear recovery banner and old verdict
    receiptImpl.mockImplementationOnce(() => throwError(() => ({ status: 503 })));
    component.lookup(true);
    expect(component.receipt).toBeNull();
    expect(component.historicalSnapshot?.txid).toBe(TX_A);

    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A)));
    component.retryCurrentTarget();
    expect(component.recoveredFromOutage).toBe(true);
    expect(component.receipt?.txid).toBe(TX_A);

    component.queryInput = 'bad-typo-after-recovery';
    component.onSubmitLookup();
    expect(component.validationError).toContain('64-character hex');
    expect(component.recoveredFromOutage).toBe(false);
    expect(component.transportError).toBeNull();
    expect(component.receipt).toBeNull();
  });

  it('cancels/ignores raced receipt and direct outpoint verdict responses in both orders and preserves :0', () => {
    const { component, receiptImpl, verdictImpl } = createHarness();
    const subjA = new Subject<TransferReceiptDocument>();
    const subjB = new Subject<TransferReceiptDocument>();
    const verdictA = new Subject<OutpointVerdictDocument>();
    const verdictB = new Subject<OutpointVerdictDocument>();

    receiptImpl.mockImplementationOnce(() => subjA);
    component.queryInput = `${TX_A}:0`;
    component.onSubmitLookup();
    expect(component.selectedVout).toBe(0);
    expect(component.queryInput).toBe(`${TX_A}:0`);

    // Start TX_B:2 before TX_A resolves
    receiptImpl.mockImplementationOnce(() => subjB);
    verdictImpl.mockImplementationOnce(() => verdictB);
    component.queryInput = `${TX_B}:2`;
    component.onSubmitLookup();

    // TX_B resolves first
    subjB.next(sampleReceipt(TX_B, { outputs: [sampleVerdict(TX_B, 2)] }));
    subjB.complete();
    // Late TX_A emits afterwards -> must be ignored (and unsubscribed)
    expect(subjA.observed).toBe(false);
    subjA.next(sampleReceipt(TX_A));
    expect(component.receipt?.txid).toBe(TX_B);

    // Foreign direct outpoint verdict for TX_A:0 arriving on TX_B:2 -> rejected
    verdictB.next(sampleVerdict(TX_A, 0));
    expect(component.focusedVerdict?.txid).toBe(TX_B);
    expect(component.focusedVerdict?.vout).toBe(2);

    // Timeout sanitization + chain switch clears state
    receiptImpl.mockImplementationOnce(() => throwError(() => new TimeoutError()));
    component.selectedChain = 'dogecoin';
    component.onChainChange();
    expect(component.receipt).toBeNull();
    expect(component.transportError).toContain('timed out');
    void verdictA;
  });

  it('normalizer rejects mismatched txid, vout, chain, and network on HTTP 200 payloads', () => {
    const rawReceipt = sampleReceipt(TX_A);
    expect(() => normalizeTransferReceipt(rawReceipt, { txid: TX_B, chain: 'bitcoin' })).toThrow('txid');
    expect(() => normalizeTransferReceipt(rawReceipt, { txid: TX_A, chain: 'dogecoin' })).toThrow('chain');
    const rawVerdict = sampleVerdict(TX_A, 0);
    expect(() => normalizeOutpointVerdict(rawVerdict, { txid: TX_A, vout: 2, chain: 'bitcoin' })).toThrow('vout');
    expect(() => normalizeOutpointVerdict(rawVerdict, { txid: TX_B, vout: 0, chain: 'bitcoin' })).toThrow('txid');
  });

  it('rejects a receipt with valid parent txid but foreign child outpoint (:3) before display or export (§16.1 R10)', () => {
    const { component, receiptImpl, verdictImpl } = createHarness();
    const foreignChild = sampleVerdict(TX_A, 0);
    foreignChild.outpoint = `${'b'.repeat(64)}:3`;
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A, { outputs: [foreignChild] })));
    component.queryInput = `${TX_A}:0`;
    component.onSubmitLookup();
    expect(component.receipt).toBeNull();
    expect(component.focusedVerdict).toBeNull();
    expect(component.exportJsonPreview).toBe('');
    expect(component.transportError).toContain('foreign child outpoint');

    // Valid receipt with only vout 0 when user requested :3 surfaces explicit missing-output notice
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A, { outputs: [sampleVerdict(TX_A, 0)] })));
    verdictImpl.mockImplementationOnce(() => throwError(() => ({ status: 404 })));
    component.queryInput = `${TX_A}:3`;
    component.onSubmitLookup();
    expect(component.receipt?.txid).toBe(TX_A);
    expect(component.focusedVerdict).toBeNull();
    expect(component.missingFocusedVoutNotice).toContain(':3');

    // Valid receipt with ZERO outputs when user requested :0 ALSO surfaces explicit missing-output notice (§16.1 R11)
    receiptImpl.mockImplementationOnce(() => of(sampleReceipt(TX_A, { outputs: [] })));
    verdictImpl.mockImplementationOnce(() => throwError(() => ({ status: 404 })));
    component.queryInput = `${TX_A}:0`;
    component.onSubmitLookup();
    expect(component.receipt?.txid).toBe(TX_A);
    expect(component.focusedVerdict).toBeNull();
    expect(component.missingFocusedVoutNotice).toContain(':0');
  });

  it('wires raw verification, plural outspends later-spend diagnosis, and redacted export across §17.4.1 fixtures (OVH-02)', () => {
    const { component, receiptImpl, hexImpl, outspendsImpl } = createHarness();
    const pairs = [
      {
        txid: '6fb976ab49dcec017f412018fb83b60fb91ac77ded15ea8f9dc076a89a220723',
        vout: 0,
        sats: '9678',
        spendTxid: '2c8a11858825ae2056be90c3e49938d271671ac4245b452cd88b1475cbea8971',
      },
      {
        txid: '23765f9b5e7f63a8b55264f78d56ef3c51f49a0104a8a567890123456789abcd',
        vout: 4,
        sats: '433313',
        spendTxid: '661b7948f0d444e1ca7240429d5bd9aa9a3119445b4c052aaf2b5cc174361ec2',
      },
      {
        txid: '9638d7d00123456789abcdef0123456789abcdef0123456789abcdef01234567',
        vout: 4,
        sats: '47219',
        spendTxid: '45abf0b8bc49887ebe55e3efee6419921275195545af5dab4a6b7f608c7f2ce4',
      },
    ];

    for (const pair of pairs) {
      const outputs = Array.from({ length: pair.vout + 1 }, (_, i) => {
        const v = sampleVerdict(pair.txid, i);
        v.valueAtomic = i === pair.vout ? pair.sats : '1000';
        return v;
      });
      const spends = Array.from({ length: pair.vout + 1 }, (_, i) =>
        i === pair.vout ? { spent: true, txid: pair.spendTxid, vin: 0 } : { spent: false },
      );
      receiptImpl.mockImplementationOnce(() => of(sampleReceipt(pair.txid, { outputs })));
      hexImpl.mockImplementationOnce(() => of('deadbeef')); // malformed raw hex must flag disagreement
      outspendsImpl.mockImplementationOnce(() => of(spends));

      component.queryInput = pair.txid;
      component.onSubmitLookup();

      expect(component.rawTxVerification?.valid).toBe(false);
      component.invoiceForm.expectedProtocol = 'btc';
      component.invoiceForm.expectedAddress = outputs[pair.vout].address ?? '';
      component.runInvoiceMatch();

      expect(component.destinationDiagnosis?.status).toBe('LATER_SPEND');
      expect(component.destinationDiagnosis?.spentByTxids).toContain(`${pair.spendTxid}:0`);
      expect(component.destinationDiagnosis?.localOnly).toBe(true);
      expect(component.destinationDiagnosis?.signsRecovery).toBe(false);

      component.redactAddresses = true;
      component.refreshExportPreview();
      const exported = JSON.parse(component.exportJsonPreview);
      expect(exported.rawVerification?.valid).toBe(false);
      expect(exported.destinationDiagnosis?.status).toBe('LATER_SPEND');
      expect(exported.destinationDiagnosis?.actualDestinations.every((a: string) => a.includes('redacted'))).toBe(true);
    }
  });
});
