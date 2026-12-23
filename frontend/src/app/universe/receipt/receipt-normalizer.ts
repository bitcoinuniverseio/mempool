import {
  OutpointSafetyState,
  OutpointVerdictAttachment,
  OutpointVerdictDocument,
  OutpointVerdictUnresolvedAuthority,
  PerAssetConfidenceState,
  PerAssetFreshnessReceipt,
  PerAssetOperationKind,
  TransferReceiptDocument,
} from '@app/universe/universe.types';
import {
  OUTPUT_SAFETY_CHECK_AVAILABLE,
  SAFETY_CHECK_UNAVAILABLE_TEXT,
  settleVerdict,
} from './receipt-safety';

const VALID_VERDICTS = new Set<OutpointSafetyState>([
  'HOLD_CONFIRMED_ASSET',
  'HOLD_PENDING_STRUCTURAL_ENVELOPE',
  'UNVERIFIED_LAG_GAP',
  'SAFE_BTC_SPEND',
]);

const TXID_HEX_RE = /^[0-9a-fA-F]{64}$/;
const OUTPOINT_STRICT_RE = /^([0-9a-fA-F]{64}):(\d+)$/;
const NON_NEGATIVE_ATOMIC_RE = /^\d+$/;
const HEX_SCRIPT_RE = /^[0-9a-fA-F]+$/;

function parseStrictOutpoint(value: string): { txid: string; vout: number } | null {
  const m = OUTPOINT_STRICT_RE.exec(value.trim());
  if (!m) {return null;}
  const vout = Number(m[2]);
  if (!Number.isSafeInteger(vout) || vout < 0) {return null;}
  return { txid: m[1].toLowerCase(), vout };
}

function assertValidAtomicValue(rawVal: unknown, label: string): string | null {
  if (rawVal === undefined || rawVal === null || rawVal === '') {return null;}
  const str = typeof rawVal === 'string' ? rawVal.trim() : typeof rawVal === 'number' && Number.isSafeInteger(rawVal) ? String(rawVal) : null;
  if (!str || !NON_NEGATIVE_ATOMIC_RE.test(str)) {
    throw new Error(`Malformed transfer receipt: invalid atomic amount for ${label}.`);
  }
  return str;
}

function assertValidScriptHex(rawScript: unknown, label: string): void {
  if (rawScript === undefined || rawScript === null || rawScript === '') {return;}
  if (typeof rawScript !== 'string' || !HEX_SCRIPT_RE.test(rawScript.trim())) {
    throw new Error(`Malformed transfer receipt: invalid script hex for ${label}.`);
  }
}

