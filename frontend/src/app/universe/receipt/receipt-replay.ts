import { TransferReceiptDocument } from '@app/universe/universe.types';
import { RawTxVerificationResult } from '@app/universe/transaction-fee-integrity';
import { DestinationDiagnosisResult } from './invoice-matcher';

export interface ReceiptChangeItem {
  scope: 'inclusion' | 'reorg' | 'output-verdict' | 'authority' | 'quantity' | 'evidence';
  target: string;
  previousValue: string;
  nextValue: string;
  cause: string;
}

export interface ReceiptReplayDiff {
  previousGeneratedAt: string;
  nextGeneratedAt: string;
  reorgDetected: boolean;
  changed: boolean;
  changes: ReceiptChangeItem[];
  quantityChanges: ReceiptChangeItem[];
  evidenceChanges: ReceiptChangeItem[];
}

export interface RedactedExportOptions {
  redactAddresses: boolean;
  rawVerification?: RawTxVerificationResult | null;
  destinationDiagnosis?: DestinationDiagnosisResult | null;
}

export interface RedactedVoluntaryExport {
  schemaVersion: 'universe-redacted-receipt-export-v1';
  exportedAt: string;
  voluntaryRedactedExport: true;
  addressesRedacted: boolean;
  chain: string;
  network: string;
  txid: string;
  replayKey: string;
  digest: TransferReceiptDocument['digest'];
  overallSafety: TransferReceiptDocument['overallSafety'];
  inclusion: TransferReceiptDocument['inclusion'];
  outputs: Array<{
    vout: number;
    verdict: string;
    valueAtomic: string | null;
    address: string | null;
    attachments: Array<{
      protocol: string;
      assetId: string;
      symbol: string | null;
      amountAtomic: string | null;
    }>;
    unresolvedAuthorityCount: number;
  }>;
  unresolvedAuthorities: TransferReceiptDocument['unresolvedAuthorities'];
  rawVerification?: RawTxVerificationResult;
  destinationDiagnosis?: {
    status: DestinationDiagnosisResult['status'];
    matchedOutputVouts: readonly number[];
    actualAssetVouts: readonly number[];
    actualDestinations: readonly string[];
    spentByTxids: readonly string[];
    unresolvedAuthorityNames: readonly string[];
    hasSharedScriptOutputs: boolean;
    hasZeroValueMatchingOutput: boolean;
    unconfirmedOrReorgRisk: boolean;
    summary: string;
    walletGuidance: string;
  };
}

/**
 * Computes an explicit old -> new replay diff between two receipts for the
 * same transaction, surfacing confirmation progress, reorgs, verdict changes,
 * and authority recoveries or degradations.
 */
