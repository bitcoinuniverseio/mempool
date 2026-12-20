import { describe, expect, it } from 'vitest';
import { summarizeTransaction } from '@components/block/block-tx-summary.component';

const RUNESTONE = '6a5d0614c0a2330a01';

function tx(overrides: any): any {
  return {
    txid: 'ab'.repeat(32),
    fee: 500,
    weight: 800,
    vin: [{ is_coinbase: false, witness: [] }],
    vout: [{ value: 1000, scriptpubkey: '0014' + '00'.repeat(20) }, { value: 2500, scriptpubkey: '0014' + '11'.repeat(20) }],
    ...overrides,
  };
}

describe('summarizeTransaction', () => {
  it('counts coins in and out and the amount moved', () => {
    const row = summarizeTransaction(tx({}));
    expect(row.inputs).toBe(1);
    expect(row.outputs).toBe(2);
    expect(row.amount).toBe(3500);
    expect(row.short).toBe('abababab…abababab');
    expect(row.protocols).toEqual([]);
  });

  it('names a runestone with its logo', () => {
    const row = summarizeTransaction(tx({ vout: [{ value: 546, scriptpubkey: '5120' + '22'.repeat(32) }, { value: 0, scriptpubkey: RUNESTONE }] }));
    expect(row.protocols.map((p) => p.name)).toEqual(['Runes']);
    expect(row.protocols[0].logo?.src).toContain('runes');
  });

  it('marks the coinbase and leaves its fee out', () => {
    const row = summarizeTransaction(tx({ vin: [{ is_coinbase: true }], fee: 0 }));
    expect(row.coinbase).toBe(true);
    expect(row.fee).toBeUndefined();
  });
});
