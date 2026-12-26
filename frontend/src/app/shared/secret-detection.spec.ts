import { describe, expect, it } from 'vitest';

import { isKeyMaterial, looksSecretLike, mayBecomeKeyMaterial } from './secret-detection';

describe('looksSecretLike', () => {
  it('names extended private keys by their version prefixes', () => {
    expect(looksSecretLike('xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi')).toBe(true);
    expect(looksSecretLike('zprvAWgYBBk7JR8Gjrh4UJQ2uJdG1r3WNRRfURiABBE3RvMXYSrRJL62XuezvGdPvG6GFBZduosCc1YP5wixPox7zhZLfiUm8aunE96BBa4Kei5')).toBe(true);
    expect(looksSecretLike('tprv8ZgxMBicQKsPe5kWciaVYyDug6C9nW8ZK4bs7BwdDyVfTumesBtNef')).toBe(true);
  });

  it('names WIF keys without confusing them with addresses', () => {
    expect(looksSecretLike('5Kb8kLf9zgWQnogidDA76MzPL6TsZZY36hWXMssSzNydYXYB9KF')).toBe(true);
    expect(looksSecretLike('L1aW4aubDFB7yfras2S1mN3bqg9nwySY8nkoLmJebSLD5BWv3ENZ')).toBe(true);
    expect(looksSecretLike('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe(false);
  });

  it('names a BIP38 passphrase', () => {
    expect(looksSecretLike('6PYMNcohGBJEAXRsc2kMXaTAEVy51dCMzCWWKBK3NxxF2ZmWGeu3Bv7VsW')).toBe(true);
  });

  it('names a twelve word phrase, and leaves ordinary text alone', () => {
    const words = ['abandon', 'ability', 'able', 'about', 'above', 'absent', 'absorb', 'abstract', 'absurd', 'abuse', 'access', 'accident'];
    expect(looksSecretLike(words.join(' '))).toBe(true);
    expect(looksSecretLike('kind:rune status:active frost')).toBe(false);
    expect(looksSecretLike('mempool clusters')).toBe(false);
    expect(looksSecretLike('')).toBe(false);
  });

  it('does not mistake a transaction id for a key', () => {
    expect(looksSecretLike('a'.repeat(64))).toBe(false);
  });
});

const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident';

describe('isKeyMaterial', () => {
  it('knows Zcash keys, and keys of test networks and Dogecoin', () => {
    for (const key of ['secret-extended-key-main1qw', 'zxviews1qw', 'uview1qw', 'uivk1qw', 'zivks1qw', 'c' + 'N'.repeat(51), '9' + '2'.repeat(50), 'Q' + 'P'.repeat(51), '6' + 'J'.repeat(50), PHRASE]) {
      expect(isKeyMaterial(key), key).toBe(true);
    }
  });
});

describe('mayBecomeKeyMaterial', () => {
  it('stays quiet from the fourth word of a phrase on', () => {
    const words = PHRASE.split(' ');
    expect([1, 2, 3, 4, 8, 12].map(count => mayBecomeKeyMaterial(words.slice(0, count).join(' ')))).toEqual([false, false, false, true, true, true]);
  });

  it('knows the start of a key', () => {
    for (const start of ['xprv', 'zprvAWg', '6PYMNcohGB', 'L1aW4aubDFB7yfras2S1mN3bqg9nwySY8nko']) { expect(mayBecomeKeyMaterial(start), start).toBe(true); }
  });

  it('leaves everything people search for alone', () => {
    const searches = [
      '981735', 'runes', 'KKKK', 'LOBO•THE•WOLF•PUP', 'foundry usa', 'Bitcoin Universe node', '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
      'bc1qxhmdufsvnuaaaer4ynz88fspdsxq2h9e9cetdj', '9xobxvMVXCXS8wZ8Lxz9HHRHx8wPvbQ7Vo', 'D7Y55r6Yoc1G8EECxkQ6SuSjTgGJJ7M6yD', 't1XVXWCvpMgBvUaed4XDqWtgQgJSu1Ghz7F',
      '6f7cf9580f1c2dfb3c4d5d043cdbb128c640e3f20161245aa7372e9666168516', '000000000000000000001a0b2c3d4e5f60718293a4b5c6d7e8f9000000000000', 'xpub6CUGRUonZSQ4TWtTMmzXdrXDtypWKiKrhko4egpiMZbpiaQL2jkwSB1icqYh2cfDfVxdx4df189oLKnC5fSwqPfgyP3hooxujYzAu3fDVmz',
    ];
    for (const text of searches) { expect(mayBecomeKeyMaterial(text), text).toBe(false); }
  });
});
