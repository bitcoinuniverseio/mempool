// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { Transaction } from '@interfaces/electrs.interface';
import { OwnerHistoryComponent, STEPS_PER_PRESS } from './owner-history.component';
import { historyStep, placeBefore } from './owner-history';

type Trail = { satpoint: string; createdIn: string; txs: Transaction[] };
const real: Record<'moved' | 'sold', Trail> = JSON.parse(readFileSync(resolve(__dirname, 'owner-history.fixtures.json'), 'utf8'));
const byId = (trail: Trail) => (txid: string) => of(trail.txs.find(tx => tx.txid === txid) as Transaction);
const show = (page: OwnerHistoryComponent, satpoint: string | null) => { page.satpoint = satpoint; page.ngOnChanges({ satpoint: {} } as any); };
const build = (trail: Trail, getTransaction$: any = byId(trail), opensItself = false) => {
  const page = new OwnerHistoryComponent({ getTransaction$ } as any, { viewAmountMode$: new BehaviorSubject('btc') } as any, { markForCheck: () => undefined } as any, { nativeElement: {} } as any);
  page.createdIn = trail.createdIn;
  page.opensItself = opensItself;
  show(page, trail.satpoint);
  return page;
};
const settled = (page: OwnerHistoryComponent) => vi.waitFor(() => expect(page.reading).toBe(false), 4000);
const place = (satpoint: string) => { const [txid, vout, offset] = satpoint.split(':'); return { txid, vout: +vout, offset: +offset }; };

describe('past sales and moves of an inscription', () => {
  it('finds a sat among the inputs from its place among the outputs', () => {
    const tx = { vin: [{ txid: 'a', vout: 3, prevout: { value: 600, scriptpubkey_address: 'x' } }, { txid: 'b', vout: 0, prevout: { value: 1000, scriptpubkey_address: 'y' } }], vout: [{ value: 700 }, { value: 800 }] } as any;
    expect(placeBefore(tx, 0, 599)).toEqual({ txid: 'a', vout: 3, offset: 599, address: 'x' });
    expect(placeBefore(tx, 0, 600)).toEqual({ txid: 'b', vout: 0, offset: 0, address: 'y' });
    expect(placeBefore(tx, 1, 0)).toEqual({ txid: 'b', vout: 0, offset: 100, address: 'y' });
    expect(placeBefore(tx, 1, 800)).toBeNull();
    expect(placeBefore({ ...tx, vin: [{ ...tx.vin[0], prevout: null }] }, 0, 0)).toBeNull();
  });

  it('reads a real sale with the price its seller signed', async () => {
    const page = build(real.sold);
    page.open();
    await settled(page);
    expect(page.changes).toMatchObject([{ txid: real.sold.txs[0].txid, priceSats: 136_861 }]);
    expect(page.changes[0].from).not.toBe(page.changes[0].to);
    expect(page.end).toBe('created');
    expect(page.createdTime).toBe(real.sold.txs.at(-1)?.status.block_time);
    expect(page.next).toBeNull();
  });

  it('reads nothing until asked, then in parts', async () => {
    const read = vi.fn(byId(real.moved));
    const page = build(real.moved, read);
    expect(read).not.toHaveBeenCalled();
    page.open();
    await settled(page);
    expect(read).toHaveBeenCalledTimes(STEPS_PER_PRESS);
    expect(page.changes).toHaveLength(8);
    expect(page.changes.every(change => change.priceSats === null)).toBe(true);
    expect(page.end).toBeNull();
    page.readMore();
    await settled(page);
    expect(page.end).toBe('created');
    expect(read).toHaveBeenCalledTimes(real.moved.txs.length);
  });

  it('keeps what it has after a failed read and goes on from there', async () => {
    let down = true;
    const read = vi.fn((txid: string) => down && txid === real.moved.txs[2].txid ? throwError(() => new Error('down')) : byId(real.moved)(txid));
    const page = build(real.moved, read);
    page.open();
    await settled(page);
    expect(page.failed).toBe(true);
    expect(page.changes).toHaveLength(2);
    down = false;
    page.readMore();
    await settled(page);
    expect(page.failed).toBe(false);
    expect(page.end).toBe('created');
    expect(page.changes.map(change => change.txid)).toEqual(real.moved.txs.slice(0, -1).map(tx => tx.txid));
  });

  it('opens itself for a link that points here', async () => {
    const page = build(real.sold, undefined, true);
    expect(page.opened).toBe(true);
    await settled(page);
    expect(page.end).toBe('created');
  });

  it('starts over for another inscription', async () => {
    const page = build(real.sold);
    page.open();
    await settled(page);
    show(page, real.moved.satpoint);
    expect(page.opened).toBe(false);
    expect(page.changes).toEqual([]);
    show(page, null);
    expect(page.next).toBeNull();
  });

  it('leaves out a move inside one wallet and stops at a block reward', () => {
    const [tx] = real.moved.txs;
    const at = place(real.moved.satpoint);
    const same = { ...tx, vout: tx.vout.map(out => ({ ...out, scriptpubkey_address: tx.vin[0].prevout.scriptpubkey_address })) } as Transaction;
    expect(historyStep(same, at, 'x')).toMatchObject({ change: null, end: null, before: { txid: tx.vin[0].txid } });
    expect(historyStep({ ...tx, vin: [{ ...tx.vin[0], is_coinbase: true }] } as Transaction, at, 'x').end).toBe('mined');
    expect(historyStep(tx, { ...at, txid: 'other' }, 'x').end).toBe('unreadable');
  });
});
