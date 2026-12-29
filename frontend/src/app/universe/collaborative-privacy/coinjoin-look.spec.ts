import { describe, expect, it } from 'vitest';
import { lookForCoinjoin, readTxid } from './coinjoin-look';

const pay = (payers: number, ...values: number[]) => ({
  vin: Array.from({ length: payers }, (_, i) => ({ prevout: { scriptpubkey: 'a' + i } })), vout: values.map(value => ({ value })),
});

describe('does a payment look mixed', () => {
  // Shapes read from our own node on 25 December 2026; the first is block 574682.
  it('says likely for the real five person mix 323df21f', () => {
    expect(lookForCoinjoin(pay(5, 5e6, 5e6, 5e6, 5e6, 5e6))).toEqual({ mixed: 'likely', groups: [{ value: 5e6, count: 5 }], alone: 0 });
  });
  it('says no when one or two people split money into equal coins, as in 2f1ac988', () => {
    expect(lookForCoinjoin(pay(2, ...Array(5).fill(72933354), 1234567)).mixed).toBe('no');
  });
  it('says maybe for only three or four equal coins', () => {
    expect(lookForCoinjoin(pay(5, 680000, 680000, 680000, 91000)).mixed).toBe('maybe');
  });
  it('does not mistake many equal token coins for a mix', () => {
    expect(lookForCoinjoin(pay(20, ...Array(20).fill(546)))).toEqual({ mixed: 'no', groups: [], alone: 0 });
  });
  it('counts one person with many coins as one', () => {
    const own = { vin: Array(6).fill({ prevout: { scriptpubkey: 'same' } }), vout: Array(6).fill({ value: 1e6 }) };
    expect(lookForCoinjoin(own).mixed).toBe('no');
  });
  it('sorts several sizes by crowd and counts the coins that stand alone', () => {
    const look = lookForCoinjoin(pay(30, ...Array(8).fill(10000), ...Array(12).fill(5000000), 777777, 888888));
    expect(look.groups.map(group => group.count)).toEqual([12, 8]);
    expect([look.mixed, look.alone]).toEqual(['likely', 2]);
  });
  it('survives payments without known senders', () => {
    expect(lookForCoinjoin({ vin: [{ prevout: null }, {}], vout: [{}, { value: 9000 }] }).mixed).toBe('no');
  });
  it('reads an ID, or a link to one', () => {
    const id = '3'.repeat(64);
    expect(readTxid(' ' + id.toUpperCase() + ' ')).toBe(id);
    expect(readTxid('https://explorer.bitcoinuniverse.io/tx/' + id + '?x=1')).toBe(id);
    expect([readTxid('hello'), readTxid(id + '3'), readTxid('')]).toEqual([null, null, null]);
  });
});

import { btcOf, howSure } from './mix-look';
it('calls a mix proven only after a proof and writes no amount it was not told', () => {
  expect(howSure('protocol_proven')).toBe('Proven to be a mix');
  for (const other of ['protocol_claimed', 'shape_consistent', 'insufficient_evidence', 'not_evaluated', undefined]) { expect(howSure(other)).not.toContain('Proven'); }
  expect([btcOf(4820000000), btcOf(0), btcOf(null), btcOf(-1)]).toEqual(['48.2 BTC', '0 BTC', 'Not known', 'Not known']);
});
