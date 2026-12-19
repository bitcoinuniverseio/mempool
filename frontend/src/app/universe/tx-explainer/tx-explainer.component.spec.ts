import { describe, expect, it } from 'vitest';
import { buildDeterministicTxExplanation } from './tx-explainer.component';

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
    expect(exp.feeSats).toBeNull();
    expect(exp.headline).toBe('New coins: a block reward of 2 BTC.');
  });
});
