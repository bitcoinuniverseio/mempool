import { TransferReceiptDocument } from '@app/universe/universe.types';
import { ExpectedInvoiceInput, InvoiceMatchResult, matchExpectedInvoice } from './invoice-matcher';

export const MAX_LOCAL_QUEUE_CASES = 100;
export const MAX_BATCH_SIZE = 25;

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const TXID_RE = /^[0-9a-fA-F]{64}$/;

export interface MerchantExceptionCase {
  caseId: string;
  rowDigest: string;
  txid: string;
  vout: number | null;
  chain: string;
  network: string;
  expected: ExpectedInvoiceInput;
  dependencyKey: string;
  authorityId: string;
  protocol: string;
  status: 'pending-recheck' | 'matched' | 'mismatch' | 'cancelled';
  reason: string;
  earliestRecheckAt: string;
  addedAt: string;
  lastCheckedAt: string;
  lastResult: InvoiceMatchResult | null;
}

export interface DependencyExceptionGroup {
  dependencyKey: string;
  authorityId: string;
  protocol: string;
  caseCount: number;
  earliestRecheckAt: string;
  cases: MerchantExceptionCase[];
}

export interface CsvImportResult {
  imported: MerchantExceptionCase[];
  duplicatesSkipped: number;
  invalidRows: number;
  cappedRows: number;
}

/**
 * Neutralizes spreadsheet formula injection characters (`=`, `+`, `-`, `@`, tab, CR)
 * before CSV export so local merchant spreadsheets never execute attacker-controlled cells.
 */
