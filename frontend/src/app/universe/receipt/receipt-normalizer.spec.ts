import { describe, expect, it } from 'vitest';
import {
  normalizeOutpointVerdict,
  normalizeTransferReceipt,
} from './receipt-normalizer';

/**
 * Exact live production JSON captured 2026-12-20 from
 * GET https://explorer.bitcoinuniverse.io/api/v1/universe/receipt/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799
 * (backend-apis 79c26e49b).
 */
const LIVE_RECEIPT_6FB976 = {
  schemaVersion: 'universe-transfer-receipt-v1',
  chain: 'bitcoin',
  network: 'mainnet',
  txid: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799',
  status: 'confirmed',
  inclusion: {
    confirmed: true,
    blockHeightAtomic: '767430',
    blockHash: '000000000000000000029730547464f056f8b6e2e0a02eaf69c24389983a04f5',
    blockTimeAtomic: '1671049920',
    confirmationsAtomic: '213496',
    tipHeightAtomic: '980925',
  },
  coinbase: false,
  feeAtomic: '322',
  outputs: [
    {
      vout: 0,
      outpoint: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799:0',
      valueSatsAtomic: '9678',
      address: 'bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg',
      scriptPubKeyHex: '001461c57c484193abbaada4c50538b77d33c5a18f5f',
      scriptClassification: 'p2wpkh',
      verdict: 'HOLD_PENDING_STRUCTURAL_ENVELOPE',
      displaySummary: 'Possible unverified asset carrier detected (taproot-inscription-envelope). Recheck after confirmation and indexing.',
      structuralSignals: ['taproot-inscription-envelope'],
      positions: [],
    },
  ],
  actions: [],
  coveredProtocolIds: ['atomicals_nft', 'ordinals', 'rare_sats', 'realms', 'runes', 'subrealms'],
  unresolvedAuthorities: [
    {
      authorityId: 'ord',
      protocols: ['ordinals', 'rare_sats', 'runes'],
      reason: 'ord is currently stale.',
      status: 'stale',
      lagBlocksAtomic: '384',
    },
    {
      authorityId: 'index-atomicals-nfts-and-realms',
      protocols: ['atomicals_nft', 'realms', 'subrealms'],
      reason: 'index-atomicals-nfts-and-realms checkpoint (none) is behind block 767430.',
      status: 'degraded',
      lagBlocksAtomic: null,
    },
    {
      authorityId: 'ord',
      protocols: ['ordinals', 'runes', 'rare_sats'],
      reason: 'Authority retains no inventory for this output (it may be spent or outside indexed range).',
      status: 'not-indexed',
      lagBlocksAtomic: null,
    },
    {
      authorityId: 'index-atomicals-nfts-and-realms',
      protocols: ['atomicals_nft', 'realms', 'subrealms'],
      reason: 'Authority reported unverified or unknown attachments on this output.',
      status: 'ok',
      lagBlocksAtomic: null,
    },
  ],
  sourceEvidence: [
    {
      authorityId: 'mempool-backend',
      protocolId: 'bitcoin',
      releaseSha: 'mempool-3.3.1',
      schemaVersion: 'esplora-tx-v1',
      coverage: 'complete',
      negativeCompleteness: true,
      checkpoint: {
        chain: 'bitcoin',
        network: 'mainnet',
        heightAtomic: '767430',
        blockHash: '000000000000000000029730547464f056f8b6e2e0a02eaf69c24389983a04f5',
        reorgEpoch: '0',
        observedAt: '2026-12-20T12:39:38.015Z',
      },
      checkedAt: '2026-12-20T12:39:38.015Z',
    },
  ],
  complete: false,
  waitReason: 'ord is currently stale.',
  attestation: {
    mode: 'unsigned-evidence-digest',
    evidenceDigestSha256: '2a75cbfb11933f2211190cb91b8f303f70629aebd6e45aab21b1a8a9212408fa',
    replayKey: 'acd634324870f654c81d0e8e',
    notice: 'Deterministic SHA-256 digest of normalized read evidence. Not a cryptographic issuer signature.',
  },
  checkedAt: '2026-12-20T12:45:25.531Z',
};

const LIVE_VERDICT_6FB976_0 = {
  schemaVersion: 'universe-outpoint-verdict-v1',
  chain: 'bitcoin',
  network: 'mainnet',
  outpoint: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799:0',
  txid: '6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799',
  vout: 0,
  verdict: 'HOLD_PENDING_STRUCTURAL_ENVELOPE',
  displaySummary: 'Possible unverified asset carrier detected (taproot-inscription-envelope). Recheck after confirmation and indexing.',
  waitReason: 'Structural envelope present without complete authority confirmation.',
  confirmed: true,
  blockHeightAtomic: '767430',
  blockHash: '000000000000000000029730547464f056f8b6e2e0a02eaf69c24389983a04f5',
  confirmationsAtomic: '213496',
  valueSatsAtomic: '9678',
  address: 'bc1qv8zhcjzpjw4m4tdyc5zn3dmax0z6rr6l78fevg',
  scriptPubKeyHex: '001461c57c484193abbaada4c50538b77d33c5a18f5f',
  structuralSignals: ['taproot-inscription-envelope'],
  positions: [],
  coveredProtocolIds: ['atomicals_nft', 'ordinals', 'rare_sats', 'realms', 'runes', 'subrealms'],
  unresolvedAuthorities: LIVE_RECEIPT_6FB976.unresolvedAuthorities,
  negativeCompleteness: false,
  checkedAt: '2026-12-20T12:45:27.246Z',
};

