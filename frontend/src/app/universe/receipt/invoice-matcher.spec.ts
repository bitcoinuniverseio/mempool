import { describe, it, expect } from 'vitest';
import { TransferReceiptDocument } from '@app/universe/universe.types';
import { diagnoseWrongDestination, matchExpectedInvoice } from './invoice-matcher';

function baseReceipt(overrides: Partial<TransferReceiptDocument> = {}): TransferReceiptDocument {
  return {
    schemaVersion: 'universe-transfer-receipt-v1',
    chain: 'bitcoin',
    network: 'mainnet',
    txid: 'a'.repeat(64),
    generatedAt: '2026-12-19T16:00:00Z',
    complete: true,
    replayKey: 'bitcoin:mainnet:' + 'a'.repeat(64) + ':980800',
    digest: {
      algorithm: 'sha256',
      kind: 'unsigned-evidence-digest',
      value: 'b'.repeat(64),
    },
    inclusion: {
      status: 'confirmed',
      confirmed: true,
      blockHeightAtomic: '980800',
      blockHash: '0'.repeat(64),
      blockTime: 1797690000,
      confirmationsAtomic: '3',
      feeAtomic: '1200',
      vsize: 200,
      weight: 800,
      rbfSignaling: false,
    },
    overallSafety: 'HOLD_CONFIRMED_ASSET',
    summary: 'Confirmed transfer with indexed Rune attachment.',
    inputs: [],
    outputs: [
      {
        schemaVersion: 'universe-outpoint-verdict-v1',
        chain: 'bitcoin',
        network: 'mainnet',
        txid: 'a'.repeat(64),
        vout: 0,
        outpoint: 'a'.repeat(64) + ':0',
        generatedAt: '2026-12-19T16:00:00Z',
        verdict: 'HOLD_CONFIRMED_ASSET',
        recommendedAction: 'Hold spend: indexed assets present.',
        summary: 'Carries Rune 840000:3.',
        negativeCompleteness: false,
        negativeCompletenessScope: 'bitcoin:mainnet',
        valueAtomic: '546',
        address: 'bc1qdest0000000000000000000000000000000000',
        confirmed: true,
        confirmationsAtomic: '3',
        blockHeightAtomic: '980800',
        blockHash: '0'.repeat(64),
        attachments: [
          {
            protocol: 'runes',
            assetId: '840000:3',
            displayName: 'DOG•GO•TO•THE•MOON',
            symbol: 'DOG',
            amountAtomic: '100000',
            sourceId: 'ord-runes',
          },
        ],
        structuralSignals: [],
        unresolvedAuthorities: [],
        checkpoints: [],
      },
    ],
    unresolvedAuthorities: [],
    sourceEvidence: [],
    ...overrides,
  };
}

describe('matchExpectedInvoice (local-only invoice matcher)', () => {
  it('matches exact protocol, asset ID, address, atomic quantity, and confirmations', () => {
    const res = matchExpectedInvoice(baseReceipt(), {
      expectedNetwork: 'mainnet',
      expectedAddress: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '840000:3',
      expectedSymbol: 'DOG',
      expectedAmountAtomic: '100000',
      minConfirmations: 2,
    });
    expect(res.status).toBe('MATCHED');
    expect(res.localOnly).toBe(true);
    expect(res.matchedOutputs).toEqual([0]);
    expect(res.findings).toHaveLength(0);
  });

  it('flags wrong same-ticker asset ID cleanly', () => {
    const res = matchExpectedInvoice(baseReceipt(), {
      expectedNetwork: 'mainnet',
      expectedAddress: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '999999:1',
      expectedSymbol: 'DOG',
      expectedAmountAtomic: '100000',
      minConfirmations: 1,
    });
    expect(res.status).toBe('MISMATCH');
    expect(res.findings.some((f) => f.code === 'WRONG_SAME_TICKER_ASSET')).toBe(true);
  });

  it('refuses MATCHED when the expected protocol authority is unresolved (outage/lag)', () => {
    const receipt = baseReceipt({
      unresolvedAuthorities: [
        {
          sourceId: 'index-atomicals-nfts-and-realms',
          protocol: 'atomicals',
          status: 'lagging',
          reason: 'Control state observation expired',
          indexedHeightAtomic: '969052',
          chainTipHeightAtomic: '980812',
        },
      ],
    });
    const res = matchExpectedInvoice(receipt, {
      expectedNetwork: 'mainnet',
      expectedAddress: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'atomicals',
      expectedAssetId: 'atom:123',
      expectedAmountAtomic: '1',
      minConfirmations: 1,
    });
    expect(res.status).toBe('UNVERIFIED_AUTHORITY');
    expect(res.findings.some((f) => f.code === 'UNRESOLVED_AUTHORITY')).toBe(true);
  });

  it('flags underpayment, duplicate payment txid, and RBF replacement risk', () => {
    const receipt = baseReceipt({
      inclusion: {
        status: 'unconfirmed',
        confirmed: false,
        blockHeightAtomic: null,
        blockHash: null,
        blockTime: null,
        confirmationsAtomic: '0',
        feeAtomic: '400',
        vsize: 200,
        weight: 800,
        rbfSignaling: true,
      },
    });
    const res = matchExpectedInvoice(receipt, {
      expectedNetwork: 'mainnet',
      expectedAddress: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '840000:3',
      expectedAmountAtomic: '250000',
      minConfirmations: 1,
      priorSettledTxid: 'f'.repeat(64),
    });
    expect(res.status).toBe('MISMATCH');
    const codes = res.findings.map((f) => f.code);
    expect(codes).toContain('UNDERPAYMENT');
    expect(codes).toContain('DUPLICATE_PAYMENT_TXID');
    expect(codes).toContain('RBF_REPLACEMENT_RISK');
    expect(codes).toContain('INSUFFICIENT_CONFIRMATIONS');
  });
});

