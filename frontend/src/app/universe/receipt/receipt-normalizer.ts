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

function normalizeVerdict(value: unknown): OutpointSafetyState {
  if (typeof value === 'string' && VALID_VERDICTS.has(value as OutpointSafetyState)) {
    return value as OutpointSafetyState;
  }
  return 'UNVERIFIED_LAG_GAP';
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
  const verdict = normalizeVerdict(verdictRaw);
  const chain = asString(raw.chain) ?? 'bitcoin';
  const network = asString(raw.network) ?? 'mainnet';
  assertExpectedIdentity({ txid, vout, chain, network }, expected);
  const generatedAt = asString(raw.generatedAt) ?? asString(raw.checkedAt) ?? new Date().toISOString();
  const coveredProtocols = Array.isArray(raw.coveredProtocolIds)
    ? raw.coveredProtocolIds.map((p) => asString(p)).filter((p): p is string => p !== null)
    : [];
  const unresolved = normalizeUnresolvedAuthorities(raw.unresolvedAuthorities, null);
  const attachments = normalizeAttachments(raw.attachments, raw.positions);
  const structuralSignals = Array.isArray(raw.structuralSignals)
    ? raw.structuralSignals.map((s) => asString(s)).filter((s): s is string => s !== null)
    : [];
  const summary = asString(raw.summary) ?? asString(raw.displaySummary) ?? recommendedActionFor(verdict);
  const recommendedAction = asString(raw.recommendedAction) ?? asString(raw.waitReason) ?? recommendedActionFor(verdict);
  const negativeCompleteness = raw.negativeCompleteness === true && unresolved.length === 0;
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

function buildPerAssetReceipts(params: {
  chain: string;
  network: string;
  txid: string;
  confirmed: boolean;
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
      const indexedHeight = ev?.heightAtomic ?? out.blockHeightAtomic;
      const indexedHash = ev?.blockHash ?? out.blockHash;
      const ancestryMatches =
        params.confirmed &&
        !!params.blockHash &&
        !!indexedHash &&
        (indexedHeight === params.blockHeightAtomic ? indexedHash === params.blockHash : true);
      const confidenceState: PerAssetConfidenceState =
        params.confirmed && ancestryMatches && params.unresolved.length === 0
          ? 'confirmed'
          : params.confirmed
            ? 'provisional'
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
        authorityId: att.sourceId ?? 'protocol-authority',
        exactAmountAtomic: att.amountAtomic,
        confidenceState,
        confidenceReason:
          confidenceState === 'confirmed'
            ? 'Confirmed at matching block ancestry with complete applicable authority coverage.'
            : 'Observed asset attachment; additional authorities remain incomplete or unconfirmed.',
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
          indexedHeightAtomic: params.blockHeightAtomic,
          indexedBlockHash: params.blockHash,
          coverageBounds: {
            startHeightAtomic: null,
            endHeightAtomic: params.blockHeightAtomic,
          },
          coverageHoles: [],
          observedAt: params.observedAt,
          authorityId: proto,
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
      safeNextRead: `/api/v1/universe/receipt/${params.txid}?chain=${params.chain}&network=${params.network}&onlyAuthorities=${encodeURIComponent(auth.sourceId)}`,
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
    const verdict: OutpointSafetyState =
      asString(rawOut.verdict) !== null
        ? normalizeVerdict(rawOut.verdict)
        : outUnresolved.length > 0 || raw.complete === false || confirmedBool !== true
          ? 'UNVERIFIED_LAG_GAP'
          : attachments.length > 0
            ? 'HOLD_CONFIRMED_ASSET'
            : 'SAFE_BTC_SPEND';
    const negativeCompleteness =
      typeof rawOut.negativeCompleteness === 'boolean'
        ? rawOut.negativeCompleteness && outUnresolved.length === 0
        : verdict === 'SAFE_BTC_SPEND' && outUnresolved.length === 0 && confirmedBool === true;
    return {
      schemaVersion: 'universe-outpoint-verdict-v1',
      chain,
      network,
      txid,
      vout,
      outpoint: `${txid}:${vout}`,
      generatedAt,
      verdict,
      recommendedAction:
        asString(rawOut.recommendedAction) ??
        recommendedActionFor(verdict),
      summary:
        asString(rawOut.summary) ??
        asString(rawOut.displaySummary) ??
        recommendedActionFor(verdict),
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

  let overallSafety: OutpointSafetyState;
  if (asString(raw.overallSafety) && VALID_VERDICTS.has(raw.overallSafety as OutpointSafetyState)) {
    overallSafety = raw.overallSafety as OutpointSafetyState;
  } else if (outputs.length === 0) {
    overallSafety = unresolvedAuthorities.length > 0 || confirmedBool !== true
      ? 'UNVERIFIED_LAG_GAP'
      : 'SAFE_BTC_SPEND';
  } else {
    overallSafety = outputs.reduce<OutpointSafetyState>(
      (worst, out) => (VERDICT_RANK[out.verdict] > VERDICT_RANK[worst] ? out.verdict : worst),
      'SAFE_BTC_SPEND',
    );
    if (overallSafety === 'SAFE_BTC_SPEND' && (unresolvedAuthorities.length > 0 || confirmedBool !== true)) {
      overallSafety = 'UNVERIFIED_LAG_GAP';
    }
  }

  const complete =
    typeof raw.complete === 'boolean'
      ? raw.complete && unresolvedAuthorities.length === 0
      : unresolvedAuthorities.length === 0 && confirmedBool === true;
  const waitReason = asString(raw.waitReason);
  const summary =
    asString(raw.summary) ??
    (waitReason
      ? `${recommendedActionFor(overallSafety)} Reason to wait: ${waitReason}`
      : outputs[0]?.summary ?? recommendedActionFor(overallSafety));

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
      return item as unknown as PerAssetFreshnessReceipt;
    })
    : buildPerAssetReceipts({
      chain,
      network,
      txid,
      confirmed: confirmedBool === true,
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
