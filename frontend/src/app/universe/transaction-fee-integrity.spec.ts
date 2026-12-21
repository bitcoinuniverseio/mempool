import { describe, expect, it } from 'vitest';
import { Transaction } from '@interfaces/electrs.interface';
import {
  applyVerifiedParentPrevouts,
  listMissingPrevoutParentTxids,
  resolveTransactionFeeEvidence,
  verifyRawTransactionBytes,
} from './transaction-fee-integrity';

const TX_6FB = '6fb976ab49dcec017f412018fb83b60fb91ac77ded15ea8f9dc076a89a220723';
const PARENT_TX = '33'.repeat(32);

function make6fbTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    txid: TX_6FB,
    version: 2,
    locktime: 0,
    size: 250,
    weight: 640,
    fee: 322,
    vin: [
      {
        txid: PARENT_TX,
        vout: 0,
        is_coinbase: false,
        scriptsig: '',
        scriptsig_asm: '',
        sequence: 0xfffffffd,
        prevout: {
          scriptpubkey: '5120' + '11'.repeat(32),
          scriptpubkey_asm: '',
          scriptpubkey_type: 'v1_p2tr',
          scriptpubkey_address: 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr',
          value: 10000,
        },
      } as any,
    ],
    vout: [
      {
        scriptpubkey: '5120' + '44'.repeat(32),
        scriptpubkey_asm: '',
        scriptpubkey_type: 'v1_p2tr',
        scriptpubkey_address: 'bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0',
        value: 9678,
      },
    ],
    status: { confirmed: true, block_height: 767430, block_hash: '00'.repeat(32), block_time: 1671000000 },
    ...overrides,
  } as Transaction;
}

describe('resolveTransactionFeeEvidence (Fresh21 P0)', () => {
  it('verifies complete 6fb976ab fee (322 sats) and recovers exact fee on fee-only omission', () => {
    const full = resolveTransactionFeeEvidence(make6fbTx());
    expect(full.kind).toBe('known');
    expect(full.feeSats).toBe(322);
    expect(full.source).toBe('explicit-verified');

    const feeOmitted = make6fbTx({ fee: undefined as any });
    const recovered = resolveTransactionFeeEvidence(feeOmitted);
    expect(recovered.kind).toBe('known');
    expect(recovered.feeSats).toBe(322);
    expect(recovered.feePerVsize).toBeCloseTo(322 / 160, 5);
    expect(recovered.source).toBe('recomputed-from-prevouts');
  });

  it('returns unknown (never 0 sats) when both fee and prevout are omitted, then recovers exact 322 sats from verified parent', () => {
    const stripped = make6fbTx({
      fee: undefined as any,
      vin: [{ txid: PARENT_TX, vout: 0, is_coinbase: false, sequence: 0xfffffffd } as any],
    });
    const unresolved = resolveTransactionFeeEvidence(stripped);
    expect(unresolved.kind).toBe('unknown');
    expect(unresolved.feeSats).toBeNull();
    expect(unresolved.feePerVsize).toBeNull();

    expect(listMissingPrevoutParentTxids(stripped)).toEqual([PARENT_TX]);

    const parentTx = {
      txid: PARENT_TX,
      vout: [{ value: 10000, scriptpubkey: '5120' + '11'.repeat(32), scriptpubkey_asm: '', scriptpubkey_type: 'v1_p2tr' }],
    } as Transaction;
    const parents = new Map<string, Transaction>([[PARENT_TX, parentTx]]);
    const hydrated = applyVerifiedParentPrevouts(stripped, parents);
    const resolved = resolveTransactionFeeEvidence(hydrated, parents);
    expect(resolved.kind).toBe('known');
    expect(resolved.feeSats).toBe(322);
    expect(resolved.source).toBe('recomputed-from-prevouts');
  });

  it('rejects parent value/script/vout disagreement and reported-fee disagreement', () => {
    const base = make6fbTx({ fee: 999 });
    expect(resolveTransactionFeeEvidence(base).kind).toBe('unknown');

    const parentMismatch = new Map<string, Transaction>([
      [PARENT_TX, { txid: PARENT_TX, vout: [{ value: 9999, scriptpubkey: '5120' + '11'.repeat(32) }] } as any],
    ]);
    expect(resolveTransactionFeeEvidence(make6fbTx({ fee: undefined as any }), parentMismatch).kind).toBe('unknown');

    const scriptMismatch = new Map<string, Transaction>([
      [PARENT_TX, { txid: PARENT_TX, vout: [{ value: 10000, scriptpubkey: '5120' + '99'.repeat(32) }] } as any],
    ]);
    expect(resolveTransactionFeeEvidence(make6fbTx({ fee: undefined as any }), scriptMismatch).kind).toBe('unknown');
  });

  it('separates coinbase, proven zero fee, genuine zero-sat output, and absent outputs', () => {
    const coinbase = make6fbTx({
      fee: 0,
      vin: [{ is_coinbase: true, scriptsig: '03000000', sequence: 0xffffffff } as any],
    });
    expect(resolveTransactionFeeEvidence(coinbase).kind).toBe('coinbase');

    const provenZeroFee = make6fbTx({
      fee: undefined as any,
      vout: [{ value: 10000, scriptpubkey: '5120' + '44'.repeat(32), scriptpubkey_asm: '', scriptpubkey_type: 'v1_p2tr' }],
    });
    const zeroFeeRes = resolveTransactionFeeEvidence(provenZeroFee);
    expect(zeroFeeRes.kind).toBe('zero');
    expect(zeroFeeRes.feeSats).toBe(0);

    // Genuine 0-sat OP_RETURN output alongside regular output
    const withZeroOutput = make6fbTx({
      fee: undefined as any,
      vout: [
        { value: 0, scriptpubkey: '6a04deadbeef', scriptpubkey_asm: 'OP_RETURN', scriptpubkey_type: 'op_return' },
        { value: 9678, scriptpubkey: '5120' + '44'.repeat(32), scriptpubkey_asm: '', scriptpubkey_type: 'v1_p2tr' },
      ],
    });
    const withZeroRes = resolveTransactionFeeEvidence(withZeroOutput);
    expect(withZeroRes.kind).toBe('known');
    expect(withZeroRes.feeSats).toBe(322);
    expect(withZeroRes.hasCompleteOutputs).toBe(true);

    // Absent outputs must NEVER produce a fee or proven zero
    const absentVout = make6fbTx({ fee: 0, vout: undefined as any });
    const absentRes = resolveTransactionFeeEvidence(absentVout);
    expect(absentRes.kind).toBe('unknown');
    expect(absentRes.hasCompleteOutputs).toBe(false);
    expect(absentRes.totalOutputSats).toBeNull();
  });
});

