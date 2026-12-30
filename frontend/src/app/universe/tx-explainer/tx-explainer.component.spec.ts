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
    expect(exp).toMatchObject({ amount: '2', unit: 'BTC' });
    expect(exp).toMatchObject({ inputs: 1, outputs: 2, feeSats: 1000, blockHeight: 100 });
    expect(exp.headline).toBe('Moved 2 BTC from 1 source to 2 destinations. Confirmed.');
  });

  it('speaks in sats everywhere when the reader has chosen sats', () => {
    const tx = { txid: 'aa', fee: 322, weight: 400, size: 100, vin: [{ sequence: 0xffffffff }], vout: [{ value: 9678 }], status: { confirmed: false } } as never;
    const exp = buildDeterministicTxExplanation(tx, null, null, 'sats')!;
    expect(exp).toMatchObject({ amount: '9,678', unit: 'sats' });
    expect(exp.headline).toContain('Moving 9,678 sats from 1 source');
    expect(exp.plainText).not.toContain('BTC');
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
    expect(exp.feeSats).toBeNull();
    expect(exp.headline).toBe('New coins: a block reward of 2 BTC.');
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