describe('receipt-normalizer', () => {
  it('normalizes the live backend-apis 79c26e49b receipt payload without crashing or hiding unresolved authorities', () => {
    const normalized = normalizeTransferReceipt(LIVE_RECEIPT_6FB976);
    expect(normalized.txid).toBe(LIVE_RECEIPT_6FB976.txid);
    expect(normalized.generatedAt).toBe('2026-12-20T12:45:25.531Z');
    expect(normalized.replayKey).toBe('acd634324870f654c81d0e8e');
    expect(normalized.digest.value).toBe('2a75cbfb11933f2211190cb91b8f303f70629aebd6e45aab21b1a8a9212408fa');
    expect(normalized.inclusion.status).toBe('confirmed');
    expect(normalized.inclusion.blockHeightAtomic).toBe('767430');
    expect(normalized.inclusion.feeAtomic).toBe('322');
    expect(normalized.inclusion.confirmationsAtomic).toBe('213496');
    expect(normalized.overallSafety).toBe('HOLD_PENDING_STRUCTURAL_ENVELOPE');
    expect(normalized.complete).toBe(false);
    expect(normalized.outputs).toHaveLength(1);
    expect(normalized.outputs[0].valueAtomic).toBe('9678');
    expect(normalized.outputs[0].negativeCompleteness).toBe(false);
    expect(normalized.unresolvedAuthorities).toHaveLength(4);
    expect(normalized.unresolvedAuthorities[0].sourceId).toBe('ord');
    expect(normalized.unresolvedAuthorities[0].indexedHeightAtomic).toBe('980541');
    expect(normalized.unresolvedAuthorities[0].chainTipHeightAtomic).toBe('980925');
    expect(normalized.perAssetReceipts?.length).toBeGreaterThanOrEqual(4);
    expect(normalized.perAssetReceipts?.[0].confidenceState).toBe('stale');

    // Idempotency: normalizing an already-normalized receipt returns matching facts.
    const twice = normalizeTransferReceipt(normalized);
    expect(twice.digest.value).toBe(normalized.digest.value);
    expect(twice.overallSafety).toBe(normalized.overallSafety);
    expect(twice.unresolvedAuthorities).toHaveLength(4);
  });

  it('normalizes the live backend-apis outpoint verdict payload', () => {
    const verdict = normalizeOutpointVerdict(LIVE_VERDICT_6FB976_0);
    expect(verdict.verdict).toBe('HOLD_PENDING_STRUCTURAL_ENVELOPE');
    expect(verdict.valueAtomic).toBe('9678');
    expect(verdict.negativeCompleteness).toBe(false);
    expect(verdict.unresolvedAuthorities).toHaveLength(4);
    expect(verdict.structuralSignals).toEqual(['taproot-inscription-envelope']);
  });

  it('rejects empty-body or malformed HTTP 200 payloads instead of faking an empty safe receipt', () => {
    expect(() => normalizeTransferReceipt({})).toThrow(/Malformed transfer receipt/);
    expect(() => normalizeTransferReceipt(null)).toThrow(/Malformed transfer receipt/);
    expect(() => normalizeOutpointVerdict({})).toThrow(/Malformed outpoint verdict/);
  });

  it('produces verified_absent per-asset receipts only for a proven true-empty control', () => {
    const provenEmpty = normalizeTransferReceipt({
      ...LIVE_RECEIPT_6FB976,
      outputs: [
        {
          ...LIVE_RECEIPT_6FB976.outputs[0],
          verdict: 'SAFE_BTC_SPEND',
          displaySummary: 'No indexed assets found across ordinals, runes.',
          structuralSignals: [],
          positions: [],
        },
      ],
      unresolvedAuthorities: [],
      coveredProtocolIds: ['ordinals', 'runes'],
      complete: true,
      waitReason: null,
    }, undefined, true);
    expect(provenEmpty.overallSafety).toBe('SAFE_BTC_SPEND');
    expect(provenEmpty.complete).toBe(true);
    expect(provenEmpty.outputs[0].negativeCompleteness).toBe(true);
    expect(provenEmpty.perAssetReceipts?.every((r) => r.confidenceState === 'verified_absent')).toBe(true);
  });

  it('normalizes numeric inclusion.blockHeight and derives honest per-output verdicts when omitted', () => {
    const positive = normalizeTransferReceipt({
      txid: LIVE_RECEIPT_6FB976.txid,
      chain: 'bitcoin',
      network: 'mainnet',
      checkedAt: '2026-12-20T12:45:00.000Z',
      inclusion: { confirmed: true, blockHeight: 767430, blockHash: LIVE_RECEIPT_6FB976.inclusion.blockHash },
      complete: true,
      unresolvedAuthorities: [],
      outputs: [
        {
          vout: 0,
          valueSatsAtomic: '9678',
          positions: [
            {
              asset: { protocolId: 'runes', assetId: 'rune:UNCOMMONGOODS', displayName: 'UNCOMMONGOODS', ticker: 'UNCOMMONGOODS' },
              quantityAtomic: '1000',
              evidence: { authorityId: 'ord', protocolId: 'runes' },
            },
          ],
        },
        { vout: 1, valueSatsAtomic: '5000', positions: [], verdict: 'SAFE_BTC_SPEND' },
        { vout: 2, valueSatsAtomic: '6000', positions: [] },
      ],
      attestation: { evidenceDigestSha256: LIVE_RECEIPT_6FB976.attestation.evidenceDigestSha256 },
    }, undefined, true);
    expect(positive.inclusion.blockHeightAtomic).toBe('767430');
    expect(positive.outputs[0].verdict).toBe('HOLD_CONFIRMED_ASSET');
    expect(positive.outputs[1].verdict).toBe('SAFE_BTC_SPEND');
    expect(positive.outputs[2].verdict).toBe('UNVERIFIED_LAG_GAP');
    expect(positive.overallSafety).toBe('HOLD_CONFIRMED_ASSET');
  });

  it('rejects foreign child outpoints, duplicate/negative vouts, mismatched generations, invalid scripts/amounts, and sorts shuffled valid children (§16.1 R10)', () => {
    const foreignTxid = 'b'.repeat(64);
    // Exact Round 10 reproduction: parent 6fb976ab intact, outputs[0].outpoint = bbbb...bbbb:3
    const withForeignChild = structuredClone(LIVE_RECEIPT_6FB976);
    withForeignChild.outputs[0].outpoint = `${foreignTxid}:3`;
    expect(() => normalizeTransferReceipt(withForeignChild)).toThrow(/parent transaction identity/);

    // Mismatched vout index on same parent txid
    const withWrongIndex = structuredClone(LIVE_RECEIPT_6FB976);
    withWrongIndex.outputs[0].outpoint = `${LIVE_RECEIPT_6FB976.txid}:3`;
    expect(() => normalizeTransferReceipt(withWrongIndex)).toThrow(/child vout identity/);

    // Duplicate vout
    const withDupVout = structuredClone(LIVE_RECEIPT_6FB976);
    withDupVout.outputs.push(structuredClone(LIVE_RECEIPT_6FB976.outputs[0]));
    expect(() => normalizeTransferReceipt(withDupVout)).toThrow(/Duplicate child output vout/);

    // Negative vout
    const withNegVout = structuredClone(LIVE_RECEIPT_6FB976);
    withNegVout.outputs[0].vout = -1;
    withNegVout.outputs[0].outpoint = undefined as unknown as string;
    expect(() => normalizeTransferReceipt(withNegVout)).toThrow(/Invalid child output vout/);

    // Conflicting child blockHash (mixed generation)
    const withMixedGen = structuredClone(LIVE_RECEIPT_6FB976) as Record<string, unknown>;
    (withMixedGen.outputs as Record<string, unknown>[])[0] = {
      ...LIVE_RECEIPT_6FB976.outputs[0],
      blockHash: 'f'.repeat(64),
    };
    expect(() => normalizeTransferReceipt(withMixedGen)).toThrow(/conflicts with parent receipt checkpoint/);

    // Invalid amount & invalid script hex
    const withBadAmount = structuredClone(LIVE_RECEIPT_6FB976);
    withBadAmount.outputs[0].valueSatsAtomic = '-100';
    expect(() => normalizeTransferReceipt(withBadAmount)).toThrow(/invalid atomic amount/);

    const withBadScript = structuredClone(LIVE_RECEIPT_6FB976);
    withBadScript.outputs[0].scriptPubKeyHex = 'not-hex!';
    expect(() => normalizeTransferReceipt(withBadScript)).toThrow(/invalid script hex/);

    // Shuffled valid children (vout 2 before vout 0) sort deterministically by ascending vout
    const shuffled = structuredClone(LIVE_RECEIPT_6FB976);
    shuffled.outputs = [
      { ...LIVE_RECEIPT_6FB976.outputs[0], vout: 2, outpoint: `${LIVE_RECEIPT_6FB976.txid}:2`, valueSatsAtomic: '1200' },
      { ...LIVE_RECEIPT_6FB976.outputs[0], vout: 0, outpoint: `${LIVE_RECEIPT_6FB976.txid}:0`, valueSatsAtomic: '9678' },
    ];
    const normalized = normalizeTransferReceipt(shuffled);
    expect(normalized.outputs.map((o) => o.vout)).toEqual([0, 2]);
    expect(normalized.outputs[0].valueAtomic).toBe('9678');
    expect(normalized.outputs[1].valueAtomic).toBe('1200');
  });
});
