// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AddressActivityComponent, relativeTime, toActivityRow } from './address-activity.component';

const real = JSON.parse(readFileSync(resolve(__dirname, '../sale-receipt/sale-receipt.fixtures.json'), 'utf8'));

const ADDR = 'bc1qexample';

function tx(vin: Array<[string, number]>, vout: Array<[string, number]>, confirmed = true): any {
  return {
    txid: 'ab'.repeat(32),
    vin: vin.map(([a, v]) => ({ prevout: { scriptpubkey_address: a, value: v } })),
    vout: vout.map(([a, v]) => ({ scriptpubkey_address: a, value: v })),
    status: confirmed ? { confirmed: true, block_time: 1_700_000_000, block_height: 800_000 } : { confirmed: false },
  };
}

describe('address activity rows', () => {
  it('marks money coming in as received with a positive delta', () => {
    const row = toActivityRow(tx([['other', 5000]], [[ADDR, 4000], ['other', 800]]), ADDR);
    expect(row.direction).toBe('in');
    expect(row.delta).toBe(4000);
    expect(row.confirmed).toBe(true);
    expect(row.height).toBe(800_000);
  });

  it('nets change back to the same address when sending', () => {
    const row = toActivityRow(tx([[ADDR, 10_000]], [['other', 6000], [ADDR, 3500]], false), ADDR);
    expect(row.direction).toBe('out');
    expect(row.delta).toBe(-6500);
    expect(row.confirmed).toBe(false);
    expect(row.time).toBeNull();
  });

  it('calls a zero-net transaction a move', () => {
    expect(toActivityRow(tx([[ADDR, 1000]], [[ADDR, 1000]]), ADDR).direction).toBe('self');
  });

  it('tolerates missing prevouts', () => {
    const t = tx([], [[ADDR, 50]]);
    t.vin = [{ is_coinbase: true }];
    expect(toActivityRow(t, ADDR).delta).toBe(50);
  });
});

describe('trades in the activity list', () => {
  const card = new AddressActivityComponent();
  const shown = (t: any, address: string) => {
    const row = toActivityRow(t, address);
    return `${card.label(row)} ${card.amount(row)}`;
  };

  it('names a sale and its price for the seller, the buyer and whoever only holds the art', () => {
    const { vin, vout } = real.art;
    const holder = vout[1].scriptpubkey_address;
    const sold = vin.findIndex((_: any, i: number) => toActivityRow(real.art, vin[i].prevout.scriptpubkey_address).trade?.kind === 'sold');
    expect(shown(real.art, vin[sold].prevout.scriptpubkey_address)).toBe('Sold 0.00012');
    expect(shown(real.art, vout[sold].scriptpubkey_address)).toBe('Sold 0.00012');
    expect(shown(real.art, holder)).toBe('Bought 0.00012');
  });

  it('gives each seller of a joint purchase only their own total, and the buyer the whole', () => {
    const sellers = new Map<string, number>();
    let bought = 0;
    for (const address of new Set<string>(real.sweep.vin.map((v: any) => v.prevout.scriptpubkey_address))) {
      const { trade } = toActivityRow(real.sweep, address);
      if (trade?.kind === 'sold') {sellers.set(address, trade.sats);}
      if (trade?.kind === 'bought') {bought = trade.sats;}
    }
    expect(sellers.size).toBeGreaterThan(0);
    expect([...sellers.values()].reduce((a, b) => a + b, 0)).toBe(bought);
  });

  it('gives a token sale its price when no coin changed hands', () => {
    expect(shown(real.reveal, real.reveal.vin[1].prevout.scriptpubkey_address)).toBe('Sold 0.00020826');
    expect(shown(real.reveal, real.reveal.vin[2].prevout.scriptpubkey_address)).toBe('Bought 0.00020826');
  });

  it('leaves payments and contract spends as they were', () => {
    for (const { prevout } of real.contract.vin) {
      expect(toActivityRow(real.contract, prevout.scriptpubkey_address).trade).toBeUndefined();
    }
    expect(shown(tx([['other', 5000]], [[ADDR, 4000]]), ADDR)).toBe('Received +0.00004');
  });
});

describe('relativeTime', () => {
  const now = 1_700_000_000_000;
  it('uses plain words for recent times', () => {
    expect(relativeTime(null, now)).toBe('Waiting');
    expect(relativeTime(now / 1000 - 10, now)).toBe('Just now');
    expect(relativeTime(now / 1000 - 5 * 60, now)).toBe('5 min ago');
    expect(relativeTime(now / 1000 - 3 * 3600, now)).toBe('3 h ago');
    expect(relativeTime(now / 1000 - 86400, now)).toBe('1 day ago');
  });

  it('falls back to a date after a month', () => {
    expect(relativeTime(1_231_006_505, now)).toMatch(/2009/);
  });
});