export function sanitizeCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function stableRowDigest(txid: string, vout: number | null, assetId: string, amountAtomic: string): string {
  const input = `${txid.toLowerCase()}|${vout === null ? 'any' : vout}|${assetId.trim().toLowerCase()}|${amountAtomic.trim()}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Builds a bounded local merchant exception case from a receipt and optional invoice expectation.
 * Runs strictly in browser memory with zero network upload or account tracking.
 */
export function buildExceptionCaseFromReceipt(
  receipt: TransferReceiptDocument,
  expected: ExpectedInvoiceInput,
  vout: number | null = null,
  nowIso = new Date().toISOString(),
  recheckDelaySeconds = 60,
): MerchantExceptionCase {
  const match = matchExpectedInvoice(receipt, expected);
  const firstUnresolved = receipt.unresolvedAuthorities[0];
  const isMatched = match.status === 'MATCHED';
  const isPending =
    match.status === 'UNVERIFIED_AUTHORITY' ||
    match.status === 'AMOUNT_REQUIRED' ||
    match.status === 'PENDING_CONFIRMATIONS';
  const authorityId = firstUnresolved?.sourceId ?? (isMatched ? 'verified' : 'invoice-mismatch');
  const protocol = firstUnresolved?.protocol ?? (expected.expectedProtocol || 'bitcoin');
  const dependencyKey = `${receipt.chain}:${receipt.network}:${authorityId}:${protocol}`;
  const earliestMs = Date.parse(nowIso) + Math.max(15, recheckDelaySeconds) * 1000;
  const status: MerchantExceptionCase['status'] =
    isMatched
      ? 'matched'
      : firstUnresolved || isPending
        ? 'pending-recheck'
        : 'mismatch';
  const reason =
    firstUnresolved?.reason ??
    match.findings[0]?.message ??
    (isMatched ? 'Matched expected invoice.' : 'Requires manual review.');
  const rowDigest = stableRowDigest(
    receipt.txid,
    vout,
    expected.expectedAssetId || expected.expectedProtocol || 'btc',
    expected.expectedAmountAtomic || '0',
  );
  return {
    caseId: `exc_${rowDigest}`,
    rowDigest,
    txid: receipt.txid.toLowerCase(),
    vout,
    chain: receipt.chain,
    network: receipt.network,
    expected: { ...expected },
    dependencyKey,
    authorityId,
    protocol,
    status,
    reason,
    earliestRecheckAt: new Date(earliestMs).toISOString(),
    addedAt: nowIso,
    lastCheckedAt: nowIso,
    lastResult: match,
  };
}

/**
 * Adds or updates a case inside a bounded local queue (preserving MAX_LOCAL_QUEUE_CASES
 * and deduplicating by rowDigest).
 */
export function upsertExceptionCase(
  queue: readonly MerchantExceptionCase[],
  nextCase: MerchantExceptionCase,
  maxCases = MAX_LOCAL_QUEUE_CASES,
): MerchantExceptionCase[] {
  const filtered = queue.filter((item) => item.rowDigest !== nextCase.rowDigest);
  return [nextCase, ...filtered].slice(0, maxCases);
}

/**
 * Cancels a queued case by caseId without mutating the input array.
 */
export function cancelExceptionCase(
  queue: readonly MerchantExceptionCase[],
  caseId: string,
): MerchantExceptionCase[] {
  return queue.map((item) =>
    item.caseId === caseId ? { ...item, status: 'cancelled' } : item,
  );
}

/**
 * Groups active (non-cancelled) exception cases by shared dependency and earliest
 * eligible recheck timestamp to eliminate redundant lookups.
 */
export function groupExceptionsByDependency(
  queue: readonly MerchantExceptionCase[],
): DependencyExceptionGroup[] {
  const buckets = new Map<string, MerchantExceptionCase[]>();
  for (const item of queue) {
    if (item.status === 'cancelled') {continue;}
    const list = buckets.get(item.dependencyKey) ?? [];
    list.push(item);
    buckets.set(item.dependencyKey, list);
  }
  const groups: DependencyExceptionGroup[] = [];
  for (const [dependencyKey, cases] of buckets.entries()) {
    const sorted = [...cases].sort((a, b) => a.earliestRecheckAt.localeCompare(b.earliestRecheckAt));
    groups.push({
      dependencyKey,
      authorityId: sorted[0].authorityId,
      protocol: sorted[0].protocol,
      caseCount: sorted.length,
      earliestRecheckAt: sorted[0].earliestRecheckAt,
      cases: sorted,
    });
  }
  return groups.sort((a, b) => b.caseCount - a.caseCount || a.earliestRecheckAt.localeCompare(b.earliestRecheckAt));
}

/**
 * Parses a capped local CSV (`txid,vout,protocol,assetId,amountAtomic,address,minConfirmations`)
 * into deduplicated local queue entries without uploading any data.
 */
export function parseLocalMerchantCsv(
  csvText: string,
  existingQueue: readonly MerchantExceptionCase[] = [],
  nowIso = new Date().toISOString(),
  maxCases = MAX_LOCAL_QUEUE_CASES,
): CsvImportResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const existingDigests = new Set(existingQueue.map((c) => c.rowDigest));
  const imported: MerchantExceptionCase[] = [];
  let duplicatesSkipped = 0;
  let invalidRows = 0;
  let cappedRows = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (i === 0 && cols[0]?.toLowerCase() === 'txid') {continue;}
    const txid = (cols[0] ?? '').toLowerCase();
    if (!TXID_RE.test(txid)) {
      invalidRows += 1;
      continue;
    }
    const vout = cols[1] && /^\d+$/.test(cols[1]) ? Number(cols[1]) : null;
    const protocol = (cols[2] || 'btc').toLowerCase();
    const assetId = cols[3] || '';
    const amountAtomic = cols[4] || '0';
    const address = cols[5] || '';
    const minConfirmations = cols[6] && /^\d+$/.test(cols[6]) ? Number(cols[6]) : 1;

    const rowDigest = stableRowDigest(txid, vout, assetId || protocol, amountAtomic);
    if (existingDigests.has(rowDigest)) {
      duplicatesSkipped += 1;
      continue;
    }
    if (existingQueue.length + imported.length >= maxCases) {
      cappedRows += 1;
      continue;
    }
    existingDigests.add(rowDigest);
    imported.push({
      caseId: `exc_${rowDigest}`,
      rowDigest,
      txid,
      vout,
      chain: 'bitcoin',
      network: 'mainnet',
      expected: {
        expectedNetwork: 'mainnet',
        expectedAddress: address,
        expectedProtocol: protocol,
        expectedAssetId: assetId,
        expectedSymbol: '',
        expectedAmountAtomic: amountAtomic,
        minConfirmations,
        priorSettledTxid: '',
      },
      dependencyKey: `bitcoin:mainnet:pending-lookup:${protocol}`,
      authorityId: 'pending-lookup',
      protocol,
      status: 'pending-recheck',
      reason: 'Imported from local CSV; queued within bounded batch limits.',
      earliestRecheckAt: nowIso,
      addedAt: nowIso,
      lastCheckedAt: nowIso,
      lastResult: null,
    });
  }

  return { imported, duplicatesSkipped, invalidRows, cappedRows };
}

/**
 * Exports the local exception queue as a formula-safe, address-redacted CSV string.
 */
export function exportSanitizedQueueCsv(
  queue: readonly MerchantExceptionCase[],
  redactAddresses = true,
): string {
  const header = [
    'caseId',
    'txid',
    'vout',
    'chain',
    'network',
    'protocol',
    'assetId',
    'expectedAmountAtomic',
    'address',
    'dependencyKey',
    'status',
    'reason',
    'earliestRecheckAt',
  ].map(sanitizeCsvCell).join(',');

  const rows = queue.map((item) => {
    const addr = item.expected.expectedAddress
      ? redactAddresses
        ? '[REDACTED_ADDRESS]'
        : item.expected.expectedAddress
      : '';
    return [
      item.caseId,
      item.txid,
      item.vout ?? '',
      item.chain,
      item.network,
      item.protocol,
      item.expected.expectedAssetId,
      item.expected.expectedAmountAtomic,
      addr,
      item.dependencyKey,
      item.status,
      item.reason,
      item.earliestRecheckAt,
    ].map(sanitizeCsvCell).join(',');
  });

  return [header, ...rows].join('\r\n');
}
