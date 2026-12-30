import { describe, expect, it } from 'vitest';
import { compareFile, exposureSays, readList, seriousSays, webLink } from './node-security-look';

describe('node safety in plain words', () => {
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  it('reads the official list and skips every other line', () => {
    expect(readList(`# note\n${a}  bitcoin.tar.gz\r\n${b.toUpperCase()} *bitcoin.exe\n${a} \nabc  short`)).toEqual([{ hash: a, name: 'bitcoin.tar.gz' }, { hash: b, name: 'bitcoin.exe' }]);
  });
  it('trusts the fingerprint, never the name', () => {
    const list = readList(`${a}  bitcoin.tar.gz`);
    expect(compareFile(a.toUpperCase(), 'renamed', list)).toEqual({ state: 'same', name: 'bitcoin.tar.gz' });
    expect(compareFile(b, 'bitcoin (2).tar.gz', list)).toEqual({ state: 'different' });
    expect(compareFile(b, 'else', list)).toEqual({ state: 'missing' });
  });
  it('does not call an unknown state safe, and links only to https', () => {
    expect([exposureSays('unknown_build'), exposureSays('toString'), seriousSays(undefined)]).toEqual(['Not known', 'Not known', 'Not known']);
    expect([webLink('javascript:alert(1)'), webLink('https://bitcoincore.org/')]).toEqual([null, 'https://bitcoincore.org/']);
  });
});
