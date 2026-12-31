import { describe, expect, it, vi } from 'vitest';
import { Subject, of, throwError } from 'rxjs';
import { bitmapPlaceUrl, bitmapRoomUrl } from './bitmap-place';
import { BitmapPlaceComponent } from './bitmap-place.component';

const tx = '2bb85f4b004be6da54f766c17c1e855187327112c231ef2ff35ebad0ea67c69e';
const block = 'https://bitmapworld.run/bitmap/840000';
const exact = `${block}?parcel=1&tx=${tx}`;
const [series, room, work] = ['1', '2', '3'].map((c) => c.repeat(32));

describe('the place of a transaction on the block map', () => {
  it('names the position in the block and the transaction itself', () => {
    expect(bitmapPlaceUrl('', 840000, tx, { block_height: 840000, pos: 1 })).toBe(exact);
    expect(bitmapPlaceUrl('mainnet', 840000, tx, { block_height: 840000, pos: 0 })).toBe(`${block}?parcel=0&tx=${tx}`);
  });
  it('opens the block alone when the position is not known or belongs to another block', () => {
    for (const proof of [null, {}, { pos: 1 }, { block_height: 839999, pos: 1 }, { block_height: 840000, pos: -1 }, { block_height: 840000, pos: 1.5 }, { block_height: 840000, pos: '1' }]) {
      expect(bitmapPlaceUrl('', 840000, tx, proof)).toBe(block);
    }
    expect(bitmapPlaceUrl('', 840000, `${tx}&x=1`, { block_height: 840000, pos: 1 })).toBe(block);
  });
  it('gives nothing for another network or an unmined transaction', () => {
    for (const network of ['testnet', 'testnet4', 'signet', 'liquid']) {expect(bitmapPlaceUrl(network, 840000)).toBeNull();}
    for (const height of [null, undefined, -1, 1.5, '840000']) {expect(bitmapPlaceUrl('', height)).toBeNull();}
  });
});

describe('the way back to a wall', () => {
  const good = `840000.${series}.13.${room}.${work}`;
  it('builds the address here from checked parts', () => {
    expect(bitmapRoomUrl('', `${tx}i0`, good)).toBe(`${block}/world?enter=1&series=${series}&rev=13&room=${room}&work=${work}`);
  });
  it('refuses anything else, above all an address', () => {
    for (const bad of [null, '', 'https://example.org', `${good}.x`, good.replace('.13.', '.0.'), good.slice(1), `${good}&next=//example.org`, good.toUpperCase().replace(/1/g, 'A')]) {
      if (bad === good.slice(1)) {expect(bitmapRoomUrl('', `${tx}i0`, bad)).toContain('/bitmap/40000/');}
      else {expect(bitmapRoomUrl('', `${tx}i0`, bad)).toBeNull();}
    }
    expect(bitmapRoomUrl('signet', `${tx}i0`, good)).toBeNull();
    expect(bitmapRoomUrl('', '12345', good)).toBeNull();
  });
});

describe('the link itself', () => {
  const make = (proof: () => unknown) => {
    const c = new BitmapPlaceComponent({ getMerkleProof$: vi.fn(proof) } as never, { markForCheck: vi.fn() } as never);
    Object.assign(c, { height: 840000, txid: tx, blockHash: 'h' });
    return c;
  };
  it('opens the block at once and the transaction as soon as it is found', () => {
    const answer = new Subject();
    const c = make(() => answer);
    c.ngOnChanges();
    expect(c.url).toBe(block);
    answer.next({ block_height: 840000, pos: 1 });
    expect(c.url).toBe(exact);
  });
  it('keeps the block when the position does not arrive', () => {
    const c = make(() => throwError(() => new Error('gone')));
    c.ngOnChanges();
    expect(c.url).toBe(block);
  });
  it('drops the late answer for a transaction that is no longer shown', () => {
    const late = new Subject();
    const c = make(() => late);
    c.ngOnChanges();
    Object.assign(c, { txid: null });
    c.ngOnChanges();
    late.next({ block_height: 840000, pos: 1 });
    expect(c.url).toBe(block);
  });
  it('asks nothing for an unmined transaction or another network', () => {
    const ask = vi.fn(() => of({}));
    for (const over of [{ height: null }, { network: 'signet' }]) {
      const c = make(ask);
      Object.assign(c, over);
      c.ngOnChanges();
      expect(c.url).toBeNull();
    }
    expect(ask).not.toHaveBeenCalled();
  });
});
