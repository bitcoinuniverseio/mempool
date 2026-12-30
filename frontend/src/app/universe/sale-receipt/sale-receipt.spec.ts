// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Transaction } from '@interfaces/electrs.interface';
import { saleReceiptOf, saleThatMoved } from './sale-receipt';

// Transactions copied from Bitcoin mainnet.
const real = JSON.parse(readFileSync(resolve(__dirname, 'sale-receipt.fixtures.json'), 'utf8')) as Record<string, Transaction>;
const copy = (tx: Transaction): Transaction => structuredClone(tx);

describe('saleReceiptOf', () => {
  it('reads an art sale and follows the coin to its buyer', () => {
    const receipt = saleReceiptOf(real.art);
    expect(receipt?.totalSats).toBe(12_000);
    expect(receipt?.sales).toHaveLength(1);
    expect(receipt?.sales[0]).toMatchObject({ index: 2, priceSats: 12_000, moved: { vout: 1, offset: 0, value: 330 } });
    expect(receipt?.sales[0].seller).toBe(real.art.vin[2].prevout.scriptpubkey_address);
    expect(receipt?.buyer).toBe(real.art.vout[1].scriptpubkey_address);
  });

  it('reads a rune sale, where only the token moves, and names who paid', () => {
    const receipt = saleReceiptOf(real.rune);
    expect(receipt?.totalSats).toBe(4_590_000);
    expect(receipt?.sales[0].moved).toBeNull();
    expect(receipt?.buyer).toBe(real.rune.vin[0].prevout.scriptpubkey_address);
  });

  it('lists every seller in one purchase', () => {
    const receipt = saleReceiptOf(real.sweep);
    expect(receipt?.sales.map(sale => sale.priceSats)).toEqual([463_733, 106_560, 206_682]);
    expect(receipt?.totalSats).toBe(776_975);
    expect(new Set(receipt?.sales.map(sale => sale.seller)).size).toBe(3);
  });

  it('does not call a payment contract with the same signature a sale', () => {
    expect(saleReceiptOf(real.contract)).toBeNull();
  });

  it('says nothing when the seller signed the whole transaction', () => {
    const tx = copy(real.art);
    const signature = tx.vin[2].witness[0];
    tx.vin[2].witness[0] = signature.slice(0, -2) + '01';
    expect(saleReceiptOf(tx)).toBeNull();
  });

  it('says nothing when the signer funded the payment', () => {
    const tx = copy(real.rune);
    tx.vin[0].prevout.scriptpubkey_address = tx.vin[1].prevout.scriptpubkey_address;
    expect(saleReceiptOf(tx)).toBeNull();
  });

  it('says nothing without every amount', () => {
    const tx = copy(real.art);
    delete (tx.vout[0] as { value?: number }).value;
    expect(saleReceiptOf(tx)).toBeNull();
    expect(saleReceiptOf(null)).toBeNull();
    expect(saleReceiptOf({ ...real.art, vin: [{ is_coinbase: true } as never, real.art.vin[2]] })).toBeNull();
  });
});

describe('saleThatMoved', () => {
  it('finds the sale behind an asset from its exact place', () => {
    expect(saleThatMoved(real.art, 1, 0)?.priceSats).toBe(12_000);
    expect(saleThatMoved(real.art, 1, 329)?.priceSats).toBe(12_000);
  });

  it('does not give a sale to other sats in the same transaction', () => {
    expect(saleThatMoved(real.art, 1, 330)).toBeNull();
    expect(saleThatMoved(real.art, 0, 0)).toBeNull();
    expect(saleThatMoved(real.rune, 0, 0)).toBeNull();
  });
});