describe('diagnoseWrongDestination (Fresh21 §16.1)', () => {
  it('separates wrong destination, wrong network, missing authority, later spend, shared scripts, zero values, and reorg risk', () => {
    const receipt = baseReceipt();

    // 1. Wrong destination: Rune 840000:3 landed on vout 0 (bc1qdest...) instead of user's ordinal address
    const wrongDest = diagnoseWrongDestination(receipt, {
      expectedNetwork: 'mainnet',
      expectedDestination: 'bc1pexpectedordinal000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '840000:3',
    });
    expect(wrongDest.status).toBe('WRONG_DESTINATION');
    expect(wrongDest.actualAssetVouts).toEqual([0]);
    expect(wrongDest.localOnly).toBe(true);
    expect(wrongDest.signsRecovery).toBe(false);
    expect(wrongDest.walletGuidance).toContain('read-only');

    // 2. Wrong network
    const wrongNet = diagnoseWrongDestination(receipt, {
      expectedNetwork: 'signet',
      expectedDestination: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '840000:3',
    });
    expect(wrongNet.status).toBe('WRONG_NETWORK');

    // 3. Later spend
    const laterSpend = diagnoseWrongDestination(receipt, {
      expectedNetwork: 'mainnet',
      expectedDestination: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '840000:3',
      outspends: [{ spent: true, txid: 'e'.repeat(64), vin: 1 }],
    });
    expect(laterSpend.status).toBe('LATER_SPEND');
    expect(laterSpend.spentByTxids).toEqual([`${'e'.repeat(64)}:1`]);

    // 4. Missing authority during outage (zero false certainty)
    const outageReceipt = baseReceipt({
      complete: false,
      outputs: [{ ...receipt.outputs[0], attachments: [] }],
      unresolvedAuthorities: [
        { sourceId: 'ord', protocol: 'runes', status: 'stale', reason: 'Lagging 400 blocks', indexedHeightAtomic: '980641', chainTipHeightAtomic: '981036' },
      ],
    });
    const missingAuth = diagnoseWrongDestination(outageReceipt, {
      expectedNetwork: 'mainnet',
      expectedDestination: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'runes',
      expectedAssetId: '840000:3',
    });
    expect(missingAuth.status).toBe('MISSING_AUTHORITY');
    expect(missingAuth.unresolvedAuthorityNames).toEqual(['ord']);

    // 5. Shared scripts / change + genuine zero-value output + unconfirmed/reorg flag
    const sharedZeroReceipt = baseReceipt({
      inclusion: { ...receipt.inclusion, confirmed: false, rbfSignaling: true },
      outputs: [
        { ...receipt.outputs[0], vout: 0, valueAtomic: '0' },
        { ...receipt.outputs[0], vout: 1, outpoint: `${receipt.txid}:1`, valueAtomic: '546' },
      ],
    });
    const sharedMatch = diagnoseWrongDestination(sharedZeroReceipt, {
      expectedNetwork: 'mainnet',
      expectedDestination: 'bc1qdest0000000000000000000000000000000000',
      expectedProtocol: 'btc',
    });
    expect(sharedMatch.status).toBe('MATCHED');
    expect(sharedMatch.hasSharedScriptOutputs).toBe(true);
    expect(sharedMatch.hasZeroValueMatchingOutput).toBe(true);
    expect(sharedMatch.unconfirmedOrReorgRisk).toBe(true);
  });
});
