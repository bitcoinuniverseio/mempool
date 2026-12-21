import { describe, expect, it } from 'vitest';
import { buildDeterministicTxExplanation, txLeadOf } from './tx-explainer.component';

const base = {
  txid: 'a'.repeat(64),
  weight: 800,
  size: 200,
  fee: 1000,
  vin: [{ is_coinbase: false, sequence: 0xffffffff }],
  vout: [{ value: 150_000_000, scriptpubkey_type: 'v1_p2tr' }, { value: 50_000_000, scriptpubkey_type: 'v0_p2wpkh' }],
} as any;

describe('buildDeterministicTxExplanation', () => {
  it('gives plain facts for a confirmed transfer', () => {
    const exp = buildDeterministicTxExplanation({ ...base, status: { confirmed: true, block_height: 100 } }, 105)!;
    expect(exp.kind).toBe('confirmed');
    expect(exp.amountBtc).toBe('2');
    expect(exp).toMatchObject({ inputs: 1, outputs: 2, feeSats: 1000, blockHeight: 100 });
    expect(exp.headline).toBe('Moved 2 BTC from 1 source to 2 destinations. Confirmed.');
  });

  it('marks a waiting transaction as pending', () => {
    const exp = buildDeterministicTxExplanation({ ...base, status: { confirmed: false } }, 105)!;
    expect(exp.kind).toBe('pending');
    expect(exp.blockHeight).toBeNull();
    expect(exp.headline).toContain('Waiting for a block');
  });

  it('calls a coinbase a block reward with no fee', () => {
    const exp = buildDeterministicTxExplanation({ ...base, vin: [{ is_coinbase: true }], status: { confirmed: true, block_height: 1 } }, 5)!;
    expect(exp.kind).toBe('reward');
    expect(exp.feeKind).toBe('coinbase');
    expect(exp.feeSats).toBeNull();
    expect(exp.headline).toBe('New coins: a block reward of 2 BTC.');
  });

  it('distinguishes unknown fee from coinbase and proven zero, and absent outputs from genuine 0-sat outputs (Fresh21 P0)', () => {
    const unknownFee = buildDeterministicTxExplanation({
      ...base,
      fee: undefined,
      vin: [{ txid: '3'.repeat(64), vout: 0, is_coinbase: false, sequence: 0xffffffff }],
      status: { confirmed: true, block_height: 767430 },
    }, 981036)!;
    expect(unknownFee.feeKind).toBe('unknown');
    expect(unknownFee.feeSats).toBeNull();
    expect(unknownFee.feeRate).toBeNull();
    expect(unknownFee.bullets.some((b) => b.includes('Fee: unknown'))).toBe(true);

    const feeOnlyOmitted = buildDeterministicTxExplanation({
      ...base,
      fee: undefined,
      vin: [{ txid: '3'.repeat(64), vout: 0, is_coinbase: false, prevout: { value: 10000 } }],
      vout: [{ value: 9678, scriptpubkey_type: 'v1_p2tr' }],
      weight: 640,
      status: { confirmed: true, block_height: 767430 },
    }, 981036)!;
    expect(feeOnlyOmitted.feeKind).toBe('known');
    expect(feeOnlyOmitted.feeSats).toBe(322);

    const genuineZeroOut = buildDeterministicTxExplanation({
      ...base,
      fee: 1000,
      vin: [{ txid: '3'.repeat(64), vout: 0, is_coinbase: false, prevout: { value: 1000 } }],
      vout: [{ value: 0, scriptpubkey_type: 'op_return' }],
      status: { confirmed: true, block_height: 767430 },
    }, 981036)!;
    expect(genuineZeroOut.outputs).toBe(1);
    expect(genuineZeroOut.amountBtc).toBe('0');

    const absentVout = buildDeterministicTxExplanation({
      ...base,
      fee: undefined,
      vout: undefined,
      status: { confirmed: true, block_height: 767430 },
    }, 981036)!;
    expect(absentVout.outputs).toBeNull();
    expect(absentVout.amountBtc).toBeNull();
    expect(absentVout.feeKind).toBe('unknown');
  });
});

describe('txLeadOf', () => {
  const img = { id: 'a'.repeat(64) + 'i0', type: 'image/webp', kind: 'image', size: 4058 } as any;

  it('leads a rune etching with its name and links the rune', () => {
    const lead = txLeadOf({ txid: 'a'.repeat(64), inscriptions: [img], rune: { kind: 'etch', name: 'ABC•DEF', symbol: '$', id: '980939:2' } });
    expect(lead?.kicker).toBe('New rune');
    expect(lead?.title).toBe('$ ABC•DEF');
    expect(lead?.link).toEqual(['/rune', '980939:2']);
  });

  it('leads a token operation with verb, amount and ticker', () => {
    const op = { id: 'b'.repeat(64) + 'i0', type: 'text/plain', kind: 'text', size: 60, protocol: 'brc20', op: 'transfer', tick: 'ordi', amt: '100' } as any;
    const lead = txLeadOf({ txid: 'b'.repeat(64), inscriptions: [op], rune: null });
    expect(lead?.kicker).toBe('BRC-20');
    expect(lead?.title).toBe('Transfer 100 ordi');
    expect(txLeadOf({ txid: 'b'.repeat(64), inscriptions: [{ ...op, amt: '1202854917.5' }], rune: null })?.title).toBe('Transfer 1,202,854,917.5 ordi');
  });

  it('leads a plain inscription with its kind, and a plain payment with nothing', () => {
    expect(txLeadOf({ txid: 'c'.repeat(64), inscriptions: [img], rune: null })?.title).toBe('Image');
    expect(txLeadOf({ txid: 'c'.repeat(64), inscriptions: [img, img], rune: null })?.kicker).toBe('2 inscriptions');
    expect(txLeadOf({ txid: 'd'.repeat(64), inscriptions: [], rune: { kind: 'runestone' } })).toBeNull();
    expect(txLeadOf(null)).toBeNull();
  });
});