export function diffTransferReceipts(
  previous: TransferReceiptDocument,
  next: TransferReceiptDocument,
): ReceiptReplayDiff {
  if (
    previous.chain.toLowerCase() !== next.chain.toLowerCase() ||
    previous.network.toLowerCase() !== next.network.toLowerCase()
  ) {
    throw new Error(
      `Cross-network replay rejected: prior receipt is ${previous.chain}/${previous.network}, current is ${next.chain}/${next.network}.`,
    );
  }
  if (previous.txid.toLowerCase() !== next.txid.toLowerCase()) {
    throw new Error('Transaction ID mismatch: prior receipt belongs to a different transaction.');
  }

  const changes: ReceiptChangeItem[] = [];
  const quantityChanges: ReceiptChangeItem[] = [];
  const evidenceChanges: ReceiptChangeItem[] = [];
  let reorgDetected = false;

  const pushChange = (item: ReceiptChangeItem, bucket: 'quantity' | 'evidence') => {
    changes.push(item);
    if (bucket === 'quantity') {
      quantityChanges.push(item);
    } else {
      evidenceChanges.push(item);
    }
  };

  if (previous.inclusion.status !== next.inclusion.status) {
    pushChange({
      scope: 'inclusion',
      target: 'inclusion.status',
      previousValue: previous.inclusion.status,
      nextValue: next.inclusion.status,
      cause: next.inclusion.status === 'confirmed'
        ? 'Transaction confirmed in a block.'
        : 'Transaction inclusion state changed.',
    }, 'evidence');
  }

  if (
    previous.inclusion.blockHash &&
    next.inclusion.blockHash &&
    previous.inclusion.blockHash !== next.inclusion.blockHash
  ) {
    reorgDetected = true;
    pushChange({
      scope: 'reorg',
      target: 'inclusion.blockHash',
      previousValue: `${previous.inclusion.blockHeightAtomic ?? '?'}:${previous.inclusion.blockHash.slice(0, 16)}...`,
      nextValue: `${next.inclusion.blockHeightAtomic ?? '?'}:${next.inclusion.blockHash.slice(0, 16)}...`,
      cause: 'Block hash changed for this transaction (chain reorganization detected; prior descendants invalidated).',
    }, 'evidence');
  } else if (
    previous.inclusion.blockHash &&
    !next.inclusion.blockHash &&
    next.inclusion.status === 'unconfirmed'
  ) {
    reorgDetected = true;
    pushChange({
      scope: 'reorg',
      target: 'inclusion.blockHash',
      previousValue: `${previous.inclusion.blockHeightAtomic ?? '?'}:${previous.inclusion.blockHash.slice(0, 16)}...`,
      nextValue: 'unconfirmed',
      cause: 'Previously confirmed transaction returned to mempool after reorganization.',
    }, 'evidence');
  }

  if (previous.inclusion.confirmationsAtomic !== next.inclusion.confirmationsAtomic) {
    pushChange({
      scope: 'inclusion',
      target: 'inclusion.confirmations',
      previousValue: previous.inclusion.confirmationsAtomic ?? '0',
      nextValue: next.inclusion.confirmationsAtomic ?? '0',
      cause: 'Chain tip advanced or reorganized.',
    }, 'evidence');
  }

  const prevOutByVout = new Map(previous.outputs.map((o) => [o.vout, o]));
  for (const nextOut of next.outputs) {
    const prevOut = prevOutByVout.get(nextOut.vout);
    if (!prevOut) {continue;}
    if (prevOut.verdict !== nextOut.verdict) {
      pushChange({
        scope: 'output-verdict',
        target: `vout:${nextOut.vout}`,
        previousValue: prevOut.verdict,
        nextValue: nextOut.verdict,
        cause: nextOut.summary,
      }, 'evidence');
    }
    if (prevOut.valueAtomic !== nextOut.valueAtomic) {
      pushChange({
        scope: 'quantity',
        target: `vout:${nextOut.vout}:base`,
        previousValue: prevOut.valueAtomic ?? 'unknown',
        nextValue: nextOut.valueAtomic ?? 'unknown',
        cause: 'Base output satoshi value changed between checks.',
      }, 'quantity');
    }
    const prevAtt = new Map(prevOut.attachments.map((a) => [`${a.protocol}:${a.assetId}`, a]));
    const nextAtt = new Map(nextOut.attachments.map((a) => [`${a.protocol}:${a.assetId}`, a]));
    for (const [k, a] of nextAtt.entries()) {
      const prior = prevAtt.get(k);
      if (!prior) {
        pushChange({
          scope: 'quantity',
          target: `vout:${nextOut.vout}:${k}`,
          previousValue: 'absent',
          nextValue: a.amountAtomic ?? 'present',
          cause: `Asset ${k} resolved on output #${nextOut.vout}.`,
        }, 'quantity');
      } else if (prior.amountAtomic !== a.amountAtomic) {
        pushChange({
          scope: 'quantity',
          target: `vout:${nextOut.vout}:${k}`,
          previousValue: prior.amountAtomic ?? 'unknown',
          nextValue: a.amountAtomic ?? 'unknown',
          cause: `Resolved atomic amount changed for ${k} on output #${nextOut.vout}.`,
        }, 'quantity');
      }
    }
    for (const [k, prior] of prevAtt.entries()) {
      if (!nextAtt.has(k)) {
        pushChange({
          scope: 'quantity',
          target: `vout:${nextOut.vout}:${k}`,
          previousValue: prior.amountAtomic ?? 'present',
          nextValue: 'absent',
          cause: `Asset ${k} no longer attributed to output #${nextOut.vout}.`,
        }, 'quantity');
      }
    }
  }

  const prevUnresolved = new Map(
    previous.unresolvedAuthorities.map((u) => [`${u.sourceId}:${u.protocol}`, u]),
  );
  const nextUnresolved = new Map(
    next.unresolvedAuthorities.map((u) => [`${u.sourceId}:${u.protocol}`, u]),
  );

  for (const [key, prevItem] of prevUnresolved.entries()) {
    if (!nextUnresolved.has(key)) {
      pushChange({
        scope: 'authority',
        target: key,
        previousValue: prevItem.status,
        nextValue: 'resolved',
        cause: `Authority ${prevItem.sourceId} (${prevItem.protocol}) recovered and is now verified.`,
      }, 'evidence');
    }
  }
  for (const [key, nextItem] of nextUnresolved.entries()) {
    if (!prevUnresolved.has(key)) {
      pushChange({
        scope: 'authority',
        target: key,
        previousValue: 'resolved',
        nextValue: nextItem.status,
        cause: `Authority ${nextItem.sourceId} (${nextItem.protocol}) became unresolved: ${nextItem.reason}`,
      }, 'evidence');
    }
  }

  return {
    previousGeneratedAt: previous.generatedAt,
    nextGeneratedAt: next.generatedAt,
    reorgDetected,
    changed: changes.length > 0,
    changes,
    quantityChanges,
    evidenceChanges,
  };
}

