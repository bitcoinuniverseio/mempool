import { describe, expect, it } from 'vitest';
import { holdsSecret, rulesOf, whatIs } from './script-words';

const A = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798', B = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5', C = '02f9308a019258c31049344f85f89d5229b531c845836f99b08601f113bce036f9';

describe('what was pasted', () => {
  it.each([
    ['0014751e76e8199196d454941c45d1b3a323f1433bd6', 'script'], [`wpkh(${A})`, 'descriptor'], [`tr(${A})`, 'taproot'], [`or(pk(${A}),older(3))`, 'miniscript'],
    ['cHNidP8BAD0CAAAA', 'psbt'], ['70736274ff0100', 'psbt'], ['01000000' + 'ab'.repeat(80), 'transaction'], ['f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16', 'txid'],
    ['bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4', 'address'], ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'address'], ['hello', null], ['', null], ['abc', null],
  ])('%s', (text, kind) => expect(whatIs(text)).toBe(kind));

  it('recognises private keys wherever they stand, and nothing public', () => {
    // Published test vectors: BIP32 vector 1, the well-known "1" key, and the BIP39 zero-entropy words.
    const xprv = 'xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
    expect(whatIs(xprv)).toBe('secret');
    expect(whatIs(`wpkh(${xprv}/0/*)`)).toBe('secret');
    expect(whatIs('KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn')).toBe('secret');
    expect(whatIs('wpkh(KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73sVHnoWn)')).toBe('secret');
    expect(whatIs('abandon '.repeat(11) + 'about')).toBe('secret');
    expect(holdsSecret(`wpkh(${A})`)).toBe(false);
    expect(holdsSecret('wpkh(xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8/0/*)')).toBe(false);
  });
});

describe('the rule picture', () => {
  it('reads a backup key that works after a wait', () => {
    expect(rulesOf(`or(pk(${A}),and(pk(${B}),older(144)))`)).toMatchObject({ kind: 'any', of: [{ text: 'Key A' }, { kind: 'all', of: [{ text: 'Key B' }, { kind: 'wait', text: 'Wait 144 blocks, about 1 day' }] }] });
  });
  it('reads the same rule from the compiled descriptor, with its checksum', () => {
    expect(rulesOf(`wsh(or_d(pk(${A}),and_v(v:pk(${B}),older(144))))#pktpjqtx`)).toEqual(rulesOf(`or(pk(${A}),and(pk(${B}),older(144)))`));
  });
  it('reads Taproot branches and shared keys', () => {
    const tree = rulesOf(`tr(${A},{pk(${B}),and_v(v:pk(${C}),older(144))})`);
    expect(tree?.of?.map(rule => rule.text)).toEqual(['Key A', 'Key B', 'All of these']);
    expect(rulesOf(`wsh(sortedmulti(2,${A},${B},${C}))`)).toMatchObject({ kind: 'some', text: 'Any 2 of these 3' });
    expect(rulesOf('wpkh([d34db33f/84h/0h/0h]xpub661MyMwAqRbcF/0/*)')).toMatchObject({ kind: 'key', text: 'Key A' });
  });
  it('reads both kinds of time', () => {
    expect(rulesOf('after(1000000)')?.text).toBe('From block 1,000,000');
    expect(rulesOf('after(1798761600)')?.text).toBe('From 1 January 2027');
    expect(rulesOf('older(4194473)')?.text).toBe('Wait about 1 day');
  });
  it.each(['', 'pk()', 'or(pk(A),mystery(1))', 'or(pk(A)', 'thresh(4,pk(A),pk(B))', 'older(x)', 'multi(0,A)', '('.repeat(50)])('draws nothing when a part is unclear: %s', text => expect(rulesOf(text)).toBeNull());
});
