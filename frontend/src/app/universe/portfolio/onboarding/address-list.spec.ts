import { describe, expect, it } from 'vitest';
import { readAddressList, repeatedCopy, wrongLinesCopy } from './address-list';

const BTC = '1BoatSLRHtKNngkdXEeobR76b53LETtpyT';
const SEGWIT = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
const DOGE = 'DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L';
/** Stands for the checksum test of the page. */
const contextOf = (address: string) => {
  if (address === BTC || address.toLowerCase() === SEGWIT) { return { chain: 'bitcoin', network: 'mainnet' }; }
  return address === DOGE ? { chain: 'dogecoin', network: 'mainnet' } : null;
};
const read = (text: string) => readAddressList(text, contextOf);
const addresses = (text: string) => read(text).entries.map(entry => entry.address);

describe('a pasted address list', () => {
  it('keeps an address once, however it was written', () => {
    const list = read(`${BTC}\n${SEGWIT}\n\n${BTC}\n${SEGWIT.toUpperCase()}`);
    expect(list.entries.map(entry => entry.address)).toEqual([BTC, SEGWIT]);
    expect(list).toMatchObject({ repeated: 2, wrongLines: [] });
  });

  it('does not refuse a table because one row is there twice', () => {
    const list = read(`address,chain,network,label,group\n${BTC},bitcoin,mainnet,"Cold, deep",savings\n${BTC},bitcoin,mainnet,again,`);
    expect(list.entries).toEqual([{ address: BTC, chain: 'bitcoin', network: 'mainnet', label: 'Cold, deep', group: 'savings' }]);
    expect(list).toMatchObject({ repeated: 1, wrongLines: [] });
  });

  it('names the lines that hold no address, as numbered in the text', () => {
    expect(read(`${BTC}\n\nnonsense\n${DOGE}\ntb1qtest`).wrongLines).toEqual([3, 5]);
    expect(read(`address,chain\n${BTC},bitcoin\n${DOGE},bitcoin`).wrongLines).toEqual([3]);
  });

  it('takes a name behind the address, on every chain', () => {
    expect(read(`${DOGE}, Savings\n${BTC} my old wallet`).entries.map(entry => [entry.chain, entry.label]))
      .toEqual([['dogecoin', 'Savings'], ['bitcoin', 'my old wallet']]);
  });

  it('reads every address when several stand on one line', () => {
    expect(addresses(`${BTC} ${SEGWIT};${DOGE}`)).toEqual([BTC, SEGWIT, DOGE]);
    expect(read(`${BTC} ${SEGWIT.slice(0, -1)}x`).wrongLines).toEqual([1]);
  });

  it('reads a JSON list and refuses a chain that does not fit', () => {
    expect(addresses(JSON.stringify([{ address: BTC }, { address: BTC }, { address: SEGWIT }]))).toEqual([BTC, SEGWIT]);
    expect(read(JSON.stringify([{ address: BTC, chain: 'dogecoin' }])).wrongLines).toEqual([1]);
    expect(read('{oops').wrongLines).toEqual([1]);
  });

  it('says what to look at, briefly', () => {
    expect(wrongLinesCopy([3])).toBe('Line 3 holds no Bitcoin, Dogecoin or Zcash address.');
    expect(wrongLinesCopy([1, 2, 3, 4, 5, 6, 7])).toContain('Lines 1, 2, 3, 4, 5 and 2 more');
    expect([repeatedCopy(0), repeatedCopy(1), repeatedCopy(4)]).toEqual(['', '. One was listed twice and counts once', '. 4 repeats were left out']);
  });
});
