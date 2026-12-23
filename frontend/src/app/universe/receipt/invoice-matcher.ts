import {
  OutpointVerdictDocument,
  TransferReceiptDocument,
} from '@app/universe/universe.types';

export interface ExpectedInvoiceInput {
  expectedNetwork: string;
  expectedAddress: string;
  expectedProtocol: string;
  expectedAssetId: string;
  expectedSymbol?: string;
  expectedAmountAtomic: string;
  minConfirmations: number;
  priorSettledTxid?: string;
}

export type InvoiceMatchStatus =
  | 'MATCHED'
  | 'PENDING_CONFIRMATIONS'
  | 'UNVERIFIED_AUTHORITY'
  | 'AMOUNT_REQUIRED'
  | 'MISMATCH';

export interface InvoiceCheckFinding {
  code:
    | 'NETWORK_MISMATCH'
    | 'AMOUNT_REQUIRED'
    | 'UNRESOLVED_AUTHORITY'
    | 'DUPLICATE_PAYMENT_TXID'
    | 'DUPLICATE_OUTPUTS'
    | 'WRONG_SAME_TICKER_ASSET'
    | 'ADDRESS_NOT_FOUND'
    | 'ASSET_NOT_FOUND'
    | 'UNDERPAYMENT'
    | 'OVERPAYMENT'
    | 'SPLIT_PAYMENT'
    | 'INSUFFICIENT_CONFIRMATIONS'
    | 'RBF_REPLACEMENT_RISK';
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface InvoiceMatchResult {
  status: InvoiceMatchStatus;
  matchedOutputs: number[];
  observedAmountAtomic: string;
  expectedAmountAtomic: string;
  confirmations: number;
  findings: InvoiceCheckFinding[];
  localOnly: true;
}

function parseBigIntSafe(value: string | null | undefined): bigint | null {
  if (typeof value !== 'string') {return null;}
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {return null;}
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

function normalizeId(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/** An unresolved source may cover several protocols, listed with commas. */
function coversProtocol(protocols: string, expected: string): boolean {
  return protocols.split(',').some((item) => normalizeId(item) === expected);
}

/**
 * Pure local comparison of an expected invoice against a fetched transfer
 * receipt. Runs exclusively in browser memory with zero network uploads.
 */
export function matchExpectedInvoice(
  receipt: TransferReceiptDocument,
  expected: ExpectedInvoiceInput,
): InvoiceMatchResult {
  const findings: InvoiceCheckFinding[] = [];
  const expectedAmount = parseBigIntSafe(expected.expectedAmountAtomic) ?? 0n;
  const expectedNet = normalizeId(expected.expectedNetwork);
  const receiptNet = normalizeId(receipt.network);
  const expectedAddr = expected.expectedAddress.trim();
  const expectedProto = normalizeId(expected.expectedProtocol);
  const expectedAsset = normalizeId(expected.expectedAssetId);
  const expectedSym = normalizeId(expected.expectedSymbol);

  const confirmations = Number(receipt.inclusion.confirmationsAtomic ?? '0') || 0;

  if (expectedNet && receiptNet && expectedNet !== receiptNet) {
    findings.push({
      code: 'NETWORK_MISMATCH',
      severity: 'error',
      message: `Expected network ${expected.expectedNetwork}, but receipt is on ${receipt.network}.`,
    });
  }

  if (
    expected.priorSettledTxid &&
    normalizeId(expected.priorSettledTxid) !== '' &&
    normalizeId(expected.priorSettledTxid) !== normalizeId(receipt.txid)
  ) {
    findings.push({
      code: 'DUPLICATE_PAYMENT_TXID',
      severity: 'warning',
      message: `A prior settled txid (${expected.priorSettledTxid.slice(0, 12)}...) was supplied. Verify this is not a duplicate payment.`,
    });
  }

  const unresolvedForExpected = receipt.unresolvedAuthorities.filter((item) => {
    return !expectedProto || expectedProto === 'btc' || coversProtocol(item.protocol, expectedProto);
  });

  if (expectedProto && expectedProto !== 'btc' && unresolvedForExpected.length > 0) {
    findings.push({
      code: 'UNRESOLVED_AUTHORITY',
      severity: 'error',
      message: `Authority for ${expected.expectedProtocol} is currently unresolved (${unresolvedForExpected[0].status}: ${unresolvedForExpected[0].reason}). Cannot confirm invoice settlement.`,
    });
  }

  // An incomplete receipt can show that something arrived, never that it is
  // all settled or that something is absent.
  const incomplete = !receipt.complete || receipt.outputs.length === 0;
  if (incomplete && !findings.some((f) => f.code === 'UNRESOLVED_AUTHORITY')) {
    findings.push({
      code: 'UNRESOLVED_AUTHORITY',
      severity: 'error',
      message: 'This receipt is incomplete, so the payment can\'t be confirmed or ruled out yet.',
    });
  }

  if (receipt.inclusion.confirmed === false && receipt.inclusion.rbfSignaling === true) {
    findings.push({
      code: 'RBF_REPLACEMENT_RISK',
      severity: 'warning',
      message: 'Transaction is unconfirmed and signals RBF replacement. Wait for confirmation before final settlement.',
    });
  }

  const addressOutputs: OutpointVerdictDocument[] = expectedAddr
    ? receipt.outputs.filter((out) => (out.address ?? '').trim() === expectedAddr)
    : receipt.outputs;

  if (expectedAddr && addressOutputs.length === 0 && !incomplete) {
    findings.push({
      code: 'ADDRESS_NOT_FOUND',
      severity: 'error',
      message: `No output in this transaction pays destination address ${expectedAddr}.`,
    });
  }

  let totalObserved = 0n;
  const matchedOutputs: number[] = [];

  if (!expectedProto || expectedProto === 'btc') {
    for (const out of addressOutputs) {
      const sats = parseBigIntSafe(out.valueAtomic) ?? 0n;
      if (sats > 0n) {
        totalObserved += sats;
        matchedOutputs.push(out.vout);
      }
    }
  } else {
    let sawSameSymbolWrongAsset = false;
    for (const out of addressOutputs) {
      let outputMatched = false;
      for (const att of out.attachments) {
        const attProto = normalizeId(att.protocol);
        const attId = normalizeId(att.assetId);
        const attSym = normalizeId(att.symbol);
        if (attProto !== expectedProto) {continue;}
        if (expectedAsset && attId === expectedAsset) {
          const qty = parseBigIntSafe(att.amountAtomic) ?? 0n;
          totalObserved += qty;
          outputMatched = true;
        } else if (expectedSym && attSym === expectedSym && expectedAsset && attId !== expectedAsset) {
          sawSameSymbolWrongAsset = true;
        }
      }
      if (outputMatched) {
        matchedOutputs.push(out.vout);
      }
    }
    if (sawSameSymbolWrongAsset) {
      findings.push({
        code: 'WRONG_SAME_TICKER_ASSET',
        severity: 'error',
        message: `Destination received a token sharing ticker ${expected.expectedSymbol}, but its exact asset ID does not match ${expected.expectedAssetId}.`,
      });
    }
    if (matchedOutputs.length === 0 && addressOutputs.length > 0 && !incomplete) {
      findings.push({
        code: 'ASSET_NOT_FOUND',
        severity: 'error',
        message: `No matching ${expected.expectedProtocol} asset (${expected.expectedAssetId}) was found on the destination output(s).`,
      });
    }
  }

  if (matchedOutputs.length > 1) {
    findings.push({
      code: 'SPLIT_PAYMENT',
      severity: 'info',
      message: `Expected asset arrived split across ${matchedOutputs.length} outputs (vouts ${matchedOutputs.join(', ')}).`,
    });
  }

  if (expectedAmount > 0n && matchedOutputs.length > 0) {
    if (totalObserved < expectedAmount) {
      findings.push({
        code: 'UNDERPAYMENT',
        severity: 'error',
        message: `Underpayment: observed ${totalObserved.toString()} atomic units vs expected ${expectedAmount.toString()}.`,
      });
    } else if (totalObserved > expectedAmount) {
      findings.push({
        code: 'OVERPAYMENT',
        severity: 'warning',
        message: `Overpayment: observed ${totalObserved.toString()} atomic units vs expected ${expectedAmount.toString()}.`,
      });
    }
  }

  if (confirmations < Math.max(0, expected.minConfirmations)) {
    findings.push({
      code: 'INSUFFICIENT_CONFIRMATIONS',
      severity: 'warning',
      message: `Observed ${confirmations} confirmation(s); invoice requires at least ${expected.minConfirmations}.`,
    });
  }

  if (expectedAmount === 0n) {
    findings.push({
      code: 'AMOUNT_REQUIRED',
      severity: 'warning',
      message: 'Enter the amount you expect to check whether this payment matches.',
    });
  }

  const hasUnresolved = findings.some((f) => f.code === 'UNRESOLVED_AUTHORITY');
  const hasHardError = findings.some(
    (f) => f.severity === 'error' && f.code !== 'UNRESOLVED_AUTHORITY',
  );
  const needsConfirmations = findings.some((f) => f.code === 'INSUFFICIENT_CONFIRMATIONS');

  let status: InvoiceMatchStatus = 'MATCHED';
  if (hasUnresolved) {
    status = 'UNVERIFIED_AUTHORITY';
  } else if (hasHardError) {
    status = 'MISMATCH';
  } else if (expectedAmount === 0n) {
    status = 'AMOUNT_REQUIRED';
  } else if (needsConfirmations || receipt.inclusion.confirmed !== true) {
    status = 'PENDING_CONFIRMATIONS';
  } else if (matchedOutputs.length === 0) {
    status = 'MISMATCH';
  }

  return {
    status,
    matchedOutputs,
    observedAmountAtomic: totalObserved.toString(),
    expectedAmountAtomic: expectedAmount.toString(),
    confirmations,
    findings,
    localOnly: true,
  };
}

export type DestinationDiagnosisStatus =
  | 'MATCHED'
  | 'WRONG_DESTINATION'
  | 'WRONG_NETWORK'
  | 'MISSING_AUTHORITY'
  | 'LATER_SPEND'
  | 'NOT_FOUND_VERIFIED';

export interface OutpointSpendStatus {
  readonly spent: boolean;
  readonly txid?: string | null;
  readonly vin?: number | null;
}

export interface DestinationDiagnosisInput {
  readonly expectedNetwork?: string;
  readonly expectedDestination?: string;
  readonly expectedProtocol?: string;
  readonly expectedAssetId?: string;
  readonly outspends?: readonly OutpointSpendStatus[] | null;
}

export interface DestinationDiagnosisResult {
  readonly status: DestinationDiagnosisStatus;
  readonly matchedOutputVouts: readonly number[];
  readonly actualAssetVouts: readonly number[];
  readonly actualDestinations: readonly string[];
  readonly spentByTxids: readonly string[];
  readonly unresolvedAuthorityNames: readonly string[];
  readonly hasSharedScriptOutputs: boolean;
  readonly hasZeroValueMatchingOutput: boolean;
  readonly unconfirmedOrReorgRisk: boolean;
  readonly summary: string;
  readonly walletGuidance: string;
  readonly localOnly: true;
  readonly signsRecovery: false;
}

/**
 * Pure local wrong-destination diagnosis (Fresh21 §16.1).
 * Compares optional expected public address/script and asset against verified
 * receipt outputs with zero network uploads and zero recovery signing.
 * Explicitly separates wrong destination, wrong network, missing authority,
 * later spend, change/shared scripts, genuine zero values, and reorg risk.
 */
export function diagnoseWrongDestination(
  receipt: TransferReceiptDocument,
  input: DestinationDiagnosisInput,
): DestinationDiagnosisResult {
  const expectedNet = normalizeId(input.expectedNetwork);
  const receiptNet = normalizeId(receipt.network);
  const expectedDest = (input.expectedDestination ?? '').trim();
  const expectedProto = normalizeId(input.expectedProtocol);
  const expectedAsset = normalizeId(input.expectedAssetId);
  const unconfirmedOrReorgRisk =
    receipt.inclusion.confirmed !== true || receipt.inclusion.rbfSignaling === true;

  const base = {
    localOnly: true as const,
    signsRecovery: false as const,
    unconfirmedOrReorgRisk,
  };

  if (expectedNet && receiptNet && expectedNet !== receiptNet) {
    return {
      ...base,
      status: 'WRONG_NETWORK',
      matchedOutputVouts: [],
      actualAssetVouts: [],
      actualDestinations: [],
      spentByTxids: [],
      unresolvedAuthorityNames: [],
      hasSharedScriptOutputs: false,
      hasZeroValueMatchingOutput: false,
      summary: `Expected network ${input.expectedNetwork}, but receipt is on ${receipt.network}. Verification stopped before matching outputs.`,
      walletGuidance: 'Switch to the matching network in Universe Wallet (read-only view) to inspect balances. Never sign recovery transactions on the wrong network.',
    };
  }

  const relevantUnresolved = receipt.unresolvedAuthorities.filter((u) => {
    return !expectedProto || expectedProto === 'btc' || coversProtocol(u.protocol, expectedProto);
  });

  const outputsMatchingDest = expectedDest
    ? receipt.outputs.filter((out) => (out.address ?? '').trim() === expectedDest)
    : receipt.outputs;

  const hasSharedScriptOutputs = outputsMatchingDest.length > 1;

  const carriesExpectedAsset = (out: OutpointVerdictDocument): boolean => {
    if (!expectedProto || expectedProto === 'btc') {
      return out.valueAtomic !== null && /^\d+$/.test(out.valueAtomic);
    }
    return out.attachments.some((att) => {
      if (normalizeId(att.protocol) !== expectedProto) {return false;}
      return !expectedAsset || normalizeId(att.assetId) === expectedAsset;
    });
  };

  const outputsWithAssetAnywhere = receipt.outputs.filter(carriesExpectedAsset);
  const matchedOutputs = outputsMatchingDest.filter(carriesExpectedAsset);
  const hasZeroValueMatchingOutput = matchedOutputs.some((out) => out.valueAtomic === '0');

  // Check if a matching output was later spent (only when exact outspends array aligns with outputs).
  const outspends = Array.isArray(input.outspends) ? input.outspends : null;
  const spentMatches: string[] = [];
  if (outspends) {
    for (const out of matchedOutputs) {
      const spend = outspends[out.vout];
      if (spend?.spent === true) {
        spentMatches.push(spend.txid ? `${spend.txid}${spend.vin != null ? `:${spend.vin}` : ''}` : `vout:${out.vout}`);
      }
    }
  }

  if (spentMatches.length > 0 && matchedOutputs.length > 0) {
    return {
      ...base,
      status: 'LATER_SPEND',
      matchedOutputVouts: matchedOutputs.map((o) => o.vout),
      actualAssetVouts: outputsWithAssetAnywhere.map((o) => o.vout),
      actualDestinations: Array.from(new Set(matchedOutputs.map((o) => o.address).filter((a): a is string => !!a))),
      spentByTxids: spentMatches,
      unresolvedAuthorityNames: relevantUnresolved.map((u) => u.sourceId),
      hasSharedScriptOutputs,
      hasZeroValueMatchingOutput,
      summary: `Output arrived at the expected destination (vout ${matchedOutputs.map((o) => o.vout).join(', ')}), then was spent later (${spentMatches.join(', ')}).`,
      walletGuidance: 'Inspect the spending transaction in Universe Explorer and verify UTXO history in Universe Wallet (read-only). No signing is performed here.',
    };
  }

  if (matchedOutputs.length > 0) {
    if (!receipt.complete) {
      return {
        ...base,
        status: 'MISSING_AUTHORITY',
        matchedOutputVouts: matchedOutputs.map((o) => o.vout),
        actualAssetVouts: outputsWithAssetAnywhere.map((o) => o.vout),
        actualDestinations: Array.from(new Set(matchedOutputs.map((o) => o.address).filter((a): a is string => !!a))),
        spentByTxids: [],
        unresolvedAuthorityNames: relevantUnresolved.map((u) => u.sourceId),
        hasSharedScriptOutputs,
        hasZeroValueMatchingOutput,
        summary: relevantUnresolved.length > 0
          ? `Verification stopped: authority ${relevantUnresolved[0].sourceId} is ${relevantUnresolved[0].status} (${relevantUnresolved[0].reason}).`
          : 'Verification stopped: this receipt is incomplete.',
        walletGuidance: 'Wait for the authority to recover and re-run changed-only replay before moving the output in Universe Wallet.',
      };
    }
    return {
      ...base,
      status: 'MATCHED',
      matchedOutputVouts: matchedOutputs.map((o) => o.vout),
      actualAssetVouts: outputsWithAssetAnywhere.map((o) => o.vout),
      actualDestinations: Array.from(new Set(matchedOutputs.map((o) => o.address).filter((a): a is string => !!a))),
      spentByTxids: [],
      unresolvedAuthorityNames: [],
      hasSharedScriptOutputs,
      hasZeroValueMatchingOutput,
      summary: `Matched expected destination on vout ${matchedOutputs.map((o) => o.vout).join(', ')}${hasSharedScriptOutputs ? ' (shared script / change outputs present)' : ''}${hasZeroValueMatchingOutput ? ' (includes genuine 0-sat output)' : ''}.`,
      walletGuidance: 'Confirm the outpoint in Universe Wallet read-only view before spending; keep asset-bearing outputs frozen from plain BTC coin selection.',
    };
  }

  // Asset was verified on a DIFFERENT destination output in the same transaction!
  if (expectedDest && outputsWithAssetAnywhere.length > 0) {
    const actualDests = Array.from(
      new Set(outputsWithAssetAnywhere.map((o) => o.address).filter((a): a is string => !!a)),
    );
    return {
      ...base,
      status: 'WRONG_DESTINATION',
      matchedOutputVouts: [],
      actualAssetVouts: outputsWithAssetAnywhere.map((o) => o.vout),
      actualDestinations: actualDests,
      spentByTxids: [],
      unresolvedAuthorityNames: relevantUnresolved.map((u) => u.sourceId),
      hasSharedScriptOutputs: false,
      hasZeroValueMatchingOutput: false,
      summary: `Expected asset landed on a different output (vout ${outputsWithAssetAnywhere.map((o) => o.vout).join(', ')}${actualDests.length ? ` -> ${actualDests.join(', ')}` : ''}) instead of ${expectedDest}.`,
      walletGuidance: 'Open the actual receiving address in Universe Wallet (read-only watch) to check whether it is your payment or change address before taking any action. Explorer never signs recovery transactions.',
    };
  }

  if (relevantUnresolved.length > 0 || !receipt.complete || receipt.outputs.length === 0) {
    const names = relevantUnresolved.length
      ? relevantUnresolved.map((u) => u.sourceId)
      : receipt.unresolvedAuthorities.map((u) => u.sourceId);
    return {
      ...base,
      status: 'MISSING_AUTHORITY',
      matchedOutputVouts: [],
      actualAssetVouts: [],
      actualDestinations: [],
      spentByTxids: [],
      unresolvedAuthorityNames: names,
      hasSharedScriptOutputs,
      hasZeroValueMatchingOutput: false,
      summary: `Verification stopped: protocol coverage is incomplete (${names.join(', ') || 'authority unavailable'}). Cannot rule out delivery or misrouting.`,
      walletGuidance: 'Save this local watch case and recheck after authorities recover. Do not assume the asset is missing or safe to spend.',
    };
  }

  return {
    ...base,
    status: 'NOT_FOUND_VERIFIED',
    matchedOutputVouts: [],
    actualAssetVouts: [],
    actualDestinations: [],
    spentByTxids: [],
    unresolvedAuthorityNames: [],
    hasSharedScriptOutputs,
    hasZeroValueMatchingOutput: false,
    summary: 'All required authorities are complete and neither the expected destination nor the expected asset appeared in this transaction.',
    walletGuidance: 'Verify the transaction ID and expected address in Universe Wallet (read-only).',
  };
}
