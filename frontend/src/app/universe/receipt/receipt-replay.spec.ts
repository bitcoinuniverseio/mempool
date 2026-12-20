import { describe, it, expect } from 'vitest';
import { TransferReceiptDocument } from '@app/universe/universe.types';
import { buildRedactedVoluntaryExport, diffTransferReceipts } from './receipt-replay';

function makeReceipt(overrides: Partial<TransferReceiptDocument> = {}): TransferReceiptDocument {
  return {
    schemaVersion: 'universe-transfer-receipt-v1',
    chain: 'bitcoin',
    network: 'mainnet',
    txid: 'c'.repeat(64),
    generatedAt: '2026-12-19T16:00:00Z',
    replayKey: 'bitcoin:mainnet:' + 'c'.repeat(64) + ':980800',
    digest: {
      algorithm: 'sha256',
      kind: 'unsigned-evidence-digest',
      value: 'd'.repeat(64),
    },
    inclusion: {
      status: 'confirmed',
      confirmed: true,
      blockHeightAtomic: '980800',
      blockHash: '1'.repeat(64),
      blockTime: 1797690000,
      confirmationsAtomic: '1',
      feeAtomic: '900',
      vsize: 180,
      weight: 720,
      rbfSignaling: false,
    },
    overallSafety: 'UNVERIFIED_LAG_GAP',
    summary: 'Atomicals authority lagging.',
    inputs: [],
    outputs: [
      {
        schemaVersion: 'universe-outpoint-verdict-v1',
        chain: 'bitcoin',
        network: 'mainnet',
        txid: 'c'.repeat(64),
        vout: 0,
        outpoint: 'c'.repeat(64) + ':0',
        generatedAt: '2026-12-19T16:00:00Z',
        verdict: 'UNVERIFIED_LAG_GAP',
        recommendedAction: 'Wait for lagging authority',
        summary: 'Atomicals lagging',
        negativeCompleteness: false,
        negativeCompletenessScope: 'bitcoin:mainnet',
        valueAtomic: '10000',
        address: 'bc1qsecretcustomeraddress000000000000000000',
        confirmed: true,
        confirmationsAtomic: '1',
        blockHeightAtomic: '980800',
        blockHash: '1'.repeat(64),
        attachments: [],
        structuralSignals: [],
        unresolvedAuthorities: [
          {
            sourceId: 'index-atomicals-nfts-and-realms',
            protocol: 'atomicals',
            status: 'lagging',
            reason: 'Behind chain tip',
            indexedHeightAtomic: '969052',
            chainTipHeightAtomic: '980812',
          },
        ],
        checkpoints: [],
      },
    ],
    unresolvedAuthorities: [
      {
        sourceId: 'index-atomicals-nfts-and-realms',
        protocol: 'atomicals',
        status: 'lagging',
        reason: 'Behind chain tip',
        indexedHeightAtomic: '969052',
        chainTipHeightAtomic: '980812',
      },
    ],
    sourceEvidence: [],
    ...overrides,
  };
}

describe('receipt-replay (manual recheck diff and voluntary redacted export)', () => {
  it('detects reorgs, authority recovery, and verdict transition cleanly', () => {
    const before = makeReceipt();
    const after = makeReceipt({
      generatedAt: '2026-12-19T16:10:00Z',
      inclusion: {
        ...before.inclusion,
        blockHash: '2'.repeat(64),
        confirmationsAtomic: '2',
      },
      overallSafety: 'SAFE_BTC_SPEND',
      unresolvedAuthorities: [],
      outputs: [
        {
          ...before.outputs[0],
          verdict: 'SAFE_BTC_SPEND',
          summary: 'No indexed assets found across verified authorities.',
          unresolvedAuthorities: [],
        },
      ],
    });

    const diff = diffTransferReceipts(before, after);
    expect(diff.changed).toBe(true);
    expect(diff.reorgDetected).toBe(true);
    expect(diff.changes.map((c) => c.scope)).toContain('reorg');
    expect(diff.changes.map((c) => c.scope)).toContain('output-verdict');
    expect(diff.changes.map((c) => c.scope)).toContain('authority');
  });

  it('redacts output addresses when requested and excludes all private fields', () => {
    const receipt = makeReceipt();
    const exported = buildRedactedVoluntaryExport(receipt, { redactAddresses: true });
    expect(exported.voluntaryRedactedExport).toBe(true);
    expect(exported.addressesRedacted).toBe(true);
    expect(exported.outputs[0].address).toContain('(redacted)');
    expect(exported.outputs[0].address).not.toContain('secretcustomeraddress');
    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain('secretcustomeraddress');
    expect(serialized).not.toContain('xpub');
  });

  it('rejects cross-network replay and separates quantity deltas from evidence deltas', () => {
    const prev = makeReceipt();
    const wrongNet = makeReceipt({ network: 'testnet4' });
    expect(() => diffTransferReceipts(prev, wrongNet)).toThrow(/Cross-network replay rejected/);

    const next = makeReceipt({
      outputs: [
        {
          ...prev.outputs[0],
          verdict: 'HOLD_CONFIRMED_ASSET',
          summary: 'Confirmed Rune attached.',
          attachments: [
            {
              protocol: 'runes',
              assetId: '840000:3',
              displayName: 'DOG',
              symbol: 'DOG',
              amountAtomic: '1000',
              sourceId: 'ord',
            },
          ],
        },
      ],
      unresolvedAuthorities: [],
    });
    const diff = diffTransferReceipts(prev, next);
    expect(diff.changed).toBe(true);
    expect(diff.quantityChanges).toHaveLength(1);
    expect(diff.evidenceChanges.length).toBeGreaterThanOrEqual(2);
  });
});