function redactAddressValue(address: string | null, redact: boolean): string | null {
  if (!address) {return null;}
  if (!redact) {return address;}
  if (address.length <= 10) {return '[REDACTED_ADDRESS]';}
  return `${address.slice(0, 6)}...${address.slice(-4)} (redacted)`;
}

/**
 * Builds a voluntary redacted receipt export containing only public chain
 * evidence. Local invoice notes, PSBT bytes, and xpubs are never included.
 */
export function buildRedactedVoluntaryExport(
  receipt: TransferReceiptDocument,
  options: RedactedExportOptions = { redactAddresses: true },
): RedactedVoluntaryExport {
  return {
    schemaVersion: 'universe-redacted-receipt-export-v1',
    exportedAt: new Date().toISOString(),
    voluntaryRedactedExport: true,
    addressesRedacted: options.redactAddresses,
    chain: receipt.chain,
    network: receipt.network,
    txid: receipt.txid,
    replayKey: receipt.replayKey,
    digest: receipt.digest,
    overallSafety: receipt.overallSafety,
    inclusion: receipt.inclusion,
    outputs: receipt.outputs.map((out) => ({
      vout: out.vout,
      verdict: out.verdict,
      valueAtomic: out.valueAtomic,
      address: redactAddressValue(out.address, options.redactAddresses),
      attachments: out.attachments.map((att) => ({
        protocol: att.protocol,
        assetId: att.assetId,
        symbol: att.symbol,
        amountAtomic: att.amountAtomic,
      })),
      unresolvedAuthorityCount: out.unresolvedAuthorities.length,
    })),
    unresolvedAuthorities: receipt.unresolvedAuthorities,
    ...(options.rawVerification ? { rawVerification: options.rawVerification } : {}),
    ...(options.destinationDiagnosis
      ? {
          destinationDiagnosis: {
            status: options.destinationDiagnosis.status,
            matchedOutputVouts: options.destinationDiagnosis.matchedOutputVouts,
            actualAssetVouts: options.destinationDiagnosis.actualAssetVouts,
            actualDestinations: options.destinationDiagnosis.actualDestinations
              .map((addr) => redactAddressValue(addr, options.redactAddresses))
              .filter((addr): addr is string => addr !== null),
            spentByTxids: options.destinationDiagnosis.spentByTxids,
            unresolvedAuthorityNames: options.destinationDiagnosis.unresolvedAuthorityNames,
            hasSharedScriptOutputs: options.destinationDiagnosis.hasSharedScriptOutputs,
            hasZeroValueMatchingOutput: options.destinationDiagnosis.hasZeroValueMatchingOutput,
            unconfirmedOrReorgRisk: options.destinationDiagnosis.unconfirmedOrReorgRisk,
            summary: options.destinationDiagnosis.summary,
            walletGuidance: options.destinationDiagnosis.walletGuidance,
          },
        }
      : {}),
  };
}