const VERDICT_RANK: Record<OutpointSafetyState, number> = {
  HOLD_CONFIRMED_ASSET: 4,
  HOLD_PENDING_STRUCTURAL_ENVELOPE: 3,
  UNVERIFIED_LAG_GAP: 2,
  SAFE_BTC_SPEND: 1,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {return value;}
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

/** The verdict as sent. Null when none was sent; an unknown one is unverified. */
function claimedVerdict(value: unknown): OutpointSafetyState | null {
  if (asString(value) === null) {return null;}
  return VALID_VERDICTS.has(value as OutpointSafetyState)
    ? value as OutpointSafetyState
    : 'UNVERIFIED_LAG_GAP';
}

export function moreCautiousVerdict(a: OutpointSafetyState, b: OutpointSafetyState): OutpointSafetyState {
  return VERDICT_RANK[b] > VERDICT_RANK[a] ? b : a;
}

/** The sender's own words, unless its verdict was not accepted. */
function verdictText(
  sent: string | null,
  claimed: OutpointSafetyState | null,
  verdict: OutpointSafetyState,
  checkAvailable: boolean,
): string {
  if (sent !== null && claimed === verdict) {return sent;}
  return verdict === 'UNVERIFIED_LAG_GAP' && !checkAvailable
    ? SAFETY_CHECK_UNAVAILABLE_TEXT
    : recommendedActionFor(verdict);
}

function recommendedActionFor(verdict: OutpointSafetyState): string {
  switch (verdict) {
    case 'HOLD_CONFIRMED_ASSET':
      return 'Hold output: confirmed protocol asset attached. Verify exact sat offset and asset movement before spending or fee-bumping.';
    case 'HOLD_PENDING_STRUCTURAL_ENVELOPE':
      return 'Hold output: structural asset envelope detected without complete authority proof. Recheck after confirmation and authority catch-up.';
    case 'UNVERIFIED_LAG_GAP':
      return 'Wait and recheck: one or more protocol authorities are behind, degraded, or unavailable.';
    case 'SAFE_BTC_SPEND':
      return 'No indexed assets found within the verified authority scope at the recorded checkpoint.';
  }
}

function normalizeUnresolvedAuthorities(
  raw: unknown,
  tipHeightAtomic: string | null,
): OutpointVerdictUnresolvedAuthority[] {
  if (!Array.isArray(raw)) {return [];}
  const results: OutpointVerdictUnresolvedAuthority[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {continue;}
    const sourceId = asString(item.sourceId) ?? asString(item.authorityId) ?? 'protocol-authority';
    const status = asString(item.status) ?? 'unavailable';
    const reason = asString(item.reason) ?? 'Authority coverage is incomplete.';
    const explicitIndexed = asString(item.indexedHeightAtomic);
    const explicitTip = asString(item.chainTipHeightAtomic) ?? tipHeightAtomic;
    const lagAtomic = asString(item.lagBlocksAtomic);
    let derivedIndexed = explicitIndexed;
    if (!derivedIndexed && lagAtomic && explicitTip && /^\d+$/.test(lagAtomic) && /^\d+$/.test(explicitTip)) {
      const tip = BigInt(explicitTip);
      const lag = BigInt(lagAtomic);
      if (tip >= lag) {
        derivedIndexed = (tip - lag).toString();
      }
    }
    const singleProtocol = asString(item.protocol);
    if (singleProtocol) {
      results.push({
        sourceId,
        protocol: singleProtocol,
        status,
        reason,
        indexedHeightAtomic: derivedIndexed,
        chainTipHeightAtomic: explicitTip,
      });
      continue;
    }
    const protocols = Array.isArray(item.protocols)
      ? item.protocols.map((p) => asString(p)).filter((p): p is string => p !== null)
      : [];
    if (protocols.length === 0) {
      results.push({
        sourceId,
        protocol: sourceId,
        status,
        reason,
        indexedHeightAtomic: derivedIndexed,
        chainTipHeightAtomic: explicitTip,
      });
      continue;
    }
    results.push({
      sourceId,
      protocol: protocols.join(', '),
      status,
      reason,
      indexedHeightAtomic: derivedIndexed,
      chainTipHeightAtomic: explicitTip,
    });
  }
  return results;
}

function normalizeAttachments(rawAttachments: unknown, rawPositions: unknown): OutpointVerdictAttachment[] {
  if (Array.isArray(rawAttachments)) {
    return rawAttachments
      .filter(isRecord)
      .map((att) => ({
        protocol: asString(att.protocol) ?? 'unknown',
        assetId: asString(att.assetId) ?? 'unknown',
        displayName: asString(att.displayName),
        symbol: asString(att.symbol),
        amountAtomic: asString(att.amountAtomic),
        sourceId: asString(att.sourceId),
      }));
  }
  if (!Array.isArray(rawPositions)) {return [];}
  const attachments: OutpointVerdictAttachment[] = [];
  for (const pos of rawPositions) {
    if (!isRecord(pos)) {continue;}
    const asset = isRecord(pos.asset) ? pos.asset : {};
    const evidence = isRecord(pos.evidence) ? pos.evidence : {};
    attachments.push({
      protocol: asString(asset.protocolId) ?? asString(evidence.protocolId) ?? 'unknown',
      assetId: asString(asset.assetId) ?? 'unknown',
      displayName: asString(asset.displayName) ?? asString(asset.ticker),
      symbol: asString(asset.ticker) ?? asString(asset.symbol),
      amountAtomic: asString(pos.quantityAtomic),
      sourceId: asString(evidence.authorityId),
    });
  }
  return attachments;
}

export interface ExpectedReceiptIdentity {
  txid?: string;
  vout?: number;
  chain?: string;
  network?: string;
}

function assertExpectedIdentity(
  actual: { txid: string; vout?: number; chain: string; network: string },
  expected?: ExpectedReceiptIdentity,
): void {
  if (!expected) {return;}
  if (expected.txid && actual.txid.toLowerCase() !== expected.txid.toLowerCase()) {
    throw new Error('Response txid does not match requested transaction identity.');
  }
  if (typeof expected.vout === 'number' && actual.vout !== expected.vout) {
    throw new Error('Response vout does not match requested outpoint identity.');
  }
  if (expected.chain && actual.chain.toLowerCase() !== expected.chain.toLowerCase()) {
    throw new Error('Response chain does not match requested chain identity.');
  }
  if (expected.network && actual.network.toLowerCase() !== expected.network.toLowerCase()) {
    throw new Error('Response network does not match requested network identity.');
  }
}

/**
 * Normalizes a live `universe-outpoint-verdict-v1` wire payload into the
 * frontend `OutpointVerdictDocument` shape. Rejects empty, malformed, or
 * mismatched-identity 200 responses instead of letting them look safe.
 */
export function normalizeOutpointVerdict(
  raw: unknown,
  expected?: ExpectedReceiptIdentity,
  checkAvailable: boolean = OUTPUT_SAFETY_CHECK_AVAILABLE,
): OutpointVerdictDocument {
  if (!isRecord(raw)) {
    throw new Error('Malformed outpoint verdict response: expected JSON object.');
  }
  const txid = asString(raw.txid);
  const vout = asNumber(raw.vout);
  const verdictRaw = asString(raw.verdict);
  if (!txid || !TXID_HEX_RE.test(txid) || vout === null || vout < 0 || !Number.isSafeInteger(vout) || !verdictRaw || !VALID_VERDICTS.has(verdictRaw as OutpointSafetyState)) {
    throw new Error('Malformed outpoint verdict response: missing or invalid txid, vout, or verdict.');
  }
  const rawOutpoint = asString(raw.outpoint);
  if (rawOutpoint) {
    const parsedOutpoint = parseStrictOutpoint(rawOutpoint);
    if (!parsedOutpoint || parsedOutpoint.txid !== txid.toLowerCase() || parsedOutpoint.vout !== vout) {
      throw new Error('Outpoint verdict response outpoint does not match txid and vout identity.');
    }
  }
  const validatedValue = assertValidAtomicValue(raw.valueAtomic ?? raw.valueSatsAtomic, `outpoint ${txid}:${vout}`);
  assertValidScriptHex(raw.scriptPubKeyHex ?? raw.scriptPubKey ?? raw.scriptpubkey, `outpoint ${txid}:${vout}`);
  const chain = asString(raw.chain) ?? 'bitcoin';
  const network = asString(raw.network) ?? 'mainnet';
  assertExpectedIdentity({ txid, vout, chain, network }, expected);
  const generatedAt = asString(raw.generatedAt) ?? asString(raw.checkedAt) ?? new Date().toISOString();
  const coveredProtocols = Array.isArray(raw.coveredProtocolIds)
    ? raw.coveredProtocolIds.map((p) => asString(p)).filter((p): p is string => p !== null)
    : [];
  const unresolved = normalizeUnresolvedAuthorities(raw.unresolvedAuthorities, null);
  const attachments = normalizeAttachments(raw.attachments, raw.positions);
  const claimed = claimedVerdict(verdictRaw);
  const verdict = settleVerdict({
    claimed,
    complete: raw.negativeCompleteness === true,
    confirmed: typeof raw.confirmed === 'boolean' ? raw.confirmed : null,
    unresolvedCount: Array.isArray(raw.unresolvedAuthorities) ? raw.unresolvedAuthorities.length : null,
    attachmentCount: attachments.length,
  }, checkAvailable);
  const structuralSignals = Array.isArray(raw.structuralSignals)
    ? raw.structuralSignals.map((s) => asString(s)).filter((s): s is string => s !== null)
    : [];
  const summary = verdictText(asString(raw.summary) ?? asString(raw.displaySummary), claimed, verdict, checkAvailable);
  const recommendedAction = verdictText(asString(raw.recommendedAction) ?? asString(raw.waitReason), claimed, verdict, checkAvailable);
  const negativeCompleteness = verdict === 'SAFE_BTC_SPEND';
  const negativeCompletenessScope =
    asString(raw.negativeCompletenessScope) ??
    (coveredProtocols.length > 0 ? coveredProtocols.join(', ') : 'configured authorities');

  const checkpoints: OutpointVerdictDocument['checkpoints'] = Array.isArray(raw.checkpoints)
    ? raw.checkpoints.filter(isRecord).map((c) => ({
      sourceId: asString(c.sourceId) ?? 'unknown',
      protocol: asString(c.protocol),
      heightAtomic: asString(c.heightAtomic),
      blockHash: asString(c.blockHash),
      status: asString(c.status) ?? 'unknown',
    }))
    : [];

  return {
    schemaVersion: 'universe-outpoint-verdict-v1',
    chain,
    network,
    txid,
    vout,
    outpoint: asString(raw.outpoint) ?? `${txid}:${vout}`,
    generatedAt,
    verdict,
    recommendedAction,
    summary,
    negativeCompleteness,
    negativeCompletenessScope,
    valueAtomic: validatedValue,
    address: asString(raw.address),
    confirmed: typeof raw.confirmed === 'boolean' ? raw.confirmed : null,
    confirmationsAtomic: asString(raw.confirmationsAtomic),
    blockHeightAtomic: asString(raw.blockHeightAtomic),
    blockHash: asString(raw.blockHash),
    attachments,
    structuralSignals,
    unresolvedAuthorities: unresolved,
    checkpoints,
  };
}

function confidenceStateFromUnresolvedStatus(status: string): PerAssetConfidenceState {
  switch (status) {
    case 'stale':
      return 'stale';
    case 'unconfigured':
      return 'unsupported';
    case 'conflicting':
      return 'conflicting';
    case 'ok':
    case 'not-indexed':
    case 'degraded':
    case 'unavailable':
    default:
      return 'unavailable';
  }
}

/** Whether a source says it has read the transaction's own block, on the same chain. */
function sourceReachedBlock(
  source: TransferReceiptDocument['sourceEvidence'][number] | undefined,
  block: { blockHeightAtomic: string | null; blockHash: string | null },
): boolean {
  const height = source?.heightAtomic ?? '';
  const target = block.blockHeightAtomic ?? '';
  if (!source?.blockHash || !block.blockHash || !NON_NEGATIVE_ATOMIC_RE.test(height) || !NON_NEGATIVE_ATOMIC_RE.test(target)) {
    return false;
  }
  return BigInt(height) === BigInt(target)
    ? source.blockHash.toLowerCase() === block.blockHash.toLowerCase()
    : BigInt(height) > BigInt(target);
}

function buildPerAssetReceipts(params: {
  chain: string;
  network: string;
  txid: string;
  confirmed: boolean;
  complete: boolean;
  blockHeightAtomic: string | null;
  blockHash: string | null;
  observedAt: string;
  outputs: OutpointVerdictDocument[];
  unresolved: OutpointVerdictUnresolvedAuthority[];
  coveredProtocolIds: string[];
  sourceEvidence: TransferReceiptDocument['sourceEvidence'];
}): PerAssetFreshnessReceipt[] {
  const receipts: PerAssetFreshnessReceipt[] = [];
  const rulesRevision = 'universe-receipt-rules-v1';
  const evidenceBySource = new Map(params.sourceEvidence.map((e) => [e.sourceId, e]));

  for (const out of params.outputs) {
    for (const att of out.attachments) {
      const ev = att.sourceId ? evidenceBySource.get(att.sourceId) : undefined;
      const operation: PerAssetOperationKind = 'transfer';
      // Only what the source itself reported; the transaction's own block is not evidence of it.
      const indexedHeight = ev?.heightAtomic ?? null;
      const indexedHash = ev?.blockHash ?? null;
      const confidenceState: PerAssetConfidenceState =
        params.confirmed && params.complete && sourceReachedBlock(ev, params)
          ? 'confirmed'
          : 'provisional';
      receipts.push({
        schemaVersion: 'universe-per-asset-receipt-v1',
        receiptKey: `${params.chain}:${params.network}:${params.txid}:output:${out.vout}:${att.protocol}:${att.assetId}:${operation}:${rulesRevision}`,
        chain: params.chain,
        network: params.network,
        txid: params.txid,
        side: 'output',
        position: out.vout,
        protocolId: att.protocol,
        assetId: att.assetId,
        symbol: att.symbol,
        decimals: null,
        operation,
        rulesRevision,
        baseHeightAtomic: params.blockHeightAtomic,
        baseBlockHash: params.blockHash,
        indexedHeightAtomic: indexedHeight,
        indexedBlockHash: indexedHash,
        coverageBounds: {
          startHeightAtomic: null,
          endHeightAtomic: indexedHeight,
        },
        coverageHoles: [],
        observedAt: params.observedAt,
        authorityId: att.sourceId ?? 'unknown',
        exactAmountAtomic: att.amountAtomic,
        confidenceState,
        confidenceReason:
          confidenceState === 'confirmed'
            ? 'Confirmed at matching block ancestry with complete applicable authority coverage.'
            : ev
              ? 'Observed asset attachment; additional authorities remain incomplete or unconfirmed.'
              : 'An asset was reported, but no source was named for it, so it is not verified.',
        missingProof:
          params.unresolved.length > 0
            ? `${params.unresolved.length} unresolved authority check(s) remaining.`
            : null,
        safeNextRead: `/api/v1/universe/outpoints/${params.txid}/${out.vout}/verdict?chain=${params.chain}&network=${params.network}`,
        minimumCheckpointHeightAtomic: params.blockHeightAtomic,
      });
    }

    if (out.attachments.length === 0 && out.verdict === 'SAFE_BTC_SPEND' && out.negativeCompleteness) {
      for (const proto of params.coveredProtocolIds) {
        const ev = params.sourceEvidence.find((e) => e.protocol === proto && sourceReachedBlock(e, params));
        if (!ev) {continue;}
        receipts.push({
          schemaVersion: 'universe-per-asset-receipt-v1',
          receiptKey: `${params.chain}:${params.network}:${params.txid}:output:${out.vout}:${proto}:none:unknown:${rulesRevision}`,
          chain: params.chain,
          network: params.network,
          txid: params.txid,
          side: 'output',
          position: out.vout,
          protocolId: proto,
          assetId: 'none',
          symbol: null,
          decimals: null,
          operation: 'unknown',
          rulesRevision,
          baseHeightAtomic: params.blockHeightAtomic,
          baseBlockHash: params.blockHash,
          indexedHeightAtomic: ev.heightAtomic,
          indexedBlockHash: ev.blockHash,
          coverageBounds: {
            startHeightAtomic: null,
            endHeightAtomic: ev.heightAtomic,
          },
          coverageHoles: [],
          observedAt: params.observedAt,
          authorityId: ev.sourceId,
          exactAmountAtomic: '0',
          confidenceState: 'verified_absent',
          confidenceReason: 'All applicable authorities proved no indexed asset on this output at matching block ancestry.',
          missingProof: null,
          safeNextRead: `/api/v1/universe/outpoints/${params.txid}/${out.vout}/verdict?chain=${params.chain}&network=${params.network}`,
          minimumCheckpointHeightAtomic: params.blockHeightAtomic,
        });
      }
    }
  }

  for (const auth of params.unresolved) {
    const confidenceState = confidenceStateFromUnresolvedStatus(auth.status);
    const hole =
      auth.indexedHeightAtomic && params.blockHeightAtomic
        ? [{
          fromHeightAtomic: auth.indexedHeightAtomic,
          toHeightAtomic: params.blockHeightAtomic,
          reason: auth.reason,
        }]
        : [];
    receipts.push({
      schemaVersion: 'universe-per-asset-receipt-v1',
      receiptKey: `${params.chain}:${params.network}:${params.txid}:output:0:${auth.protocol}:unresolved:unknown:${rulesRevision}`,
      chain: params.chain,
      network: params.network,
      txid: params.txid,
      side: 'output',
      position: 0,
      protocolId: auth.protocol,
      assetId: 'unresolved',
      symbol: null,
      decimals: null,
      operation: 'unknown',
      rulesRevision,
      baseHeightAtomic: params.blockHeightAtomic,
      baseBlockHash: params.blockHash,
      indexedHeightAtomic: auth.indexedHeightAtomic,
      indexedBlockHash: null,
      coverageBounds: {
        startHeightAtomic: null,
        endHeightAtomic: auth.indexedHeightAtomic,
      },
      coverageHoles: hole,
      observedAt: params.observedAt,
      authorityId: auth.sourceId,
      exactAmountAtomic: null,
      confidenceState,
      confidenceReason: auth.reason,
      missingProof: auth.reason,
      safeNextRead: `/api/v1/universe/receipt/${params.txid}?chain=${params.chain}&network=${params.network}`,
      minimumCheckpointHeightAtomic: params.blockHeightAtomic,
    });
  }

  return receipts;
}

/**
 * Normalizes a live `universe-transfer-receipt-v1` wire response from
 * `backend-apis` (or an already-normalized frontend document) into a complete,
 * fail-closed `TransferReceiptDocument`. Rejects empty, malformed, or
 * mismatched-identity 200 bodies.
 */
export function normalizeTransferReceipt(
  raw: unknown,
  expected?: ExpectedReceiptIdentity,
  checkAvailable: boolean = OUTPUT_SAFETY_CHECK_AVAILABLE,
): TransferReceiptDocument {
  if (!isRecord(raw)) {
    throw new Error('Malformed transfer receipt response: expected JSON object.');
  }
  const txid = asString(raw.txid);
  const inclusionRaw = isRecord(raw.inclusion) ? raw.inclusion : null;
  if (!txid || !TXID_HEX_RE.test(txid) || !inclusionRaw || !Array.isArray(raw.outputs)) {
    throw new Error('Malformed transfer receipt response: missing or invalid txid, inclusion, or outputs.');
  }
  const chain = asString(raw.chain) ?? 'bitcoin';
  const network = asString(raw.network) ?? 'mainnet';
  assertExpectedIdentity({ txid, chain, network }, expected);
  const generatedAt = asString(raw.generatedAt) ?? asString(raw.checkedAt) ?? new Date().toISOString();

  const confirmedBool =
    typeof inclusionRaw.confirmed === 'boolean'
      ? inclusionRaw.confirmed
      : asString(inclusionRaw.status) === 'confirmed'
        ? true
        : asString(inclusionRaw.status) === 'unconfirmed'
          ? false
          : null;
  const inclusionStatus: 'confirmed' | 'unconfirmed' | 'unknown' =
    asString(inclusionRaw.status) === 'confirmed' || confirmedBool === true
      ? 'confirmed'
      : asString(inclusionRaw.status) === 'unconfirmed' || confirmedBool === false
        ? 'unconfirmed'
        : 'unknown';
  const blockHeightNum = asNumber(inclusionRaw.blockHeight);
  const blockHeightAtomic =
    asString(inclusionRaw.blockHeightAtomic) ??
    (blockHeightNum !== null ? String(blockHeightNum) : null);
  const blockHash = asString(inclusionRaw.blockHash);
  const tipHeightAtomic = asString(inclusionRaw.tipHeightAtomic);
  const blockTime =
    asNumber(inclusionRaw.blockTime) ?? asNumber(inclusionRaw.blockTimeAtomic);
  const confirmationsAtomic = asString(inclusionRaw.confirmationsAtomic);
  const feeAtomic = asString(inclusionRaw.feeAtomic) ?? asString(raw.feeAtomic);
  const vsize = asNumber(inclusionRaw.vsize) ?? asNumber(raw.vsize);
  const weight = asNumber(inclusionRaw.weight) ?? asNumber(raw.weight);
  const rbfSignaling =
    typeof inclusionRaw.rbfSignaling === 'boolean' ? inclusionRaw.rbfSignaling : null;

  const attestationRaw = isRecord(raw.attestation) ? raw.attestation : null;
  const digestRaw = isRecord(raw.digest) ? raw.digest : null;
  const digestValue =
    asString(digestRaw?.value) ??
    asString(attestationRaw?.evidenceDigestSha256) ??
    '';
  const replayKey =
    asString(raw.replayKey) ??
    asString(attestationRaw?.replayKey) ??
    '';
  if (!digestValue) {
    throw new Error('Malformed transfer receipt response: missing evidence digest.');
  }

  const unresolvedAuthorities = normalizeUnresolvedAuthorities(
    raw.unresolvedAuthorities,
    tipHeightAtomic,
  );
  const coveredProtocolIds = Array.isArray(raw.coveredProtocolIds)
    ? raw.coveredProtocolIds.map((p) => asString(p)).filter((p): p is string => p !== null)
    : [];

  const sourceEvidence: TransferReceiptDocument['sourceEvidence'] = Array.isArray(raw.sourceEvidence)
    ? raw.sourceEvidence.filter(isRecord).map((ev) => {
      const cp = isRecord(ev.checkpoint) ? ev.checkpoint : null;
      return {
        sourceId: asString(ev.sourceId) ?? asString(ev.authorityId) ?? 'unknown',
        protocol: asString(ev.protocol) ?? asString(ev.protocolId),
        status: asString(ev.status) ?? asString(ev.coverage) ?? 'unknown',
        heightAtomic: asString(ev.heightAtomic) ?? asString(cp?.heightAtomic),
        blockHash: asString(ev.blockHash) ?? asString(cp?.blockHash),
        reorgEpoch: asString(ev.reorgEpoch) ?? asString(cp?.reorgEpoch),
        reason: asString(ev.reason),
      };
    })
    : [];

  // Only an answer that says so itself is complete; silence is not.
  const complete =
    raw.complete === true &&
    Array.isArray(raw.unresolvedAuthorities) &&
    raw.unresolvedAuthorities.length === 0;

  const seenOutputVouts = new Set<number>();
  const outputs: OutpointVerdictDocument[] = raw.outputs.map((rawOut, idx): OutpointVerdictDocument => {
    if (!isRecord(rawOut)) {
      throw new Error(`Malformed transfer receipt output at index ${idx}.`);
    }
    const rawOutpointStr = asString(rawOut.outpoint);
    let parsedOutpoint: { txid: string; vout: number } | null = null;
    if (rawOutpointStr !== null) {
      parsedOutpoint = parseStrictOutpoint(rawOutpointStr);
      if (!parsedOutpoint) {
        throw new Error(`Malformed transfer receipt output outpoint at index ${idx}.`);
      }
      if (parsedOutpoint.txid !== txid.toLowerCase()) {
        throw new Error('Child output outpoint does not match parent transaction identity.');
      }
    }
    const explicitVout = rawOut.vout !== undefined && rawOut.vout !== null ? asNumber(rawOut.vout) : null;
    if (rawOut.vout !== undefined && rawOut.vout !== null && (explicitVout === null || explicitVout < 0)) {
      throw new Error(`Invalid child output vout at index ${idx}.`);
    }
    const vout = explicitVout ?? parsedOutpoint?.vout ?? idx;
    if (!Number.isSafeInteger(vout) || vout < 0) {
      throw new Error(`Invalid negative child output vout at index ${idx}.`);
    }
    if (parsedOutpoint && parsedOutpoint.vout !== vout) {
      throw new Error('Child output outpoint index does not match child vout identity.');
    }
    if (seenOutputVouts.has(vout)) {
      throw new Error(`Duplicate child output vout ${vout} in transfer receipt.`);
    }
    seenOutputVouts.add(vout);

    const childTxid = asString(rawOut.txid);
    if (childTxid && childTxid.toLowerCase() !== txid.toLowerCase()) {
      throw new Error('Child output txid does not match parent transaction identity.');
    }
    const childChain = asString(rawOut.chain);
    if (childChain && childChain.toLowerCase() !== chain.toLowerCase()) {
      throw new Error('Child output chain does not match parent chain identity.');
    }
    const childNetwork = asString(rawOut.network);
    if (childNetwork && childNetwork.toLowerCase() !== network.toLowerCase()) {
      throw new Error('Child output network does not match parent network identity.');
    }
    const childBlockHash = asString(rawOut.blockHash);
    if (childBlockHash && blockHash && childBlockHash.toLowerCase() !== blockHash.toLowerCase()) {
      throw new Error('Child output blockHash conflicts with parent receipt checkpoint.');
    }
    const childBlockHeight = asString(rawOut.blockHeightAtomic);
    if (childBlockHeight && blockHeightAtomic && childBlockHeight !== blockHeightAtomic) {
      throw new Error('Child output blockHeight conflicts with parent receipt checkpoint.');
    }
    const childValueAtomic = assertValidAtomicValue(
      rawOut.valueAtomic ?? rawOut.valueSatsAtomic,
      `output ${vout}`,
    );
    assertValidScriptHex(
      rawOut.scriptPubKeyHex ?? rawOut.scriptPubKey ?? rawOut.scriptpubkey,
      `output ${vout}`,
    );

    const outUnresolved = Array.isArray(rawOut.unresolvedAuthorities)
      ? normalizeUnresolvedAuthorities(rawOut.unresolvedAuthorities, tipHeightAtomic)
      : unresolvedAuthorities;
    const attachments = normalizeAttachments(rawOut.attachments, rawOut.positions);
    const claimed = claimedVerdict(rawOut.verdict);
    const verdict = settleVerdict({
      claimed,
      complete: complete && rawOut.negativeCompleteness !== false,
      confirmed: confirmedBool,
      unresolvedCount: outUnresolved.length,
      attachmentCount: attachments.length,
    }, checkAvailable);
    const negativeCompleteness = verdict === 'SAFE_BTC_SPEND';
    return {
      schemaVersion: 'universe-outpoint-verdict-v1',
      chain,
      network,
      txid,
      vout,
      outpoint: `${txid}:${vout}`,
      generatedAt,
      verdict,
      recommendedAction: verdictText(asString(rawOut.recommendedAction), claimed, verdict, checkAvailable),
      summary: verdictText(
        asString(rawOut.summary) ?? asString(rawOut.displaySummary),
        claimed,
        verdict,
        checkAvailable,
      ),
      negativeCompleteness,
      negativeCompletenessScope:
        asString(rawOut.negativeCompletenessScope) ??
        (coveredProtocolIds.length > 0 ? coveredProtocolIds.join(', ') : 'configured authorities'),
      valueAtomic: childValueAtomic,
      address: asString(rawOut.address),
      confirmed: confirmedBool,
      confirmationsAtomic,
      blockHeightAtomic,
      blockHash,
      attachments,
      structuralSignals: Array.isArray(rawOut.structuralSignals)
        ? rawOut.structuralSignals.map((s) => asString(s)).filter((s): s is string => s !== null)
        : [],
      unresolvedAuthorities: outUnresolved,
      checkpoints: sourceEvidence.map((ev) => ({
        sourceId: ev.sourceId,
        protocol: ev.protocol,
        heightAtomic: ev.heightAtomic,
        blockHash: ev.blockHash,
        status: ev.status,
      })),
    };
  }).sort((a, b) => a.vout - b.vout);

  const seenInputVins = new Set<number>();
  const inputs: TransferReceiptDocument['inputs'] = Array.isArray(raw.inputs)
    ? raw.inputs.map((inp, idx) => {
      if (!isRecord(inp)) {
        throw new Error(`Malformed transfer receipt input at index ${idx}.`);
      }
      const explicitVin = inp.vin !== undefined && inp.vin !== null ? asNumber(inp.vin) : null;
      if (inp.vin !== undefined && inp.vin !== null && (explicitVin === null || explicitVin < 0)) {
        throw new Error(`Invalid child input vin at index ${idx}.`);
      }
      const vin = explicitVin ?? idx;
      if (!Number.isSafeInteger(vin) || vin < 0 || seenInputVins.has(vin)) {
        throw new Error(`Duplicate or invalid child input vin ${vin}.`);
      }
      seenInputVins.add(vin);
      const inpTxid = asString(inp.txid);
      if (inpTxid && !TXID_HEX_RE.test(inpTxid)) {
        throw new Error(`Invalid child input txid at vin ${vin}.`);
      }
      const inpVout = inp.vout !== undefined && inp.vout !== null ? asNumber(inp.vout) : null;
      if (inp.vout !== undefined && inp.vout !== null && (inpVout === null || inpVout < 0)) {
        throw new Error(`Invalid child input vout at vin ${vin}.`);
      }
      const inpValue = assertValidAtomicValue(
        inp.valueAtomic ?? inp.valueSatsAtomic,
        `input ${vin}`,
      );
      return {
        vin,
        txid: inpTxid,
        vout: inpVout,
        valueAtomic: inpValue,
        address: asString(inp.address),
        attachments: normalizeAttachments(inp.attachments, inp.positions),
      };
    }).sort((a, b) => a.vin - b.vin)
    : [];

  // The whole can never be better than its worst output, whatever it claims.
  const claimedOverall = claimedVerdict(raw.overallSafety);
  const worstOutput = outputs.length === 0
    ? 'UNVERIFIED_LAG_GAP'
    : outputs.reduce<OutpointSafetyState>(
      (worst, out) => moreCautiousVerdict(worst, out.verdict),
      'SAFE_BTC_SPEND',
    );
  const overallSafety = moreCautiousVerdict(claimedOverall ?? worstOutput, worstOutput);

  const waitReason = asString(raw.waitReason);
  const sentSummary = asString(raw.summary);
  const summary =
    sentSummary !== null && claimedOverall === overallSafety
      ? sentSummary
      : waitReason
        ? `${recommendedActionFor(overallSafety)} Reason to wait: ${waitReason}`
        : outputs.find((out) => out.verdict === overallSafety)?.summary ??
          verdictText(null, null, overallSafety, checkAvailable);

  const perAssetReceipts: PerAssetFreshnessReceipt[] = Array.isArray(raw.perAssetReceipts)
    ? raw.perAssetReceipts.map((item, idx) => {
      if (!isRecord(item)) {
        throw new Error(`Malformed perAssetReceipt at index ${idx}.`);
      }
      const itemTxid = asString(item.txid);
      if (itemTxid && itemTxid.toLowerCase() !== txid.toLowerCase()) {
        throw new Error('Child perAssetReceipt txid does not match parent transaction identity.');
      }
      const itemChain = asString(item.chain);
      if (itemChain && itemChain.toLowerCase() !== chain.toLowerCase()) {
        throw new Error('Child perAssetReceipt chain does not match parent chain identity.');
      }
      const itemNetwork = asString(item.network);
      if (itemNetwork && itemNetwork.toLowerCase() !== network.toLowerCase()) {
        throw new Error('Child perAssetReceipt network does not match parent network identity.');
      }
      const itemOutpoint = asString(item.outpoint);
      if (itemOutpoint) {
        const parsed = parseStrictOutpoint(itemOutpoint);
        if (!parsed || parsed.txid !== txid.toLowerCase()) {
          throw new Error('Child perAssetReceipt outpoint does not match parent transaction identity.');
        }
      }
      const receipt = item as unknown as PerAssetFreshnessReceipt;
      const provenEmpty = receipt.side === 'output'
        ? outputs.some((out) => out.vout === receipt.position && out.negativeCompleteness)
        : complete && checkAvailable;
      return receipt.confidenceState === 'verified_absent' && !provenEmpty
        ? {
          ...receipt,
          confidenceState: 'unavailable' as const,
          confidenceReason: checkAvailable
            ? 'Not every source confirmed that this output is empty.'
            : SAFETY_CHECK_UNAVAILABLE_TEXT,
          exactAmountAtomic: null,
        }
        : receipt;
    })
    : buildPerAssetReceipts({
      chain,
      network,
      txid,
      confirmed: confirmedBool === true,
      complete,
      blockHeightAtomic,
      blockHash,
      observedAt: generatedAt,
      outputs,
      unresolved: unresolvedAuthorities,
      coveredProtocolIds,
      sourceEvidence,
    });

  return {
    schemaVersion: 'universe-transfer-receipt-v1',
    chain,
    network,
    txid,
    generatedAt,
    replayKey,
    complete,
    waitReason,
    digest: {
      algorithm: 'sha256',
      kind: 'unsigned-evidence-digest',
      value: digestValue,
    },
    inclusion: {
      status: inclusionStatus,
      confirmed: confirmedBool,
      blockHeightAtomic,
      blockHash,
      blockTime,
      confirmationsAtomic,
      tipHeightAtomic,
      feeAtomic,
      vsize,
      weight,
      rbfSignaling,
    },
    overallSafety,
    summary,
    inputs,
    outputs,
    perAssetReceipts,
    unresolvedAuthorities,
    sourceEvidence,
  };
}
