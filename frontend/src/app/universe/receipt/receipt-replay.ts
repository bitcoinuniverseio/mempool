import { TransferReceiptDocument } from '@app/universe/universe.types';

export interface ReceiptChangeItem {
  scope: 'inclusion' | 'reorg' | 'output-verdict' | 'authority';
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
}

export interface RedactedExportOptions {
  redactAddresses: boolean;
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
  const changes: ReceiptChangeItem[] = [];
  let reorgDetected = false;

  if (previous.inclusion.status !== next.inclusion.status) {
    changes.push({
      scope: 'inclusion',
      target: 'inclusion.status',
      previousValue: previous.inclusion.status,
      nextValue: next.inclusion.status,
      cause: next.inclusion.status === 'confirmed'
        ? 'Transaction confirmed in a block.'
        : 'Transaction inclusion state changed.',
    });
  }

  if (
    previous.inclusion.blockHash &&
    next.inclusion.blockHash &&
    previous.inclusion.blockHash !== next.inclusion.blockHash
  ) {
    reorgDetected = true;
    changes.push({
      scope: 'reorg',
      target: 'inclusion.blockHash',
      previousValue: `${previous.inclusion.blockHeightAtomic ?? '?'}:${previous.inclusion.blockHash.slice(0, 16)}...`,
      nextValue: `${next.inclusion.blockHeightAtomic ?? '?'}:${next.inclusion.blockHash.slice(0, 16)}...`,
      cause: 'Block hash changed for this transaction (chain reorganization detected).',
    });
  } else if (
    previous.inclusion.blockHash &&
    !next.inclusion.blockHash &&
    next.inclusion.status === 'unconfirmed'
  ) {
    reorgDetected = true;
    changes.push({
      scope: 'reorg',
      target: 'inclusion.blockHash',
      previousValue: `${previous.inclusion.blockHeightAtomic ?? '?'}:${previous.inclusion.blockHash.slice(0, 16)}...`,
      nextValue: 'unconfirmed',
      cause: 'Previously confirmed transaction returned to mempool after reorganization.',
    });
  }

  if (previous.inclusion.confirmationsAtomic !== next.inclusion.confirmationsAtomic) {
    changes.push({
      scope: 'inclusion',
      target: 'inclusion.confirmations',
      previousValue: previous.inclusion.confirmationsAtomic ?? '0',
      nextValue: next.inclusion.confirmationsAtomic ?? '0',
      cause: 'Chain tip advanced or reorganized.',
    });
  }

  const prevOutByVout = new Map(previous.outputs.map((o) => [o.vout, o]));
  for (const nextOut of next.outputs) {
    const prevOut = prevOutByVout.get(nextOut.vout);
    if (!prevOut) {continue;}
    if (prevOut.verdict !== nextOut.verdict) {
      changes.push({
        scope: 'output-verdict',
        target: `vout:${nextOut.vout}`,
        previousValue: prevOut.verdict,
        nextValue: nextOut.verdict,
        cause: nextOut.summary,
      });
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
      changes.push({
        scope: 'authority',
        target: key,
        previousValue: prevItem.status,
        nextValue: 'resolved',
        cause: `Authority ${prevItem.sourceId} (${prevItem.protocol}) recovered and is now verified.`,
      });
    }
  }
  for (const [key, nextItem] of nextUnresolved.entries()) {
    if (!prevUnresolved.has(key)) {
      changes.push({
        scope: 'authority',
        target: key,
        previousValue: 'resolved',
        nextValue: nextItem.status,
        cause: `Authority ${nextItem.sourceId} (${nextItem.protocol}) became unresolved: ${nextItem.reason}`,
      });
    }
  }

  return {
    previousGeneratedAt: previous.generatedAt,
    nextGeneratedAt: next.generatedAt,
    reorgDetected,
    changed: changes.length > 0,
    changes,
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
  };
}
