import { describe, expect, it } from 'vitest';
import { sha256 } from '@noble/hashes/sha2.js';
import { bech32m, createBase58check, hex } from '@scure/base';
import { inspectZcashAddress, ZcashAddress } from './zcash-address';
import { UNIFIED_VECTORS } from './zcash-address.vectors';

const SAPLING = 'zs1z7rejlpsa98s2rrrfkwmaxu53e4ue0ulcrw0h4x5g8jl04tak0d3mm47vdtahatqrlkngh9slya';
const PUBLIC_HASH = '7bb83570b8fae146e03c5331a020b1e0892f631d';
const base58 = (bytes: string) => createBase58check(sha256).encode(hex.decode(bytes));
const kinds = (address: ZcashAddress) => address.state === 'valid' ? address.receivers.map(receiver => receiver.kind) : address.state;

describe('inspectZcashAddress', () => {
  it.each(UNIFIED_VECTORS)('reads the receivers of an official address (%s, %s, %s, %s)', (hash, sapling, orchard, unknown, address) => {
    const read = inspectZcashAddress(address);
    expect(read).toMatchObject({ state: 'valid', kind: 'unified', network: 'mainnet' });
    expect(kinds(read)).toEqual([...(hash ? ['p2pkh'] : []), ...(sapling ? ['sapling'] : []), ...(orchard ? ['orchard'] : []), ...(unknown !== null ? ['unknown'] : [])]);
    if (read.state === 'valid') { expect(read.receivers.find(receiver => receiver.kind === 'p2pkh')?.transparentAddress ?? null).toBe(hash ? base58('1cb8' + hash) : null); }
    expect(inspectZcashAddress(address.toUpperCase())).toEqual(read);
  });

  it('finds any single wrong character', () => {
    const address = UNIFIED_VECTORS[0][4];
    for (let i = 2; i < address.length; i += 7) {
      const wrong = address.slice(0, i) + (address[i] === 'q' ? 'p' : 'q') + address.slice(i + 1);
      expect(inspectZcashAddress(wrong)).toEqual({ state: 'damaged' });
    }
    expect(inspectZcashAddress(address.slice(0, -1))).toEqual({ state: 'damaged' });
    expect(inspectZcashAddress(address.slice(0, 40) + address.slice(40).toUpperCase())).toEqual({ state: 'damaged' });
  });

  it('reads a Sapling address and its damage', () => {
    expect(inspectZcashAddress(` ${SAPLING}\n`)).toMatchObject({ state: 'valid', kind: 'sapling', network: 'mainnet' });
    expect(kinds(inspectZcashAddress(SAPLING))).toEqual(['sapling']);
    expect(inspectZcashAddress(SAPLING.replace('z7rej', 'z7rek'))).toEqual({ state: 'damaged' });
    expect(inspectZcashAddress(SAPLING.slice(0, -1))).toEqual({ state: 'damaged' });
  });

  it('reads public, address-only and Sprout addresses', () => {
    const pay = base58('1cb8' + PUBLIC_HASH);
    expect(pay.startsWith('t1')).toBe(true);
    expect(inspectZcashAddress(pay)).toMatchObject({ kind: 'transparent', network: 'mainnet', receivers: [{ kind: 'p2pkh', transparentAddress: pay }] });
    expect(kinds(inspectZcashAddress(base58('1cbd' + PUBLIC_HASH)))).toEqual(['p2sh']);
    expect(inspectZcashAddress(base58('1d25' + PUBLIC_HASH))).toMatchObject({ kind: 'transparent', network: 'testnet' });
    expect(inspectZcashAddress(base58('169a' + '11'.repeat(64)))).toMatchObject({ kind: 'sprout', network: 'mainnet', receivers: [] });
    const tex = bech32m.encode('tex', bech32m.toWords(hex.decode(PUBLIC_HASH)));
    expect(inspectZcashAddress(tex)).toMatchObject({ kind: 'transparent-only', receivers: [{ kind: 'p2pkh', transparentAddress: pay }] });
    expect(inspectZcashAddress(pay.slice(0, -1) + (pay.endsWith('1') ? '2' : '1'))).toEqual({ state: 'damaged' });
  });

  it('stops at a key and says nothing about its content', () => {
    for (const key of ['secret-extended-key-main1qqqq', 'zxviews1qqqq', 'uview1qqqq', 'uivk1qqqq', 'zivks1qqqq']) {
      expect(inspectZcashAddress(key)).toEqual({ state: 'is-a-key' });
    }
  });

  it('leaves other text and other chains alone', () => {
    for (const other of ['', 'u1', 'hello', 'bc1qxhmdufsvnuaaaer4ynz88fspdsxq2h9e9cetdj', '981735', 'D7Y55r6Yoc1G8EECxkQ6SuSjTgGJJ7M6yD', 'u1' + 'q'.repeat(5_000)]) {
      expect(inspectZcashAddress(other)).toEqual({ state: 'not-zcash' });
    }
  });
});