describe('verifyRawTransactionBytes (Fresh21 P0)', () => {
  // Minimal valid Bitcoin transaction:
  // version=2 (02000000), vin=1 (prev=33..33, vout=0, scriptSig='', seq=fdffffff),
  // vout=1 (value=9678 = ce25000000000000, script=6a021234), locktime=0 (00000000)
  const rawLegacyHex =
    '02000000' +
    '01' +
    '33'.repeat(32) +
    '00000000' +
    '00' +
    'fdffffff' +
    '01' +
    'ce25000000000000' +
    '046a021234' +
    '00000000';

  it('recomputes txid from raw bytes and rejects tampered txid, count, value, or script', () => {
    const probe = verifyRawTransactionBytes(rawLegacyHex, '0'.repeat(64));
    expect(probe.valid).toBe(false);
    expect(probe.computedTxid).toMatch(/^[0-9a-f]{64}$/);
    const exactTxid = probe.computedTxid!;

    const matchingTx = make6fbTx({
      txid: exactTxid,
      vout: [{ value: 9678, scriptpubkey: '6a021234', scriptpubkey_asm: '', scriptpubkey_type: 'op_return' }],
    });
    expect(verifyRawTransactionBytes(rawLegacyHex, exactTxid, matchingTx)).toMatchObject({
      valid: true,
      computedTxid: exactTxid,
      inputCount: 1,
      outputCount: 1,
    });

    // Rejects wrong output value
    const wrongValTx = make6fbTx({
      txid: exactTxid,
      vout: [{ value: 9677, scriptpubkey: '6a021234', scriptpubkey_asm: '', scriptpubkey_type: 'op_return' }],
    });
    expect(verifyRawTransactionBytes(rawLegacyHex, exactTxid, wrongValTx).valid).toBe(false);

    // Rejects wrong script
    const wrongScriptTx = make6fbTx({
      txid: exactTxid,
      vout: [{ value: 9678, scriptpubkey: '6a029999', scriptpubkey_asm: '', scriptpubkey_type: 'op_return' }],
    });
    expect(verifyRawTransactionBytes(rawLegacyHex, exactTxid, wrongScriptTx).valid).toBe(false);

    // Rejects wrong output count / missing vout
    const missingVoutTx = make6fbTx({ txid: exactTxid, vout: [] });
    expect(verifyRawTransactionBytes(rawLegacyHex, exactTxid, missingVoutTx).valid).toBe(false);
  });
});
